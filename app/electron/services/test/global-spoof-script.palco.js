'use strict';

process.env.TZ = 'America/Sao_Paulo';

const vm = require('vm');
const { textoDoAmbiente } = require('./global-spoof-script-ambiente.palco');
const { textoDaSonda } = require('./global-spoof-script-sonda.palco');
const { textoDoScript } = require('./global-spoof-pagina.palco');

const NIVEIS_DO_CONSOLE = ['log', 'info', 'debug', 'warn', 'error'];

function consoleQueAnota(mensagens) {
  const anotador = {};
  for (const nivel of NIVEIS_DO_CONSOLE) anotador[nivel] = (...partes) => mensagens.push([nivel, partes.map(String).join(' ')]);
  return anotador;
}

function criarJanela(mensagens) {
  const contexto = vm.createContext({ console: consoleQueAnota(mensagens), setTimeout, setInterval, clearInterval, clearTimeout });
  vm.runInContext(textoDoAmbiente(), contexto);
  return contexto;
}

const globalDe = (contexto) => vm.runInContext('globalThis', contexto);

async function rodarScript(texto) {
  const consoleDoInjetor = [];
  const contexto = criarJanela(consoleDoInjetor);
  contexto.janelaDoQuadro = globalDe(criarJanela([]));
  vm.runInContext(texto, contexto);
  const lidos = await vm.runInContext(textoDaSonda(), contexto);
  const pedidosAoOriginal = vm.runInContext('pedidosRecebidos', contexto);
  return JSON.parse(JSON.stringify({ consoleDoInjetor, ...lidos, pedidosAoOriginal }));
}

async function rodarCena(cena) {
  return rodarScript(await textoDoScript(cena));
}

module.exports = { rodarCena, rodarScript };
