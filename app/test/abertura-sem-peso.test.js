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

async function carregarEUsar(arquivo, pacote, falso, usar) {
  let pedidosAoCarregar = [];
  const pedidos = await comPacotesFalsos({ [pacote]: falso }, async lista => {
    const modulo = carregarSemRuido(arquivo);
    pedidosAoCarregar = [...lista];
    await usar(modulo);
  });
  assert.strictEqual(pedidosAoCarregar.includes(pacote), false);
  return pedidos.filter(pedido => pedido === pacote).length;
}

function escolhaDoNavegador() {
  const farm = { getChromeExecutablePath: () => 'chrome-do-teste', getFirefoxExecutablePath: () => 'firefox-do-teste' };
  const escolhas = [];
  return {
    falso: { chromium: { nome: 'chromium' }, firefox: { nome: 'firefox' } },
    usar: ({ escolherNavegador }) => escolhas.push(escolherNavegador(farm, { browser: 'firefox' }), escolherNavegador(farm, {})),
    observar: () => escolhas.map(({ nome, executavel, lancador }) => [nome, executavel, lancador.nome]),
    pedidos: 2,
    esperado: [['firefox', 'firefox-do-teste', 'firefox'], ['chrome', 'chrome-do-teste', 'chromium']],
  };
}

function buscaNoYoutube() {
  const consultas = [];
  const resultados = [];
  return {
    falso: async consulta => {
      consultas.push(consulta);
      return { videos: [{ url: 'https://video', title: 'Vídeo' }], playlists: [{ url: 'https://lista', title: 'Lista', videoCount: 7 }] };
    },
    usar: async ({ buscarNoYoutube }) => {
      resultados.push(await buscarNoYoutube({ type: 'video', searchQuery: 'gatos' }), await buscarNoYoutube({ type: 'playlist', searchQuery: 'gatos' }));
    },
    observar: () => ({ resultados, consultas }),
    pedidos: 2,
    esperado: {
      resultados: [{ url: 'https://video', title: 'Vídeo', totalCount: 1 }, { url: 'https://lista', title: 'Lista', totalCount: 7 }],
      consultas: ['gatos', 'gatos full playlist'],
    },
  };
}

function subidaDoRtmp() {
  const criados = [];
  class ServidorFalso {
    constructor(configuracao) { this.configuracao = configuracao; criados.push(this); }
    run() { this.rodando = true; }
  }
  return {
    falso: ServidorFalso,
    usar: ({ startRtmpServer }) => { startRtmpServer(); startRtmpServer(); },
    observar: () => criados.map(({ rodando, configuracao }) => [rodando, configuracao.rtmp.port]),
    pedidos: 1,
    esperado: [[true, 11935]],
  };
}

const USADOS_NA_HORA = [
  { nome: 'escolherNavegador carrega o playwright só na escolha e entrega o lançador do Firefox ou o do Chromium', arquivo: 'services/farm-lancador.js', pacote: 'playwright', montar: escolhaDoNavegador },
  { nome: 'buscarNoYoutube carrega o yt-search só na busca e devolve o primeiro vídeo e a primeira playlist', arquivo: 'services/ytdlp-pedido.js', pacote: 'yt-search', montar: buscaNoYoutube },
  { nome: 'startRtmpServer carrega o node-media-server só ao subir o servidor, uma vez, na porta de sempre', arquivo: 'services/rtmp-server.js', pacote: 'node-media-server', montar: subidaDoRtmp },
];

for (const { nome, arquivo, pacote, montar } of USADOS_NA_HORA) {
  test(nome, async () => {
    const { falso, usar, observar, pedidos, esperado } = montar();
    assert.strictEqual(await carregarEUsar(arquivo, pacote, falso, usar), pedidos);
    assert.deepStrictEqual(observar(), esperado);
  });
}
