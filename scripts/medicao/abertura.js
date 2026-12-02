'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { lerArgumentos, RAIZ_DO_REPO } = require('./argumentos');
const { executarRodada } = require('./rodada');
const { resumirRodadas } = require('./estatistica');
const { relatorio } = require('./tabela');
const { criarVersoes, NaoDeu } = require('./versao');

const GANCHO = path.join(__dirname, 'gancho.js');
const SEM_INFORMACAO = 'sem informação';

function lerTexto(comando, argumentos, pasta) {
  try {
    return execFileSync(comando, argumentos, { cwd: pasta, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (erro) {
    return SEM_INFORMACAO;
  }
}

function caminhoDoEletron(opcoes) {
  return opcoes.eletron || require(path.join(opcoes.app, 'node_modules', 'electron'));
}

function descricaoDaMedicao(opcoes, rodadas) {
  const commit = lerTexto('git', ['rev-parse', '--short', 'HEAD'], opcoes.app);
  const sistema = `${process.platform} ${process.arch}`;
  return `${sistema}, Electron ${rodadas[0].eletron || SEM_INFORMACAO}, commit ${commit}, ${opcoes.rodadas} rodadas depois de ${opcoes.aquecimento} de aquecimento, pasta de dados temporária, medianas em milissegundos.`;
}

async function medir(opcoes) {
  const configuracao = {
    eletron: caminhoDoEletron(opcoes),
    app: opcoes.app,
    argumentos: opcoes.empacotado ? [] : [opcoes.app],
    gancho: GANCHO,
    tempoLimite: opcoes.limite,
  };
  const rodadas = [];
  for (let numero = 0; numero < opcoes.aquecimento + opcoes.rodadas; numero += 1) {
    const rodada = await executarRodada(configuracao);
    if (numero >= opcoes.aquecimento) rodadas.push(rodada);
    process.stderr.write(`rodada ${numero + 1} de ${opcoes.aquecimento + opcoes.rodadas} pronta\n`);
  }
  return rodadas;
}

async function medirEResumir(opcoes) {
  const rodadas = await medir(opcoes);
  const resumo = resumirRodadas(rodadas);
  if (opcoes.saida) fs.writeFileSync(opcoes.saida, JSON.stringify({ descricao: descricaoDaMedicao(opcoes, rodadas), resumo, rodadas }, null, 2));
  process.stdout.write(`${relatorio({ titulo: `Abertura do Nova${opcoes.rotulo ? `: ${opcoes.rotulo}` : ''}`, descricao: descricaoDaMedicao(opcoes, rodadas), resumo })}\n`);
}

async function medirOutroCommit(opcoes, versoes) {
  const versao = versoes.montar(opcoes.commit, { appAtual: opcoes.app });
  try {
    await medirEResumir({ ...opcoes, app: versao.app, eletron: caminhoDoEletron(opcoes) });
  } finally {
    versoes.desmontar(versao.pasta);
  }
}

async function principal(argv, versoes = () => criarVersoes({ raiz: RAIZ_DO_REPO })) {
  const opcoes = lerArgumentos(argv);
  if (opcoes.commit) await medirOutroCommit(opcoes, versoes());
  else await medirEResumir(opcoes);
}

if (require.main === module) {
  principal(process.argv.slice(2)).catch(erro => {
    if (erro instanceof NaoDeu) process.stdout.write(`NÃO DEU | medir a abertura em outro commit | ${erro.message}\n`);
    else process.stderr.write(`${erro.message}\n`);
    process.exit(1);
  });
}

module.exports = { principal, descricaoDaMedicao, medirOutroCommit };
