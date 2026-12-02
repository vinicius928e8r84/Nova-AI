#!/usr/bin/env node
'use strict';

const { execFile } = require('child_process');
const { AJUDA, ErroDeUso, lerArgumentos } = require('./argumentos');
const { criarMaquina } = require('./maquina');
const { rodar } = require('./processo');
const { acharPendentes, jaPassouNaPlataforma } = require('./pendentes');
const { abrirAMesa, fecharAMesa, provarAPr } = require('./mesa');
const { imprimirATabela } = require('./tabela');
const { ErroDeDialogo } = require('./dialogo');
const { relatarODialogo } = require('./relato-do-dialogo');
const { VIGIA_AUSENTE, criarVigia } = require('./vigia');

const executarGh = (repo, args) => new Promise((resolve, reject) => {
  execFile('gh', repo ? [...args, '-R', repo] : args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, (erro, saida, erroPadrao) => {
    if (erro) reject(new Error(`gh ${args.slice(0, 2).join(' ')}: ${String(erroPadrao || erro.message).trim()}`));
    else resolve(saida);
  });
});

async function fecharSemPerderATabela(mesa) {
  try {
    await fecharAMesa(mesa);
    return [];
  } catch (erro) {
    return [`AVISO: a limpeza do fim do lote falhou (${erro.message}); as provas da tabela valem, mas apague ${mesa.raiz} à mão antes da próxima rodada`];
  }
}

async function provarOsPendentes(opcoes, dependencias) {
  const { pendentes, comProva } = await acharPendentes(dependencias.gh, opcoes);
  const aProvar = pendentes.filter(pr => pr.deConfianca && !jaPassouNaPlataforma(pr, opcoes));
  const mesa = aProvar.length ? await abrirAMesa(opcoes, dependencias, aProvar) : null;
  const linhas = [];
  try {
    for (const pr of pendentes) linhas.push(await provarAPr(mesa, opcoes, dependencias, pr));
  } catch (erro) {
    if (mesa) await fecharAMesa(mesa).catch(() => null);
    throw erro;
  }
  const avisos = mesa ? await fecharSemPerderATabela(mesa) : [];
  return { linhas, comProva, avisos };
}

const erroDoLote = (erro, vigia) => (vigia.dialogo() ? new ErroDeDialogo(vigia.dialogo()) : erro);

async function executarOLote(opcoes, dependencias) {
  const vigia = dependencias.vigia || VIGIA_AUSENTE;
  try {
    return await provarOsPendentes(opcoes, { ...dependencias, vigia, maquina: vigia.vigiar(dependencias.maquina) });
  } catch (erro) {
    throw erroDoLote(erro, vigia);
  }
}

function montarDependencias(opcoes, saida, ambiente) {
  const maquina = criarMaquina(opcoes.plataforma);
  const vigia = criarVigia({ maquina, aoFalhar: erro => saida(`AVISO: o vigia de diálogos não conseguiu listar as janelas (${erro.message}); o lote segue sem ele`) });
  return { gh: args => executarGh(opcoes.repo, args), maquina, vigia, rodarLocal: rodar, agora: () => new Date(), saida, ambiente };
}

function relatarOFracasso(erro, dependencias) {
  if (erro instanceof ErroDeDialogo) relatarODialogo(erro, dependencias);
  else dependencias.saida(`✗ O lote parou: ${erro.message}`);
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
  const dependencias = montarDependencias(opcoes, saida, ambiente);
  try {
    imprimirATabela(await executarOLote(opcoes, dependencias), opcoes, saida);
    return 0;
  } catch (erro) {
    relatarOFracasso(erro, dependencias);
    return 1;
  }
}

if (require.main === module) main(process.argv.slice(2), process.env).then(codigo => { process.exitCode = codigo; });

module.exports = { executarOLote, main };
