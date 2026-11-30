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
  for (const [isProxy, quem] of [[true, 'proxy'], [false, 'outro']]) {
    requisicao.emit('login', { isProxy }, (...argumentos) => respostas[quem].push(argumentos));
  }
}

function entregarOGeo(requisicao) {
  const dados = {};
  requisicao.emit('response', { statusCode: 200, on: (evento, funcao) => { dados[evento] = funcao; } });
  dados.data(Buffer.from(CORPO_DO_GEO));
  dados.end();
}

const loginsPedidos = () => ({ proxy: [], outro: [] });
const loginDoProxy = { proxy: [['usuario', 'senha']], outro: [] };

const CASOS = [
  {
    nome: 'Testar proxy: sem resposta em 5 s aborta a requisição e avisa o tempo esgotado',
    consultar: (rede) => rede.verificarProxy(PROXY_SEM_SENHA),
    prazo: true,
    confere: (resultado, rede) => {
      assert.deepStrictEqual(resultado, { ok: false, error: 'Connection timeout' });
      assert.strictEqual(rede.fabrica.requisicoes[0].abortada, true);
    },
  },
  {
    nome: 'Testar proxy: resposta dentro do prazo não aborta e proxy sem usuário não responde ao login',
    roteiro: responder(204),
    consultar: (rede) => rede.verificarProxy(PROXY_SEM_SENHA),
    prazo: true,
    confere: (resultado, rede) => {
      assert.deepStrictEqual(resultado, { ok: true });
      assert.strictEqual(rede.fabrica.requisicoes[0].abortada, false);
      assert.strictEqual(rede.fabrica.requisicoes[0].listenerCount('login'), 0);
    },
  },
  {
    nome: 'Testar proxy: o usuário e a senha saem pelo login da requisição, só quando o pedido vem do proxy',
    comLogin: true,
    roteiro: responder(204),
    consultar: (rede) => rede.verificarProxy(PROXY_COM_SENHA),
    confere: (resultado) => assert.deepStrictEqual(resultado, { ok: true }),
  },
  {
    nome: 'geolocalização: o usuário e a senha do proxy chegam ao proxy pelo login da requisição',
    comLogin: true,
    roteiro: entregarOGeo,
    consultar: (rede) => rede.consultarGeoOtimo(PROXY_COM_SENHA),
    confere: (resultado) => assert.strictEqual(resultado.country, 'BR'),
  },
];

for (const caso of CASOS) {
  test(caso.nome, async (t) => {
    const respostas = loginsPedidos();
    if (caso.prazo) t.mock.timers.enable({ apis: ['setTimeout'] });
    const rede = prepararARede((requisicao) => {
      if (caso.comLogin) pedirOLoginDoProxy(requisicao, respostas);
      if (caso.roteiro) caso.roteiro(requisicao);
    });
    const andamento = caso.consultar(rede);
    if (caso.prazo) {
      await proximoCiclo();
      await proximoCiclo();
      t.mock.timers.tick(5000);
    }
    caso.confere(await andamento, rede);
    if (caso.comLogin) assert.deepStrictEqual(respostas, loginDoProxy);
    assert.strictEqual(rede.sessao.listenerCount('login'), 0);
  });
}
