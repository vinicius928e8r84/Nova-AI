'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const os = require('os');
const path = require('path');

const PASTA_DO_ELECTRON = path.join(__dirname, '..', 'electron') + path.sep;
const PASTA_DE_DADOS = os.tmpdir();
const ACESSOS_DO_ELETRON = ['getPath', 'getAppPath'];

const CARREGADOS_SO_NO_USO = [
  { arquivo: 'main.arquivos.js', pacotes: ['pdf-parse', 'mammoth'] },
  { arquivo: 'main.sistema.js', pacotes: ['axios', 'systeminformation'] },
  { arquivo: 'services/rtmp-server.js', pacotes: ['node-media-server'] },
  { arquivo: 'services/farm-lancador.js', pacotes: ['playwright'] },
  { arquivo: 'services/browser-ciclo-de-vida.js', pacotes: ['playwright'] },
  { arquivo: 'services/ytdlp-pedido.js', pacotes: ['yt-search'] },
  { arquivo: 'services/nova-studio-controller.js', pacotes: ['@google/genai'], falsos: ['./gemini-browser-engine'] },
];

function criarDuble() {
  return new Proxy(function () {}, {
    get: (alvo, chave) => {
      if (chave === 'then') return undefined;
      if (chave === Symbol.toPrimitive) return () => PASTA_DE_DADOS;
      return typeof chave === 'symbol' ? undefined : criarDuble();
    },
    apply: () => criarDuble(),
    construct: () => criarDuble(),
  });
}

function criarEletron() {
  const duble = criarDuble();
  const app = new Proxy({ isPackaged: false }, {
    get: (alvo, chave) => {
      if (ACESSOS_DO_ELETRON.includes(chave)) return () => PASTA_DE_DADOS;
      return chave in alvo ? alvo[chave] : duble[chave];
    },
  });
  return new Proxy({ app }, { get: (alvo, chave) => (chave in alvo ? alvo[chave] : duble[chave]) });
}

function ehPacoteDeTerceiros(pedido) {
  return !Module.isBuiltin(pedido) && !pedido.startsWith('.') && !path.isAbsolute(pedido);
}

function limparOsModulosDoApp() {
  for (const arquivo of Object.keys(require.cache)) {
    if (arquivo.startsWith(PASTA_DO_ELECTRON)) delete require.cache[arquivo];
  }
}

async function comPacotesFalsos(falsos, funcao) {
  const pedidos = [];
  const original = Module._load;
  Module._load = function carregar(pedido, ...resto) {
    if (ehPacoteDeTerceiros(pedido)) pedidos.push(pedido);
    if (Object.hasOwn(falsos, pedido)) return falsos[pedido];
    if (!ehPacoteDeTerceiros(pedido)) return original.call(this, pedido, ...resto);
    return pedido === 'electron' ? criarEletron() : criarDuble();
  };
  limparOsModulosDoApp();
  try {
    await funcao(pedidos);
  } finally {
    Module._load = original;
    limparOsModulosDoApp();
  }
  return pedidos;
}

const SEM_LOG = { log: () => {}, info: () => {} };

function carregarSemRuido(arquivo) {
  const originais = { log: console.log, info: console.info };
  Object.assign(console, SEM_LOG);
  try {
    return require(path.join(PASTA_DO_ELECTRON, arquivo));
  } finally {
    Object.assign(console, originais);
  }
}

for (const { arquivo, pacotes, falsos = [] } of CARREGADOS_SO_NO_USO) {
  test(`${arquivo} não carrega ${pacotes.join(' nem ')} ao ser carregado`, async () => {
    const pedidos = await comPacotesFalsos(Object.fromEntries(falsos.map(pedido => [pedido, criarDuble()])), () => carregarSemRuido(arquivo));
    assert.deepStrictEqual(pedidos.filter(pedido => pacotes.includes(pedido)), []);
  });
}

test('escolherNavegador carrega o playwright só na escolha e entrega o lançador do Firefox ou o do Chromium', async () => {
  const playwright = { chromium: { nome: 'chromium' }, firefox: { nome: 'firefox' } };
  const farm = { getChromeExecutablePath: () => 'chrome-do-teste', getFirefoxExecutablePath: () => 'firefox-do-teste' };
  const escolhas = [];
  const antesDaEscolha = [];
  await comPacotesFalsos({ playwright }, pedidos => {
    const { escolherNavegador } = carregarSemRuido('services/farm-lancador.js');
    antesDaEscolha.push(...pedidos);
    escolhas.push(escolherNavegador(farm, { browser: 'firefox' }), escolherNavegador(farm, {}));
  });
  assert.strictEqual(antesDaEscolha.includes('playwright'), false);
  assert.deepStrictEqual(escolhas.map(({ nome, executavel, lancador }) => [nome, executavel, lancador.nome]), [
    ['firefox', 'firefox-do-teste', 'firefox'],
    ['chrome', 'chrome-do-teste', 'chromium'],
  ]);
});

test('buscarNoYoutube carrega o yt-search só na busca e devolve o primeiro vídeo e a primeira playlist', async () => {
  const consultas = [];
  const ytSearch = async consulta => {
    consultas.push(consulta);
    return { videos: [{ url: 'https://video', title: 'Vídeo' }], playlists: [{ url: 'https://lista', title: 'Lista', videoCount: 7 }] };
  };
  const antesDaBusca = [];
  const resultados = [];
  await comPacotesFalsos({ 'yt-search': ytSearch }, async pedidos => {
    const { buscarNoYoutube } = carregarSemRuido('services/ytdlp-pedido.js');
    antesDaBusca.push(...pedidos);
    resultados.push(await buscarNoYoutube({ type: 'video', searchQuery: 'gatos' }));
    resultados.push(await buscarNoYoutube({ type: 'playlist', searchQuery: 'gatos' }));
  });
  assert.strictEqual(antesDaBusca.includes('yt-search'), false);
  assert.deepStrictEqual(resultados, [
    { url: 'https://video', title: 'Vídeo', totalCount: 1 },
    { url: 'https://lista', title: 'Lista', totalCount: 7 },
  ]);
  assert.deepStrictEqual(consultas, ['gatos', 'gatos full playlist']);
});

test('startRtmpServer carrega o node-media-server só ao subir o servidor, uma vez, na porta de sempre', async () => {
  const criados = [];
  class ServidorFalso {
    constructor(configuracao) { this.configuracao = configuracao; criados.push(this); }
    run() { this.rodando = true; }
  }
  const antesDeSubir = [];
  const pedidos = await comPacotesFalsos({ 'node-media-server': ServidorFalso }, pedidosAteAgora => {
    const rtmp = carregarSemRuido('services/rtmp-server.js');
    antesDeSubir.push(...pedidosAteAgora);
    rtmp.startRtmpServer();
    rtmp.startRtmpServer();
  });
  assert.strictEqual(antesDeSubir.includes('node-media-server'), false);
  assert.strictEqual(pedidos.filter(pedido => pedido === 'node-media-server').length, 1);
  assert.strictEqual(criados.length, 1);
  assert.strictEqual(criados[0].rodando, true);
  assert.strictEqual(criados[0].configuracao.rtmp.port, 11935);
});
