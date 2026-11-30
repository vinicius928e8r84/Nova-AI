'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const { EventEmitter } = require('events');

const CAMINHO_DA_REDE = require.resolve('../farm-rede');

class RequisicaoComoNoElectron extends EventEmitter {
  constructor(opcoes, fabrica) {
    super();
    this.opcoes = opcoes;
    this.abortada = false;
    this.fabrica = fabrica;
  }

  end() { setImmediate(() => this.fabrica.roteiro(this)); }

  abort() { this.abortada = true; }
}

function eletronComoOReal() {
  const fabrica = { requisicoes: [], roteiro: () => {} };
  const sessao = new EventEmitter();
  sessao.setProxy = async () => {};
  return {
    fabrica,
    sessao,
    eletron: {
      session: { fromPartition: () => sessao },
      net: {
        request: (opcoes) => {
          const requisicao = new RequisicaoComoNoElectron(opcoes, fabrica);
          fabrica.requisicoes.push(requisicao);
          return requisicao;
        },
      },
    },
  };
}

function carregarARede(eletron) {
  const original = Module._load;
  Module._load = function (pedido, ...resto) {
    if (pedido === 'electron') return eletron;
    return original.call(this, pedido, ...resto);
  };
  delete require.cache[CAMINHO_DA_REDE];
  try {
    return require('../farm-rede');
  } finally {
    Module._load = original;
  }
}

const responder = (statusCode) => (requisicao) => requisicao.emit('response', { statusCode, on: () => {} });

test('Testar proxy: a requisição do Electron não tem setTimeout e mesmo assim a checagem responde', async () => {
  const { eletron, fabrica } = eletronComoOReal();
  fabrica.roteiro = responder(204);
  const { verificarProxy } = carregarARede(eletron);
  const resultado = await verificarProxy({ id: 'profile_01', proxy: 'proxy.test:8080' });
  assert.deepStrictEqual(resultado, { ok: true });
});

test('Testar proxy: sem resposta em 5 s aborta a requisição e avisa o tempo esgotado', async (t) => {
  const { eletron, fabrica } = eletronComoOReal();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { verificarProxy } = carregarARede(eletron);
  const andamento = verificarProxy({ id: 'profile_01', proxy: 'proxy.test:8080' });
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(5000);
  assert.deepStrictEqual(await andamento, { ok: false, error: 'Connection timeout' });
  assert.strictEqual(fabrica.requisicoes[0].abortada, true);
});

test('Testar proxy: resposta dentro do prazo não deixa o aviso de tempo esgotado para depois', async (t) => {
  const { eletron, fabrica } = eletronComoOReal();
  fabrica.roteiro = responder(204);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { verificarProxy } = carregarARede(eletron);
  const andamento = verificarProxy({ id: 'profile_01', proxy: 'proxy.test:8080' });
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(5000);
  assert.deepStrictEqual(await andamento, { ok: true });
  assert.strictEqual(fabrica.requisicoes[0].abortada, false);
});

test('Testar proxy: o usuário e a senha saem pelo login da requisição, só quando o pedido vem do proxy', async () => {
  const { eletron, fabrica, sessao } = eletronComoOReal();
  const respostas = { proxy: [], outro: [] };
  fabrica.roteiro = (requisicao) => {
    requisicao.emit('login', { isProxy: true }, (...argumentos) => respostas.proxy.push(argumentos));
    requisicao.emit('login', { isProxy: false }, (...argumentos) => respostas.outro.push(argumentos));
    responder(204)(requisicao);
  };
  const { verificarProxy } = carregarARede(eletron);
  const resultado = await verificarProxy({ id: 'profile_01', proxy: 'usuario:senha@proxy.test:8080' });
  assert.deepStrictEqual(resultado, { ok: true });
  assert.deepStrictEqual(respostas, { proxy: [['usuario', 'senha']], outro: [] });
  assert.strictEqual(sessao.listenerCount('login'), 0);
});

test('Testar proxy: proxy sem usuário não responde ao login', async () => {
  const { eletron, fabrica } = eletronComoOReal();
  fabrica.roteiro = responder(204);
  const { verificarProxy } = carregarARede(eletron);
  await verificarProxy({ id: 'profile_01', proxy: 'proxy.test:8080' });
  assert.strictEqual(fabrica.requisicoes[0].listenerCount('login'), 0);
});

test('geolocalização: o usuário e a senha do proxy chegam ao proxy pelo login da requisição', async () => {
  const { eletron, fabrica, sessao } = eletronComoOReal();
  const respostas = [];
  fabrica.roteiro = (requisicao) => {
    requisicao.emit('login', { isProxy: true }, (...argumentos) => respostas.push(argumentos));
    const corpo = JSON.stringify({ status: 'success', timezone: 'America/Sao_Paulo', lat: -23.5, lon: -46.6, countryCode: 'BR' });
    const dados = {};
    requisicao.emit('response', { statusCode: 200, on: (evento, funcao) => { dados[evento] = funcao; } });
    dados.data(Buffer.from(corpo));
    dados.end();
  };
  const { consultarGeoOtimo } = carregarARede(eletron);
  const geo = await consultarGeoOtimo({ id: 'profile_01', proxy: 'usuario:senha@proxy.test:8080' });
  assert.strictEqual(geo.country, 'BR');
  assert.deepStrictEqual(respostas, [['usuario', 'senha']]);
  assert.strictEqual(sessao.listenerCount('login'), 0);
});
