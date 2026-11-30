'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const PASTA = process.env.NOVA_LOTE1_PASTA;
const PRAZO_TOTAL_EM_MS = 280000;
const ENDERECOS_LOCAIS = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const PORTA_DA_PONTE = 8899;

const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));
const doApp = nome => require(path.join(process.resourcesPath, 'app', 'electron', 'services', nome));
const escrever = (nome, valor) => fs.writeFileSync(path.join(PASTA, nome), JSON.stringify(valor));

function anotarOsPedidos(servidor, via, pedidos) {
  servidor.on('request', requisicao => {
    pedidos.push({ via, caminho: String(requisicao.url).split('?')[0], iphone: /iPhone/.test(requisicao.headers['user-agent'] || ''), deFora: !ENDERECOS_LOCAIS.includes(requisicao.socket.remoteAddress) });
  });
}

function anotarOsErrosDeTls(servidor, erros) {
  servidor.on('tlsClientError', (erro, soquete) => {
    erros.push({ motivo: String(erro.message).slice(0, 80), deFora: !ENDERECOS_LOCAIS.includes(soquete.remoteAddress) });
  });
}

async function ligarAPonte(pedidos, errosDeTls) {
  const LiveCamBridge = doApp('live-cam-bridge');
  const ponte = new LiveCamBridge(null, app, null);
  await ponte.startServer(PORTA_DA_PONTE);
  anotarOsPedidos(ponte.server, 'https', pedidos);
  anotarOsPedidos(ponte.httpFallbackServer, 'http', pedidos);
  anotarOsErrosDeTls(ponte.server, errosDeTls);
  return { ponte, endereco: ponte.getLocalIp() };
}

async function ligarOAcessoRemoto(pedidos, eventos) {
  const RemoteAccessService = doApp('remote-access');
  const acesso = new RemoteAccessService(app);
  acesso.setDesktopCallback((evento, dados) => { eventos.push({ evento: String(evento), modelo: dados && dados.model, tamanhoDaMensagem: dados && dados.message ? String(dados.message).length : undefined }); });
  const fumaca = process.env.NOVA_SMOKE_TEST;
  delete process.env.NOVA_SMOKE_TEST;
  await acesso.start();
  process.env.NOVA_SMOKE_TEST = fumaca;
  anotarOsPedidos(acesso.httpServer, 'acesso-remoto', pedidos);
  const qr = await acesso.generateQRCode(acesso.generateToken('prova-lote1').token);
  return { acesso, enderecoDoQr: qr.directUrl, escutaEm: acesso.httpServer.address().address };
}

async function esperarOFim() {
  const limite = Date.now() + PRAZO_TOTAL_EM_MS - 30000;
  while (Date.now() < limite && !fs.existsSync(path.join(PASTA, 'fim'))) await esperar(250);
}

async function conduzir() {
  const pedidos = [];
  const errosDeTls = [];
  const eventosDoCelular = [];
  const { ponte, endereco } = await ligarAPonte(pedidos, errosDeTls);
  const remoto = await ligarOAcessoRemoto(pedidos, eventosDoCelular);
  escrever('pronto.json', { http: `http://${endereco}:${PORTA_DA_PONTE - 1}/`, https: `https://${endereco}:${PORTA_DA_PONTE}/`, pwa: remoto.enderecoDoQr });
  await esperarOFim();
  escrever('servidor.json', { pedidos, errosDeTls, eventosDoCelular, acessoRemotoEscutaEm: remoto.escutaEm });
  await ponte.stopServer();
  await remoto.acesso.stop();
}

function sair() {
  conduzindo = false;
  app.quit();
}

app.exit = codigo => {
  if (!conduzindo) sairDeVerdade(codigo);
};
setTimeout(() => sairDeVerdade(4), PRAZO_TOTAL_EM_MS).unref();
app.whenReady().then(conduzir).then(sair, erro => {
  fs.writeFileSync(path.join(PASTA, 'erro.txt'), String(erro && erro.stack ? erro.stack : erro));
  sairDeVerdade(1);
});
