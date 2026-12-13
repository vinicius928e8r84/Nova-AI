'use strict';

const Module = require('module');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MARCA_DOS_CANAIS = 'CANAIS_REGISTRADOS ';
const ESPERA_ANTES_DE_SAIR_EM_MS = 800;

function criarDuble() {
  return new Proxy(function duble() {}, {
    get: (alvo, chave) => (chave === 'then' || typeof chave === 'symbol' ? undefined : criarDuble()),
    apply: () => criarDuble(),
    construct: () => criarDuble(),
  });
}

function criarElectron(pastaDeDados, canais) {
  const registrar = (metodo) => (canal) => { canais.push(`${metodo} ${canal}`); };
  const ipcMain = { handle: registrar('handle'), handleOnce: registrar('handleOnce'), on: registrar('on'), once: registrar('once'), addListener: registrar('addListener') };
  const quandoPronto = { aoFicarPronto: null, then(funcao) { this.aoFicarPronto = funcao; return this; } };
  const app = new Proxy({
    isPackaged: false,
    commandLine: { appendSwitch() {} },
    getPath: () => pastaDeDados,
    setPath() {},
    on() {},
    once() {},
    quit() {},
    exit() {},
    getVersion: () => '1.0.0',
    requestSingleInstanceLock: () => true,
    whenReady: () => quandoPronto,
  }, { get: (alvo, chave) => (chave in alvo ? alvo[chave] : criarDuble()) });
  function BrowserWindow() { return criarDuble(); }
  BrowserWindow.getAllWindows = () => [];
  BrowserWindow.getFocusedWindow = () => null;
  const base = { app, ipcMain, BrowserWindow };
  return { quandoPronto, electron: new Proxy(base, { get: (alvo, chave) => (chave in alvo ? alvo[chave] : criarDuble()) }) };
}

function arrancar(pacote) {
  const pastaDeDados = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-arranque-'));
  process.env.HOME = pastaDeDados;
  process.env.USERPROFILE = pastaDeDados;
  process.env.NOVA_SMOKE_TEST = '1';
  process.resourcesPath = pastaDeDados;
  const canais = [];
  const { electron, quandoPronto } = criarElectron(pastaDeDados, canais);
  const carregarOriginal = Module._load;
  Module._load = function carregar(pedido, ...resto) {
    return pedido === 'electron' ? electron : carregarOriginal.call(this, pedido, ...resto);
  };
  process.chdir(pacote);
  require(path.join(pacote, JSON.parse(fs.readFileSync(path.join(pacote, 'package.json'), 'utf8')).main));
  quandoPronto.aoFicarPronto();
  setTimeout(() => {
    console.log(`${MARCA_DOS_CANAIS}${JSON.stringify(canais)}`);
    process.exit(0);
  }, ESPERA_ANTES_DE_SAIR_EM_MS);
}

if (require.main === module) arrancar(path.resolve(process.argv[2]));

module.exports = { MARCA_DOS_CANAIS };
