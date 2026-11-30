'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const MODULO = path.join(__dirname, '..', 'global-spoof-service.js');
const CASA = '/casa/usuario';
const PROJETO = '/projeto';
const RECURSOS = '/recursos';
const METODOS_DO_FARM = { chrome: 'getChromeExecutablePath', brave: 'getBraveExecutablePath', vivaldi: 'getVivaldiExecutablePath', firefox: 'getFirefoxExecutablePath' };

const palco = { consultasAoMac: [], resultadoDoMac: null };

const carregarOriginal = Module._load;
Module._load = function (pedido, ...resto) {
  if (pedido === './mac-native') return { browser: (escolha) => { palco.consultasAoMac.push(escolha); return palco.resultadoDoMac; } };
  return carregarOriginal.call(this, pedido, ...resto);
};
const GlobalSpoofService = require(MODULO);

const normalizar = (texto) => (typeof texto === 'string' ? texto.replace(/\\/g, '/') : texto);

function farmFalso(caminhos, consultas) {
  const metodos = Object.entries(METODOS_DO_FARM).map(([navegador, metodo]) => [metodo, () => {
    consultas.push(metodo);
    return caminhos[navegador] === undefined ? null : caminhos[navegador];
  }]);
  return Object.fromEntries(metodos);
}

function trocarAmbiente(cena, consultas) {
  const original = {
    plataforma: Object.getOwnPropertyDescriptor(process, 'platform'),
    existe: fs.existsSync,
    casa: os.homedir,
    diretorio: process.cwd,
    recursos: Object.getOwnPropertyDescriptor(process, 'resourcesPath'),
  };
  const existentes = new Set(cena.existentes || []);
  Object.defineProperty(process, 'platform', { value: cena.plataforma, configurable: true });
  Object.defineProperty(process, 'resourcesPath', { value: RECURSOS, configurable: true, writable: true });
  fs.existsSync = (caminho) => {
    consultas.push(normalizar(caminho));
    return existentes.has(normalizar(caminho));
  };
  os.homedir = () => CASA;
  process.cwd = () => PROJETO;
  return function restaurar() {
    Object.defineProperty(process, 'platform', original.plataforma);
    if (original.recursos) Object.defineProperty(process, 'resourcesPath', original.recursos);
    else delete process.resourcesPath;
    fs.existsSync = original.existe;
    os.homedir = original.casa;
    process.cwd = original.diretorio;
  };
}

function criarServico(cena, consultasAoFarm) {
  const servico = Object.create(GlobalSpoofService.prototype);
  if (!cena.semApp) servico.app = { isPackaged: Boolean(cena.empacotado) };
  if (cena.farm) servico.browserFarmService = farmFalso(cena.farm, consultasAoFarm);
  return servico;
}

async function procurar(servico, cena) {
  if (cena.detectar) return servico.detectDriver();
  return servico._findChrome(cena.escolha);
}

async function rodarCena(cena) {
  const consultasAoSistema = [];
  const consultasAoFarm = [];
  palco.consultasAoMac = [];
  palco.resultadoDoMac = cena.mac === undefined ? null : cena.mac;
  const restaurar = trocarAmbiente(cena, consultasAoSistema);
  try {
    const resultado = await procurar(criarServico(cena, consultasAoFarm), cena);
    const diario = { resultado: JSON.parse(JSON.stringify(resultado, (chave, valor) => normalizar(valor))) };
    diario.arquivosConsultados = consultasAoSistema;
    diario.consultasAoFarm = consultasAoFarm;
    diario.consultasAoMac = palco.consultasAoMac;
    return diario;
  } finally {
    restaurar();
  }
}

module.exports = { rodarCena };
