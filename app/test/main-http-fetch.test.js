'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { carregarMain } = require('./ajuda/carregar-main');

function axiosFalso(resposta) {
  const pedidos = [];
  const chamar = async (configuracao) => {
    pedidos.push(configuracao);
    if (resposta instanceof Error) throw resposta;
    return resposta;
  };
  chamar.pedidos = pedidos;
  return chamar;
}

test('http-fetch: GET por padrão com 30 s de limite, e devolve status, dados e cabeçalhos', async () => {
  const axios = axiosFalso({ status: 200, data: { ok: 1 }, headers: { 'x-a': 'b' }, ignorado: true });
  const main = carregarMain({ modulos: { axios } });
  assert.deepStrictEqual(await main.invocar('http-fetch', { url: 'https://exemplo.test/a' }), {
    success: true, status: 200, data: { ok: 1 }, headers: { 'x-a': 'b' },
  });
  assert.deepStrictEqual(await main.invocar('http-fetch', { url: 'https://exemplo.test/b', method: 'POST', headers: { h: '1' }, body: 'corpo' }), {
    success: true, status: 200, data: { ok: 1 }, headers: { 'x-a': 'b' },
  });
  assert.deepStrictEqual(axios.pedidos, [
    { url: 'https://exemplo.test/a', method: 'GET', headers: {}, data: undefined, timeout: 30000 },
    { url: 'https://exemplo.test/b', method: 'POST', headers: { h: '1' }, data: 'corpo', timeout: 30000 },
  ]);
});

test('http-fetch: o erro vira { error, status, data } com os dados da resposta quando existem', async () => {
  const comResposta = Object.assign(new Error('Request failed'), { response: { status: 404, data: 'nada' } });
  const principal = carregarMain({ modulos: { axios: axiosFalso(comResposta) } });
  assert.deepStrictEqual(await principal.invocar('http-fetch', { url: 'x' }), { error: 'Request failed', status: 404, data: 'nada' });
  const semResposta = carregarMain({ modulos: { axios: axiosFalso(new Error('timeout of 30000ms exceeded')) } });
  assert.deepStrictEqual(await semResposta.invocar('http-fetch', { url: 'x' }), { error: 'timeout of 30000ms exceeded', status: undefined, data: undefined });
});
