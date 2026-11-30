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

const PROXY_SEM_SENHA = { id: 'profile_01', proxy: 'proxy.test:8080' };
const PROXY_COM_SENHA = { id: 'profile_01', proxy: 'usuario:senha@proxy.test:8080' };
const CORPO_DO_GEO = JSON.stringify({ status: 'success', timezone: 'America/Sao_Paulo', lat: -23.5, lon: -46.6, countryCode: 'BR' });

function prepararARede(roteiro) {
  const ambiente = eletronComoOReal();
  ambiente.fabrica.roteiro = roteiro || (() => {});
  return { ...ambiente, ...carregarARede(ambiente.eletron) };
}

const proximoCiclo = () => new Promise((resolve) => setImmediate(resolve));

function pedirOLoginDoProxy(requisicao, respostas) {
  requisicao.emit('login', { isProxy: true }, (...argumentos) => respostas.proxy.push(argumentos));
  requisicao.emit('login', { isProxy: false }, (...argumentos) => respostas.outro.push(argumentos));
}

function entregarOGeo(requisicao) {
  const dados = {};
  requisicao.emit('response', { statusCode: 200, on: (evento, funcao) => { dados[evento] = funcao; } });
  dados.data(Buffer.from(CORPO_DO_GEO));
  dados.end();
}

test('Testar proxy: a requisição do Electron não tem setTimeout e mesmo assim a checagem responde', async () => {
  const { verificarProxy } = prepararARede(responder(204));
  assert.deepStrictEqual(await verificarProxy(PROXY_SEM_SENHA), { ok: true });
});

test('Testar proxy: sem resposta em 5 s aborta a requisição e avisa o tempo esgotado', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { verificarProxy, fabrica } = prepararARede();
  const andamento = verificarProxy(PROXY_SEM_SENHA);
  await proximoCiclo();
  t.mock.timers.tick(5000);
  assert.deepStrictEqual(await andamento, { ok: false, error: 'Connection timeout' });
  assert.strictEqual(fabrica.requisicoes[0].abortada, true);
});

test('Testar proxy: resposta dentro do prazo não deixa o aviso de tempo esgotado para depois', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { verificarProxy, fabrica } = prepararARede(responder(204));
  const andamento = verificarProxy(PROXY_SEM_SENHA);
  await proximoCiclo();
  await proximoCiclo();
  t.mock.timers.tick(5000);
  assert.deepStrictEqual(await andamento, { ok: true });
  assert.strictEqual(fabrica.requisicoes[0].abortada, false);
});

test('Testar proxy: o usuário e a senha saem pelo login da requisição, só quando o pedido vem do proxy', async () => {
  const respostas = { proxy: [], outro: [] };
  const { verificarProxy, sessao } = prepararARede((requisicao) => {
    pedirOLoginDoProxy(requisicao, respostas);
    responder(204)(requisicao);
  });
  assert.deepStrictEqual(await verificarProxy(PROXY_COM_SENHA), { ok: true });
  assert.deepStrictEqual(respostas, { proxy: [['usuario', 'senha']], outro: [] });
  assert.strictEqual(sessao.listenerCount('login'), 0);
});

test('Testar proxy: proxy sem usuário não responde ao login', async () => {
  const { verificarProxy, fabrica } = prepararARede(responder(204));
  await verificarProxy(PROXY_SEM_SENHA);
  assert.strictEqual(fabrica.requisicoes[0].listenerCount('login'), 0);
});

test('geolocalização: o usuário e a senha do proxy chegam ao proxy pelo login da requisição', async () => {
  const respostas = { proxy: [], outro: [] };
  const { consultarGeoOtimo, sessao } = prepararARede((requisicao) => {
    pedirOLoginDoProxy(requisicao, respostas);
    entregarOGeo(requisicao);
  });
  const geo = await consultarGeoOtimo(PROXY_COM_SENHA);
  assert.strictEqual(geo.country, 'BR');
  assert.deepStrictEqual(respostas, { proxy: [['usuario', 'senha']], outro: [] });
  assert.strictEqual(sessao.listenerCount('login'), 0);
});
