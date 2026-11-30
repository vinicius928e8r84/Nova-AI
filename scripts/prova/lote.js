#!/usr/bin/env node
'use strict';

const { execFile } = require('child_process');
const { AJUDA, ErroDeUso, lerArgumentos } = require('./argumentos');
const { criarMaquina } = require('./maquina');
const { rodar } = require('./processo');
const { acharPendentes, jaPassouNaPlataforma } = require('./pendentes');
const { abrirAMesa, fecharAMesa, provarAPr } = require('./mesa');
const { imprimirATabela } = require('./tabela');

const executarGh = (repo, args) => new Promise((resolve, reject) => {
  execFile('gh', repo ? [...args, '-R', repo] : args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, (erro, saida, erroPadrao) => {
    if (erro) reject(new Error(`gh ${args.slice(0, 2).join(' ')}: ${String(erroPadrao || erro.message).trim()}`));
    else resolve(saida);
  });
});

async function executarOLote(opcoes, dependencias) {
  const { pendentes, comProva } = await acharPendentes(dependencias.gh, opcoes);
  const aProvar = pendentes.filter(pr => pr.deConfianca && !jaPassouNaPlataforma(pr, opcoes));
  const mesa = aProvar.length ? await abrirAMesa(opcoes, dependencias, aProvar) : null;
  const linhas = [];
  try {
    for (const pr of pendentes) linhas.push(await provarAPr(mesa, opcoes, dependencias, pr));
  } finally {
    if (mesa) await fecharAMesa(mesa);
  }
  return { linhas, comProva };
}

async function main(argv, ambiente, saida = texto => process.stdout.write(`${texto}\n`)) {
  let opcoes;
  try {
    opcoes = lerArgumentos(argv);
  } catch (erro) {
    if (!(erro instanceof ErroDeUso)) throw erro;
    saida(`${erro.message}\n\n${AJUDA}`);
    return 2;
  }
  if (opcoes.ajuda) {
    saida(AJUDA);
    return 0;
  }
  const dependencias = { gh: args => executarGh(opcoes.repo, args), maquina: criarMaquina(opcoes.plataforma), rodarLocal: rodar, agora: () => new Date(), saida, ambiente };
  try {
    imprimirATabela(await executarOLote(opcoes, dependencias), opcoes, saida);
    return 0;
  } catch (erro) {
    saida(`✗ O lote parou: ${erro.message}`);
    return 1;
  }
}

if (require.main === module) main(process.argv.slice(2), process.env).then(codigo => { process.exitCode = codigo; });

module.exports = { executarOLote, main };
