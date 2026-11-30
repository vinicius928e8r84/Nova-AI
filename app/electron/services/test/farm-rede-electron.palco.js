'use strict';

const Module = require('module');
const { EventEmitter } = require('events');

const CAMINHO_DA_REDE = require.resolve('../farm-rede');
const CORPO_DO_GEO = JSON.stringify({ status: 'success', timezone: 'America/Sao_Paulo', lat: -23.5, lon: -46.6, countryCode: 'BR' });

class RequisicaoComoNoElectron extends EventEmitter {
  constructor(roteiro) {
    super();
    this.roteiro = roteiro;
    this.abortada = false;
  }

  end() { setImmediate(() => this.roteiro(this)); }

  abort() { this.abortada = true; }
}

function carregarARede(eletron) {
  const original = Module._load;
  Module._load = (pedido, ...resto) => (pedido === 'electron' ? eletron : original.call(Module, pedido, ...resto));
  delete require.cache[CAMINHO_DA_REDE];
  try {
    return require('../farm-rede');
  } finally {
    Module._load = original;
  }
}

function prepararARede(roteiro = () => {}) {
  const requisicoes = [];
  const sessao = Object.assign(new EventEmitter(), { setProxy: async () => {} });
  const novaRequisicao = () => {
    const requisicao = new RequisicaoComoNoElectron(roteiro);
    requisicoes.push(requisicao);
    return requisicao;
  };
  const eletron = { session: { fromPartition: () => sessao }, net: { request: novaRequisicao } };
  return { requisicoes, sessao, ...carregarARede(eletron) };
}

const responder = (statusCode) => (requisicao) => requisicao.emit('response', { statusCode, on: () => {} });

function entregarOGeo(requisicao) {
  const dados = {};
  requisicao.emit('response', { statusCode: 200, on: (evento, funcao) => { dados[evento] = funcao; } });
  dados.data(Buffer.from(CORPO_DO_GEO));
  dados.end();
}

module.exports = { prepararARede, responder, entregarOGeo };
