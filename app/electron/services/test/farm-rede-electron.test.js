'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { prepararARede, responder, entregarOGeo } = require('./farm-rede-electron.palco');

const PROXY_SEM_SENHA = { id: 'profile_01', proxy: 'proxy.test:8080' };
const PROXY_COM_SENHA = { id: 'profile_01', proxy: 'usuario:senha@proxy.test:8080' };
const LOGIN_DO_PROXY = { proxy: [['usuario', 'senha']], outro: [] };

const proximoCiclo = () => new Promise((resolve) => setImmediate(resolve));

function pedirOLoginDoProxy(requisicao, respostas) {
  for (const [isProxy, quem] of [[true, 'proxy'], [false, 'outro']]) {
    requisicao.emit('login', { isProxy }, (...argumentos) => respostas[quem].push(argumentos));
  }
}

const respostaFoiLidaOuAbortada = (requisicao) => requisicao.respostas.some((resposta) => resposta.listenerCount('data') > 0) || requisicao.abortada;

const CASOS = [
  {
    nome: 'Testar proxy: a resposta 407 de proxy com senha, sem usuário no perfil, é lida ou a requisição é abortada',
    roteiro: responder(407),
    consultar: (rede) => rede.verificarProxy(PROXY_SEM_SENHA),
    confere: (resultado, rede) => {
      assert.deepStrictEqual(resultado, { ok: false, error: 'Bad status code: 407' });
      assert.strictEqual(respostaFoiLidaOuAbortada(rede.requisicoes[0]), true);
    },
  },
  {
    nome: 'Testar proxy: sem resposta em 5 s aborta a requisição e avisa o tempo esgotado',
    consultar: (rede) => rede.verificarProxy(PROXY_SEM_SENHA),
    prazo: true,
    confere: (resultado, rede) => {
      assert.deepStrictEqual(resultado, { ok: false, error: 'Connection timeout' });
      assert.strictEqual(rede.requisicoes[0].abortada, true);
    },
  },
  {
    nome: 'Testar proxy: resposta dentro do prazo não aborta e proxy sem usuário não responde ao login',
    roteiro: responder(204),
    consultar: (rede) => rede.verificarProxy(PROXY_SEM_SENHA),
    prazo: true,
    confere: (resultado, rede) => {
      assert.deepStrictEqual(resultado, { ok: true });
      assert.strictEqual(rede.requisicoes[0].abortada, false);
      assert.strictEqual(rede.requisicoes[0].listenerCount('login'), 0);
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
    const respostas = { proxy: [], outro: [] };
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
    if (caso.comLogin) assert.deepStrictEqual(respostas, LOGIN_DO_PROXY);
    assert.strictEqual(rede.sessao.listenerCount('login'), 0);
  });
}
