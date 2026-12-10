'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { carregarEUsar, criarDuble } = require('./abertura-sem-peso.palco');

const CARREGADOS_SO_NO_USO = [
  { arquivo: 'main.sistema.js', pacotes: ['axios', 'systeminformation'] },
  { arquivo: 'services/rtmp-server.js', pacotes: ['node-media-server'] },
  { arquivo: 'services/farm-lancador.js', pacotes: ['playwright'] },
  { arquivo: 'services/browser-ciclo-de-vida.js', pacotes: ['playwright'] },
  { arquivo: 'services/nova-studio-controller.js', pacotes: ['@google/genai'] },
];

for (const { arquivo, pacotes, falsos = [] } of CARREGADOS_SO_NO_USO) {
  test(`${arquivo} não carrega ${pacotes.join(' nem ')} ao ser carregado`, async () => {
    const { aoCarregar } = await carregarEUsar(arquivo, Object.fromEntries(falsos.map(pedido => [pedido, criarDuble()])), () => {});
    assert.deepStrictEqual(aoCarregar.filter(pedido => pacotes.includes(pedido)), []);
  });
}

test('escolherNavegador pede o playwright na escolha e entrega o lançador do Firefox ou o do Chromium', async () => {
  const farm = { getChromeExecutablePath: () => 'chrome-do-teste', getFirefoxExecutablePath: () => 'firefox-do-teste' };
  const playwright = { chromium: { nome: 'chromium' }, firefox: { nome: 'firefox' } };
  let escolhas = [];
  const pedidos = await carregarEUsar('services/farm-lancador.js', { playwright }, ({ escolherNavegador }) => {
    escolhas = [escolherNavegador(farm, { browser: 'firefox' }), escolherNavegador(farm, {})];
  });
  assert.deepStrictEqual(pedidos.noUso, ['playwright', 'playwright']);
  assert.deepStrictEqual(escolhas.map(({ nome, executavel, lancador }) => [nome, executavel, lancador.nome]), [['firefox', 'firefox-do-teste', 'firefox'], ['chrome', 'chrome-do-teste', 'chromium']]);
});

test('startRtmpServer pede o node-media-server ao subir o servidor, uma vez, na porta de sempre', async () => {
  const criados = [];
  class ServidorFalso {
    constructor(configuracao) { this.configuracao = configuracao; criados.push(this); }
    run() { this.rodando = true; }
  }
  const pedidos = await carregarEUsar('services/rtmp-server.js', { 'node-media-server': ServidorFalso }, ({ startRtmpServer }) => {
    startRtmpServer();
    startRtmpServer();
  });
  assert.deepStrictEqual(pedidos.noUso, ['node-media-server']);
  assert.deepStrictEqual(criados.map(({ rodando, configuracao }) => [rodando, configuracao.rtmp.port]), [[true, 11935]]);
});
