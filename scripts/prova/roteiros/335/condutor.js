'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { app, ipcMain, shell, systemPreferences, BrowserWindow } = require('electron');

const SAIDA = path.resolve(process.env.NOVA_PROVA_335_SAIDA);
const PONTE_DO_IPHONE = path.resolve('electron', 'services', 'ios-bridge');
const PRAZO_TOTAL_EM_MS = 150000;
const PRAZO_DA_JANELA_EM_MS = 90000;
const INTERVALO_EM_MS = 250;

const registrados = [];
const tratadores = new Map();
const pedidosAoSistema = [];
const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

function anotarOsRegistros() {
  const handleOriginal = ipcMain.handle.bind(ipcMain);
  const onOriginal = ipcMain.on.bind(ipcMain);
  ipcMain.handle = (canal, tratador) => {
    registrados.push(`handle ${canal}`);
    tratadores.set(canal, tratador);
    return handleOriginal(canal, tratador);
  };
  ipcMain.on = (canal, ouvinte) => {
    registrados.push(`on ${canal}`);
    return onOriginal(canal, ouvinte);
  };
}

function segurarAsPerguntasAoSistema() {
  shell.openExternal = async endereco => { pedidosAoSistema.push(['openExternal', endereco]); };
  systemPreferences.askForMediaAccess = async tipo => {
    pedidosAoSistema.push(['askForMediaAccess', tipo]);
    return false;
  };
}

function segurarASaidaDoTesteDeFumaca() {
  app.exit = codigo => {
    if (!conduzindo) sairDeVerdade(codigo);
  };
}

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

const janelaPronta = () => {
  const janela = BrowserWindow.getAllWindows()[0];
  if (!janela || !tratadores.has('enable-physical-cameras')) return null;
  return janela.webContents.isLoading() ? null : janela;
};

async function esperarAJanela() {
  const limite = Date.now() + PRAZO_DA_JANELA_EM_MS;
  while (Date.now() < limite) {
    const janela = janelaPronta();
    if (janela) return janela;
    await esperar(INTERVALO_EM_MS);
  }
  throw new Error('a janela do Nova não carregou ou os canais do celular não foram registrados');
}

async function chamar(canal, evento, ...argumentos) {
  try {
    return { resposta: await tratadores.get(canal)(evento, ...argumentos) };
  } catch (erro) {
    return { rejeitou: `${erro.name}: ${erro.message}` };
  }
}

function lerAPagina(endereco) {
  return new Promise(resolver => {
    http.get(endereco, resposta => {
      const pedacos = [];
      resposta.on('data', pedaco => pedacos.push(pedaco));
      resposta.on('end', () => {
        const corpo = Buffer.concat(pedacos);
        resolver({ status: resposta.statusCode, tipo: resposta.headers['content-type'], bytes: corpo.length, sha256: crypto.createHash('sha256').update(corpo).digest('hex') });
      });
    }).on('error', erro => resolver({ erro: erro.code || erro.message }));
  });
}

async function paginaDoControle(chamada) {
  const endereco = chamada.resposta?.url;
  return endereco ? lerAPagina(endereco) : null;
}

async function conduzir() {
  const janela = await esperarAJanela();
  const daJanela = { sender: janela.webContents };
  const deFora = { sender: {} };
  const canais = {};
  canais.estado = await chamar('physical-mobile:get-status', daJanela);
  canais.buscaNoWifi = await chamar('physical-mobile:scan-wifi-devices', daJanela);
  canais.enderecoDoControle = await chamar('physical-mobile:ios-console-url', daJanela);
  canais.paginaDoControle = await paginaDoControle(canais.enderecoDoControle);
  canais.abrirOControle = await chamar('physical-mobile:ios-console-open', daJanela, 'ios-prova');
  canais.abrirOControleSemAparelho = await chamar('physical-mobile:ios-console-open', daJanela, '');
  canais.abrirOControleDeFora = await chamar('physical-mobile:ios-console-open', deFora, 'ios-prova');
  canais.prepararDeFora = await chamar('physical-mobile:iphone-prepare', deFora, { id: 'ios-prova' });
  canais.camerasFisicas = await chamar('enable-physical-cameras', daJanela);
  canais.ponteDeCamera = await chamar('live-cam-bridge:get-status', daJanela);
  canais.modelosDeIphone = await chamar('spoofer:get-ios-models', daJanela);
  canais.modelosDeAndroid = await chamar('spoofer:get-models', daJanela);
  canais.transmissaoSemPedido = await chamar('physical-mobile:start-live-stream', daJanela);
  return { plataforma: process.platform, registrados, canais, pedidosAoSistema };
}

function pararAPonteDoIphone() {
  try {
    require(PONTE_DO_IPHONE).stop();
  } catch (erro) {
    console.error('[prova-335] ponte do iPhone:', erro.message);
  }
}

function terminar(codigo) {
  conduzindo = false;
  pararAPonteDoIphone();
  sairDeVerdade(codigo);
}

anotarOsRegistros();
segurarAsPerguntasAoSistema();
segurarASaidaDoTesteDeFumaca();
setTimeout(() => {
  console.error('[prova-335] passou do prazo');
  terminar(4);
}, PRAZO_TOTAL_EM_MS).unref();

app.whenReady()
  .then(conduzir)
  .then(resultado => {
    fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
    terminar(0);
  }, erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    terminar(1);
  });
