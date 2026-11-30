'use strict';
const Module = require('module');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const ADB = process.execPath;

const registro = {
  comandos: [],
  tempos: [],
  processos: [],
  responder: () => ({}),
  erroAoIniciar: null,
  limpar(responder = () => ({})) {
    this.comandos = [];
    this.tempos = [];
    this.processos = [];
    this.responder = responder;
    this.erroAoIniciar = null;
  },
};

const saida = {
  informacao: [],
  avisos: [],
  erros: [],
  limpar() {
    this.informacao = [];
    this.avisos = [];
    this.erros = [];
  },
};

const normalizar = (texto) => String(texto).split(`"${ADB}"`).join('ADB').split(ADB).join('ADB');

function responder(texto, callback) {
  const { erro = null, stdout = '', stderr = '' } = registro.responder(texto) || {};
  callback(erro ? Object.assign(new Error(erro), { stderr }) : null, stdout, stderr);
}

function registrar(texto, opcoes) {
  registro.comandos.push(texto);
  registro.tempos.push(opcoes && typeof opcoes === 'object' ? opcoes.timeout : null);
}

function filhoFalso(arquivo, argumentos, opcoes) {
  const filho = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
  registro.processos.push({ arquivo, argumentos, opcoes, filho });
  const erro = registro.erroAoIniciar;
  process.nextTick(() => (erro ? filho.emit('error', Object.assign(new Error(erro.message), { code: erro.code })) : filho.emit('spawn')));
  return filho;
}

const processosFalsos = {
  exec(comando, opcoes, callback) {
    const cb = typeof opcoes === 'function' ? opcoes : callback;
    const texto = normalizar(comando);
    registrar(texto, opcoes);
    if (cb) responder(texto, cb);
  },
  execFile(arquivo, argumentos, opcoes, callback) {
    const texto = [normalizar(arquivo), ...argumentos].join(' ');
    registrar(texto, opcoes);
    responder(texto, callback);
  },
  spawn(arquivo, argumentos, opcoes) {
    registrar([normalizar(arquivo), ...argumentos].join(' '), null);
    return filhoFalso(arquivo, argumentos, opcoes);
  },
};

const carregadorOriginal = Module._load;
Module._load = function (pedido, ...resto) {
  if (pedido === 'child_process') return processosFalsos;
  if (pedido === 'ws') return function WebSocket() {};
  if (pedido === 'axios') return {};
  if (pedido === './mac-native') return { tool: () => null };
  return carregadorOriginal.call(this, pedido, ...resto);
};
process.env.NOVA_SMOKE_TEST = '1';
const gravar = (campo) => (...partes) => { saida[campo].push(partes.join(' ')); };
console.log = gravar('informacao');
console.info = gravar('informacao');
console.warn = gravar('avisos');
console.error = gravar('erros');
const caminhoDoServico = path.resolve(__dirname, '../physicalMobileService.js');
delete require.cache[caminhoDoServico];
const Servico = require(caminhoDoServico);
Module._load = carregadorOriginal;

const pastasCriadas = [];

function pastaTemporaria(prefixo) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), prefixo));
  pastasCriadas.push(pasta);
  return pasta;
}

function limparOPalco() {
  for (const pasta of pastasCriadas) fs.rmSync(pasta, { recursive: true, force: true });
}

function janelaFalsa() {
  const enviados = [];
  return { enviados, destruida: false, isDestroyed() { return this.destruida; }, webContents: { send: (evento, dados) => enviados.push([evento, dados]) } };
}

function novoServico({ comAdb = true, janela = janelaFalsa(), empacotado = false } = {}) {
  const pasta = pastaTemporaria('celular-camera-');
  const servico = new Servico(janela, { getPath: () => pasta, isPackaged: empacotado });
  Object.defineProperty(servico, 'adbPath', { value: comAdb ? ADB : path.join(pasta, 'sem-adb'), writable: true });
  servico.getIosDevices = async () => [];
  registro.limpar();
  saida.limpar();
  return servico;
}

async function comEsperasRegistradas(fn) {
  const original = global.setTimeout;
  const esperas = [];
  global.setTimeout = (callback, ms, ...resto) => {
    esperas.push(ms);
    return original(callback, 0, ...resto);
  };
  try {
    return { resposta: await fn(), esperas };
  } finally {
    global.setTimeout = original;
  }
}

async function comRecursosDoPacote(arquivosDoFrida, fn) {
  const recursos = pastaTemporaria('celular-recursos-');
  fs.mkdirSync(path.join(recursos, 'frida'));
  for (const nome of arquivosDoFrida) fs.writeFileSync(path.join(recursos, 'frida', nome), '');
  const original = process.resourcesPath;
  process.resourcesPath = recursos;
  try {
    return await fn(recursos);
  } finally {
    process.resourcesPath = original;
  }
}

module.exports = {
  ADB, registro, saida, novoServico, janelaFalsa, pastaTemporaria, limparOPalco, comEsperasRegistradas, comRecursosDoPacote,
};
