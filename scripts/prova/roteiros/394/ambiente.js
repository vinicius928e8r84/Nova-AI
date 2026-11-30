'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const NUMERO_DA_PR = 394;
const NOME_DO_APP = 'Nova Prova382';
const PORTA_DO_FEED = 18382;
const PORTA_DO_CDP = 19382;

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());

function versaoDoApp() {
  return JSON.parse(fs.readFileSync(path.join(raizDoHead, 'app', 'package.json'), 'utf8')).version;
}

function versaoSeguinte(versao) {
  const [maior, menor, correcao] = versao.split('.').map(Number);
  return `${maior}.${menor}.${correcao + 1}`;
}

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO_DA_PR}-`));
  const pasta = path.join(base, `prova-${NUMERO_DA_PR}`);
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function caminhosDaProva(trabalho = pastaDeTrabalho()) {
  const instalado = path.join(trabalho, 'instalado', `${NOME_DO_APP}.app`);
  return {
    trabalho,
    repo: path.join(trabalho, 'repo'),
    feed: path.join(trabalho, 'feed'),
    chaves: path.join(trabalho, 'chaves'),
    dadosDoApp: path.join(trabalho, 'dados-do-app'),
    saidaAntiga: path.join(trabalho, 'saida-antiga'),
    saidaNova: path.join(trabalho, 'saida-nova'),
    adulterado: path.join(trabalho, 'adulterado'),
    instalado,
    executavel: path.join(instalado, 'Contents', 'MacOS', NOME_DO_APP),
  };
}

const registrar = (...partes) => console.log(new Date().toISOString().slice(11, 19), ...partes);

const dormir = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

function executar(programa, args, opcoes = {}) {
  return execFileSync(programa, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26, ...opcoes }).trim();
}

async function esperar(descricao, procurar, tempo = 120000) {
  const limite = Date.now() + tempo;
  for (;;) {
    const achado = await Promise.resolve().then(procurar).catch(() => null);
    if (achado) return achado;
    if (Date.now() > limite) throw new Error(`tempo esgotado esperando: ${descricao}`);
    await dormir(500);
  }
}

module.exports = {
  NUMERO_DA_PR, NOME_DO_APP, PORTA_DO_FEED, PORTA_DO_CDP, raizDoHead,
  versaoDoApp, versaoSeguinte, pastaDeTrabalho, caminhosDaProva, registrar, dormir, executar, esperar,
};
