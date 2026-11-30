'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { PORTA_DO_FEED, PORTA_DO_CDP, executar, registrar } = require('./ambiente');
const { pastaDeDadosDoApp, pastaDeCacheDoAtualizador, pararOsPidsSalvos } = require('./aplicativo');

const VARIAVEIS_DO_APP = { NOVA_TEST_INSTANCE: '1', ELECTRON_EXTRA_LAUNCH_ARGS: `--remote-debugging-port=${PORTA_DO_CDP}` };

function servirOFeed(pasta) {
  const servidor = http.createServer((pedido, resposta) => {
    const arquivo = path.join(pasta, path.basename(decodeURIComponent(pedido.url.split('?')[0])));
    if (!fs.existsSync(arquivo) || !fs.statSync(arquivo).isFile()) {
      resposta.writeHead(404).end();
      return;
    }
    resposta.writeHead(200, { 'Content-Length': fs.statSync(arquivo).size });
    fs.createReadStream(arquivo).pipe(resposta);
  });
  return new Promise((resolver) => servidor.listen(PORTA_DO_FEED, '127.0.0.1', () => resolver(servidor)));
}

function definirVariaveisDoApp() {
  for (const [nome, valor] of Object.entries(VARIAVEIS_DO_APP)) executar('/bin/launchctl', ['setenv', nome, valor]);
  registrar('variáveis do app no launchd:', Object.keys(VARIAVEIS_DO_APP).map((nome) => `${nome}=${executar('/bin/launchctl', ['getenv', nome])}`).join(' '));
}

function tirarVariaveisDoApp() {
  for (const nome of Object.keys(VARIAVEIS_DO_APP)) executar('/bin/launchctl', ['unsetenv', nome]);
}

async function comOAppDeProva({ caminhos, pidsSalvos }, funcao) {
  const dadosJaExistiam = fs.existsSync(pastaDeDadosDoApp());
  fs.mkdirSync(caminhos.feed, { recursive: true });
  const servidor = await servirOFeed(caminhos.feed);
  definirVariaveisDoApp();
  try {
    return await funcao();
  } finally {
    pararOsPidsSalvos(caminhos, pidsSalvos);
    tirarVariaveisDoApp();
    servidor.close();
    if (!dadosJaExistiam) fs.rmSync(pastaDeDadosDoApp(), { recursive: true, force: true });
    fs.rmSync(pastaDeCacheDoAtualizador(), { recursive: true, force: true });
  }
}

module.exports = { comOAppDeProva };
