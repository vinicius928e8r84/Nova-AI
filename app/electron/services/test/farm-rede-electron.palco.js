'use strict';

const Module = require('module');
const { EventEmitter } = require('events');

const CAMINHO_DA_REDE = require.resolve('../farm-rede');
const CORPO_DO_GEO = '{"status":"success","timezone":"America/Sao_Paulo","lat":-23.5,"lon":-46.6,"countryCode":"BR"}';

class RequisicaoComoNoElectron extends EventEmitter {
  constructor(roteiro) {
    super();
    this.roteiro = roteiro;
    this.abortada = false;
    this.respostas = [];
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

const respostaComStatus = (statusCode) => Object.assign(new EventEmitter(), { statusCode });

function entregarARespostaDe(requisicao, resposta) {
  requisicao.respostas.push(resposta);
  requisicao.emit('response', resposta);
}

const responder = (statusCode) => (requisicao) => entregarARespostaDe(requisicao, respostaComStatus(statusCode));

function entregarOGeo(requisicao) {
  const resposta = respostaComStatus(200);
  entregarARespostaDe(requisicao, resposta);
  resposta.emit('data', Buffer.from(CORPO_DO_GEO));
  resposta.emit('end');
}

module.exports = { prepararARede, responder, entregarOGeo };
