'use strict';

const { execFileSync } = require('child_process');
const net = require('net');
const fs = require('fs');
const os = require('os');
const path = require('path');

const NUMERO_DA_PR = 394;
const NOME_DO_APP = 'Nova Prova382';
const ARQUIVO_DAS_PORTAS = 'portas.json';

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
    documentosDoApp: path.join(trabalho, 'documentos-do-app'),
    saidaAntiga: path.join(trabalho, 'saida-antiga'),
    saidaNova: path.join(trabalho, 'saida-nova'),
    adulterado: path.join(trabalho, 'adulterado'),
    instalado,
    executavel: path.join(instalado, 'Contents', 'MacOS', NOME_DO_APP),
  };
}

function pedirPortaLivre() {
  return new Promise((resolver, rejeitar) => {
    const servidor = net.createServer();
    servidor.once('error', rejeitar);
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => resolver(port));
    });
  });
}

async function garantirPortas(trabalho) {
  const arquivo = path.join(trabalho, ARQUIVO_DAS_PORTAS);
  if (fs.existsSync(arquivo)) return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  const feed = await pedirPortaLivre();
  let cdp = await pedirPortaLivre();
  while (cdp === feed) cdp = await pedirPortaLivre();
  const portas = { feed, cdp };
  fs.writeFileSync(arquivo, JSON.stringify(portas));
  return portas;
}

function portasDaProva(trabalho) {
  const arquivo = path.join(trabalho, ARQUIVO_DAS_PORTAS);
  if (!fs.existsSync(arquivo)) throw new Error('as portas da prova ainda não foram escolhidas: rode empacotar-antiga primeiro');
  return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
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
  NUMERO_DA_PR, NOME_DO_APP, raizDoHead, garantirPortas, portasDaProva,
  versaoDoApp, versaoSeguinte, pastaDeTrabalho, caminhosDaProva, registrar, dormir, executar, esperar,
};
