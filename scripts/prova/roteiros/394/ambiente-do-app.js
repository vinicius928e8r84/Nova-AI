'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { portasDaProva } = require('./ambiente');
const { pastaDeCacheDoAtualizador, pararOsPidsSalvos } = require('./aplicativo');

function servirOFeed(pasta, porta) {
  const servidor = http.createServer((pedido, resposta) => {
    const arquivo = path.join(pasta, path.basename(decodeURIComponent(pedido.url.split('?')[0])));
    if (!fs.existsSync(arquivo) || !fs.statSync(arquivo).isFile()) {
      resposta.writeHead(404).end();
      return;
    }
    resposta.writeHead(200, { 'Content-Length': fs.statSync(arquivo).size });
    fs.createReadStream(arquivo).pipe(resposta);
  });
  return new Promise((resolver) => servidor.listen(porta, '127.0.0.1', () => resolver(servidor)));
}

async function comOAppDeProva({ caminhos, pidsSalvos }, funcao) {
  fs.mkdirSync(caminhos.feed, { recursive: true });
  const servidor = await servirOFeed(caminhos.feed, portasDaProva(caminhos.trabalho).feed);
  try {
    return await funcao();
  } finally {
    pararOsPidsSalvos(caminhos, pidsSalvos);
    servidor.close();
    fs.rmSync(pastaDeCacheDoAtualizador(), { recursive: true, force: true });
  }
}

module.exports = { comOAppDeProva };
