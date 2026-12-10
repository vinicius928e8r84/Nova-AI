'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { EventEmitter } = require('events');
const { carregarMain } = require('./ajuda/carregar-main');

const PASTA_DO_ELECTRON = path.join(__dirname, '..', 'electron');
const PASTA_REAL_DO_YOUTUBE = path.join(PASTA_DO_ELECTRON, '..', 'youtube_auto');
const MODULO_DAS_EXPORTACOES = path.join(PASTA_DO_ELECTRON, 'services', 'kling-exportacoes.js');
const AGORA = 1790000000000;

const CANAIS_HANDLE = [
  'get-ytdl-stats', 'start-autonomous-download', 'smart-ytdl-check-confirm',
  'save-youtube-settings', 'get-youtube-settings', 'get-exported-files', 'kling:save-video', 'kling:convert-picture-to-video',
  'run-youtube-pipeline', 'start-manual-download', 'cancel-manual-download', 'open-downloader-folder',
];

function silenciando(funcao) {
  const antes = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  console.log = console.info = console.warn = console.error = () => {};
  return Promise.resolve().then(funcao).finally(() => Object.assign(console, antes));
}

function anotandoConsole(funcao) {
  const antes = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  const chamadas = [];
  console.log = console.info = (...partes) => chamadas.push(['saida', ...partes]);
  console.warn = console.error = (...partes) => chamadas.push(['erro', ...partes]);
  return Promise.resolve().then(funcao).then((resultado) => ({ resultado, chamadas })).finally(() => Object.assign(console, antes));
}

function comRelogio(funcao) {
  const original = Date.now;
  Date.now = () => AGORA;
  return Promise.resolve().then(funcao).finally(() => { Date.now = original; });
}

function comChaveDoGemini(valor, funcao) {
  const antes = process.env.GEMINI_API_KEY;
  if (valor === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = valor;
  return Promise.resolve().then(funcao).finally(() => {
    if (antes === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = antes;
  });
}

function fsRedirecionado(estado, ajustes) {
  const traduzir = (argumento) => {
    if (typeof argumento !== 'string' || !argumento.startsWith(PASTA_REAL_DO_YOUTUBE)) return argumento;
    return path.join(estado.raiz, 'youtube_auto', argumento.slice(PASTA_REAL_DO_YOUTUBE.length));
  };
  return new Proxy(fs, {
    get(alvo, chave) {
      if (ajustes[chave]) return (...argumentos) => ajustes[chave](alvo, traduzir, ...argumentos);
      const valor = alvo[chave];
      return typeof valor === 'function' ? (...argumentos) => valor.apply(alvo, argumentos.map(traduzir)) : valor;
    },
  });
}

function exportacoesSobre(fsFalso) {
  const carregarAntes = Module._load;
  Module._load = function (pedido, pai, ...resto) {
    if (pai?.filename === MODULO_DAS_EXPORTACOES && pedido === 'fs') return fsFalso;
    return carregarAntes.call(this, pedido, pai, ...resto);
  };
  try {
    delete require.cache[MODULO_DAS_EXPORTACOES];
    return require(MODULO_DAS_EXPORTACOES);
  } finally {
    Module._load = carregarAntes;
    delete require.cache[MODULO_DAS_EXPORTACOES];
  }
}

function processoFalso() {
  const processo = new EventEmitter();
  processo.stdout = new EventEmitter();
  processo.stderr = new EventEmitter();
  return processo;
}

function cenario({ fsAjustes = {}, modulos = {}, eletron = {} } = {}) {
  const estado = { raiz: null };
  const diario = { exec: [], processos: [] };
  const child_process = {
    spawn: () => { throw new Error('spawn fora do teste'); },
    execFile: () => { throw new Error('execFile fora do teste'); },
    exec: (comando, opcoes) => {
      diario.exec.push({ comando, opcoes });
      const processo = processoFalso();
      diario.processos.push(processo);
      return processo;
    },
  };
  const osFalso = { ...os, homedir: () => path.join(estado.raiz, 'casa'), tmpdir: () => path.join(estado.raiz, 'tmp') };
  const fsDoCenario = fsRedirecionado(estado, fsAjustes);
  const main = carregarMain({
    electron: eletron,
    modulos: { child_process, os: osFalso, fs: fsDoCenario, './services/kling-exportacoes': exportacoesSobre(fsDoCenario), ...modulos },
    preparar: (raiz) => {
      estado.raiz = raiz;
      fs.mkdirSync(path.join(raiz, 'tmp'), { recursive: true });
    },
  });
  const youtube = (...partes) => path.join(estado.raiz, 'youtube_auto', ...partes);
  return { main, diario, youtube, raiz: estado.raiz };
}

function chamar(main, canal, evento, ...argumentos) {
  return silenciando(() => main.canais.handle.get(canal)(evento, ...argumentos));
}

test('o YouTube e o Kling registram os 12 canais handle de hoje', () => {
  const { main } = cenario();
  for (const canal of CANAIS_HANDLE) assert.ok(main.canais.handle.has(canal), `handle ${canal}`);
  for (const canal of CANAIS_HANDLE) assert.ok(!main.canais.on.has(canal), `${canal} nao e on`);
});

test('get-ytdl-stats responde zero downloads', async () => {
  const { main } = cenario();
  assert.deepStrictEqual(await main.invocar('get-ytdl-stats'), { totalDownloads: 0 });
});

test('start-autonomous-download chama o smartDownload com a busca, o formato e o tipo e responde true, ou false sem gerente', async () => {
  const { main } = cenario();
  const chamadas = [];
  main.app.ytdlpManager = { smartDownload: async (...argumentos) => { chamadas.push(argumentos); } };
  assert.strictEqual(await main.invocar('start-autonomous-download', { searchQuery: 'lofi', format: 'mp3', type: 'audio' }), true);
  assert.strictEqual(await main.invocar('start-autonomous-download', { searchQuery: 'jazz', format: 'mp4', type: 'video' }), true);
  assert.deepStrictEqual(chamadas, [['lofi', 'mp3', 'audio'], ['jazz', 'mp4', 'video']]);
  main.app.ytdlpManager = null;
  assert.strictEqual(await main.invocar('start-autonomous-download', { searchQuery: 'x' }), false);
});

test('smart-ytdl-check-confirm devolve a resposta do handleConfirmation, ou false sem gerente', async () => {
  const { main } = cenario();
  const mensagens = [];
  main.app.ytdlpManager = { handleConfirmation: async (mensagem) => { mensagens.push(mensagem); return 'confirmado'; } };
  assert.strictEqual(await main.invocar('smart-ytdl-check-confirm', 'sim'), 'confirmado');
  assert.deepStrictEqual(mensagens, ['sim']);
  main.app.ytdlpManager = null;
  assert.strictEqual(await main.invocar('smart-ytdl-check-confirm', 'sim'), false);
});

test('start-manual-download repassa url, formato e tipo e responde true; cancel-manual-download devolve o do gerente; sem gerente os dois dao false', async () => {
  const { main } = cenario();
  const chamadas = [];
  main.app.ytdlpManager = {
    manualDownload: async (...argumentos) => { chamadas.push(argumentos); },
    cancelManualDownload: () => 'cancelado',
  };
  assert.strictEqual(await main.invocar('start-manual-download', { url: 'https://v', format: 'mp4', type: 'video' }), true);
  assert.deepStrictEqual(chamadas, [['https://v', 'mp4', 'video']]);
  assert.strictEqual(await main.invocar('cancel-manual-download'), 'cancelado');
  main.app.ytdlpManager = null;
  assert.strictEqual(await main.invocar('start-manual-download', { url: 'u' }), false);
  assert.strictEqual(await main.invocar('cancel-manual-download'), false);
});

test('open-downloader-folder cria Downloads/Nova Downloads na casa do usuario, mostra a pasta e responde true', async () => {
  const mostradas = [];
  const { main, raiz } = cenario({ eletron: { shell: { showItemInFolder: (pasta) => mostradas.push(pasta) } } });
  const pasta = path.join(raiz, 'casa', 'Downloads', 'Nova Downloads');
  assert.strictEqual(await main.invocar('open-downloader-folder'), true);
  assert.ok(fs.statSync(pasta).isDirectory());
  assert.strictEqual(await main.invocar('open-downloader-folder'), true);
  assert.deepStrictEqual(mostradas, [pasta, pasta]);
});

test('open-downloader-folder responde false quando nao consegue criar a pasta ou mostrar', async () => {
  const mostradas = [];
  const { main, raiz } = cenario({ eletron: { shell: { showItemInFolder: (pasta) => mostradas.push(pasta) } } });
  fs.mkdirSync(path.join(raiz, 'casa'), { recursive: true });
  fs.writeFileSync(path.join(raiz, 'casa', 'Downloads'), 'arquivo no lugar da pasta');
  assert.strictEqual(await main.invocar('open-downloader-folder'), false);
  assert.deepStrictEqual(mostradas, []);
  const quebrada = cenario({ eletron: { shell: { showItemInFolder: () => { throw new Error('sem shell'); } } } });
  assert.strictEqual(await quebrada.main.invocar('open-downloader-folder'), false);
});

const ENV_PADRAO = 'VIDEO_DIR=./videos\nDEFAULT_PRIVACY=private\nDEFAULT_CATEGORY=22\nWHISPER_MODEL=base\n';

test('save-youtube-settings cria a pasta e o .env de padrao com a chave do Gemini no fim', async () => {
  const { main, youtube } = cenario();
  assert.deepStrictEqual(await main.invocar('save-youtube-settings', { geminiKey: 'chave-1' }), { success: true });
  assert.strictEqual(fs.readFileSync(youtube('.env'), 'utf8'), `${ENV_PADRAO}\nGEMINI_API_KEY=chave-1`);
  assert.strictEqual(fs.existsSync(youtube('client_secret.json')), false);
});

test('save-youtube-settings troca no .env existente a chave, o video e a capa, e acrescenta o que falta', async () => {
  const { main, youtube } = cenario();
  fs.mkdirSync(youtube(), { recursive: true });
  fs.writeFileSync(youtube('.env'), 'A=1\nGEMINI_API_KEY=velha\nSELECTED_VIDEO_PATH=/v/velho.mp4\nGEMINI_API_KEY=repetida\n');
  assert.deepStrictEqual(await main.invocar('save-youtube-settings', { geminiKey: 'nova', selectedVideoPath: '/v/novo.mp4', selectedThumbnailPath: '/c/capa.png' }), { success: true });
  assert.strictEqual(fs.readFileSync(youtube('.env'), 'utf8'), 'A=1\nGEMINI_API_KEY=nova\nSELECTED_VIDEO_PATH=/v/novo.mp4\nGEMINI_API_KEY=nova\n\nSELECTED_THUMBNAIL_PATH=/c/capa.png');
  assert.deepStrictEqual(await main.invocar('save-youtube-settings', { geminiKey: 'outra', selectedThumbnailPath: '/c/outra.png' }), { success: true });
  assert.strictEqual(fs.readFileSync(youtube('.env'), 'utf8'), 'A=1\nGEMINI_API_KEY=outra\nSELECTED_VIDEO_PATH=/v/novo.mp4\nGEMINI_API_KEY=outra\n\nSELECTED_THUMBNAIL_PATH=/c/outra.png');
});

test('save-youtube-settings acrescenta video e capa ao .env sem essas linhas e trata o $ do valor como a troca do replace faz', async () => {
  const { main, youtube } = cenario();
  await main.invocar('save-youtube-settings', { geminiKey: 'k', selectedVideoPath: '/v.mp4', selectedThumbnailPath: '/c.png' });
  assert.strictEqual(fs.readFileSync(youtube('.env'), 'utf8'), `${ENV_PADRAO}\nGEMINI_API_KEY=k\nSELECTED_VIDEO_PATH=/v.mp4\nSELECTED_THUMBNAIL_PATH=/c.png`);
  await main.invocar('save-youtube-settings', { geminiKey: 'a$&b' });
  assert.match(fs.readFileSync(youtube('.env'), 'utf8'), /GEMINI_API_KEY=aGEMINI_API_KEY=kb/);
});

test('save-youtube-settings sem geminiKey nao mexe no .env, mesmo com video e capa', async () => {
  const { main, youtube } = cenario();
  assert.deepStrictEqual(await main.invocar('save-youtube-settings', { selectedVideoPath: '/v.mp4' }), { success: true });
  assert.strictEqual(fs.existsSync(youtube('.env')), false);
  assert.ok(fs.statSync(youtube()).isDirectory());
});

test('save-youtube-settings grava o client_secret.json quando e um JSON, recusa o texto invalido e ignora o vazio', async () => {
  const { main, youtube } = cenario();
  const JSON_VALIDO = '{"installed":{"client_id":"x"}}';
  assert.deepStrictEqual(await main.invocar('save-youtube-settings', { clientSecret: JSON_VALIDO }), { success: true });
  assert.strictEqual(fs.readFileSync(youtube('client_secret.json'), 'utf8'), JSON_VALIDO);
  assert.deepStrictEqual(await main.invocar('save-youtube-settings', { clientSecret: '{quebrado' }), { success: false, error: 'Invalid JSON format in client_secret.json. Please check your copy-paste.' });
  assert.strictEqual(fs.readFileSync(youtube('client_secret.json'), 'utf8'), JSON_VALIDO);
  assert.deepStrictEqual(await main.invocar('save-youtube-settings', { clientSecret: '   ' }), { success: true });
  assert.deepStrictEqual(await main.invocar('save-youtube-settings', { clientSecret: '' }), { success: true });
  assert.strictEqual(fs.readFileSync(youtube('client_secret.json'), 'utf8'), JSON_VALIDO);
});

test('save-youtube-settings devolve o erro de cada escrita que falha e o erro de sistema do que sobra', async () => {
  const falhaEm = (nome) => ({
    writeFileSync: (real, traduzir, arquivo, ...resto) => {
      if (path.basename(arquivo) === nome) throw new Error('sem permissao');
      return real.writeFileSync(traduzir(arquivo), ...resto);
    },
  });
  const semEnv = cenario({ fsAjustes: falhaEm('.env') });
  assert.deepStrictEqual(await semEnv.main.invocar('save-youtube-settings', { geminiKey: 'k' }), { success: false, error: 'Failed to write .env file. Permission denied.' });
  const semSegredo = cenario({ fsAjustes: falhaEm('client_secret.json') });
  assert.deepStrictEqual(await semSegredo.main.invocar('save-youtube-settings', { clientSecret: '{}' }), { success: false, error: 'Failed to write client_secret.json. Permission denied.' });
  const semPasta = cenario({ fsAjustes: { mkdirSync: () => { throw new Error('negado'); } } });
  assert.deepStrictEqual(await semPasta.main.invocar('save-youtube-settings', { geminiKey: 'k' }), { success: false, error: 'Failed to create youtube_auto folder. Permission denied.' });
  const { main } = cenario();
  const { resultado, chamadas } = await anotandoConsole(() => main.canais.handle.get('save-youtube-settings')({ sender: {} }, { clientSecret: 5 }));
  assert.deepStrictEqual(resultado, { success: false, error: 'System error: clientSecret.trim is not a function' });
  assert.strictEqual(chamadas[0][0], 'erro');
  assert.strictEqual(chamadas[0][1], 'Failed to save YouTube settings:');
});

test('get-youtube-settings devolve vazio sem arquivos, e le a chave, o video, a capa e o client_secret com os espacos cortados', async () => {
  const { main, youtube } = cenario();
  assert.deepStrictEqual(await main.invocar('get-youtube-settings'), { geminiKey: '', clientSecret: '', selectedVideoPath: '', selectedThumbnailPath: '' });
  fs.mkdirSync(youtube(), { recursive: true });
  fs.writeFileSync(youtube('.env'), 'GEMINI_API_KEY=  abc  \r\nSELECTED_VIDEO_PATH=/v.mp4\r\nSELECTED_THUMBNAIL_PATH=/c.png\n');
  fs.writeFileSync(youtube('client_secret.json'), '{"a": 1}\n');
  assert.deepStrictEqual(await main.invocar('get-youtube-settings'), { geminiKey: 'abc', clientSecret: '{"a": 1}\n', selectedVideoPath: '/v.mp4', selectedThumbnailPath: '/c.png' });
  fs.writeFileSync(youtube('.env'), 'OUTRA=1\n');
  assert.deepStrictEqual(await main.invocar('get-youtube-settings'), { geminiKey: '', clientSecret: '{"a": 1}\n', selectedVideoPath: '', selectedThumbnailPath: '' });
});

test('get-youtube-settings devolve so a chave e o client_secret vazios quando a leitura falha', async () => {
  const { main, youtube } = cenario();
  fs.mkdirSync(youtube('.env'), { recursive: true });
  assert.deepStrictEqual(await main.invocar('get-youtube-settings'), { geminiKey: '', clientSecret: '' });
});

function arquivoComData(pasta, nome, tamanho, nascimento) {
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, nome), 'x'.repeat(tamanho));
  return { nome, nascimento: new Date(nascimento) };
}

const pastaDosVideos = (main) => path.join(main.pasta('userData'), 'exports');

test('get-exported-files cria a pasta dos videos nos dados do usuario e devolve lista vazia quando ela nao existe', async () => {
  const { main, youtube } = cenario();
  assert.deepStrictEqual(await main.invocar('get-exported-files'), []);
  assert.ok(fs.statSync(pastaDosVideos(main)).isDirectory());
  assert.strictEqual(fs.existsSync(youtube('exports')), false);
  assert.deepStrictEqual(await main.invocar('get-exported-files'), []);
});

test('get-exported-files usa a pasta de pastaDosVideosExportados, fora da pasta do app', async () => {
  const { main } = cenario();
  const { pastaDosVideosExportados } = exportacoesSobre(fsRedirecionado({ raiz: main.raiz }, {}));
  const appSoComDadosDoUsuario = { getPath: (nome) => main.pasta(nome) };
  assert.strictEqual(pastaDosVideosExportados(appSoComDadosDoUsuario), pastaDosVideos(main));
  arquivoComData(pastaDosVideos(main), 'v.mp4', 2, '2026-01-01T00:00:00.000Z');
  const [video] = await main.invocar('get-exported-files');
  assert.strictEqual(path.dirname(video.path), pastaDosVideos(main));
  assert.ok(!video.path.startsWith(path.join(PASTA_DO_ELECTRON, '..') + path.sep));
});

test('get-exported-files traz os videos da pasta antiga dentro do app para a dos dados do usuario e os lista', async () => {
  const { main, youtube } = cenario();
  arquivoComData(youtube('exports'), 'kling_video_1.mp4', 4, '2026-01-01T00:00:00.000Z');
  arquivoComData(youtube('exports'), 'kling_video_2.mp4', 6, '2026-01-02T00:00:00.000Z');
  fs.mkdirSync(youtube('exports', 'subpasta'));
  const lista = await main.invocar('get-exported-files');
  assert.deepStrictEqual(lista.map((video) => [video.name, video.path, video.size]).sort(), [
    ['kling_video_1.mp4', path.join(pastaDosVideos(main), 'kling_video_1.mp4'), 4],
    ['kling_video_2.mp4', path.join(pastaDosVideos(main), 'kling_video_2.mp4'), 6],
  ]);
  assert.deepStrictEqual(fs.readdirSync(youtube('exports')), ['subpasta']);
  assert.strictEqual(fs.readFileSync(path.join(pastaDosVideos(main), 'kling_video_2.mp4'), 'utf8'), 'xxxxxx');
});

test('get-exported-files nao sobrescreve o video que ja esta na pasta nova com o de mesmo nome da antiga e traz o da antiga para um nome livre ao lado', async () => {
  const { main, youtube } = cenario();
  arquivoComData(youtube('exports'), 'kling_video_1.mp4', 9, '2026-01-01T00:00:00.000Z');
  arquivoComData(pastaDosVideos(main), 'kling_video_1.mp4', 3, '2026-01-01T00:00:00.000Z');
  const lista = await main.invocar('get-exported-files');
  assert.deepStrictEqual(lista.map((video) => [video.name, video.size]).sort(), [['kling_video_1 (2).mp4', 9], ['kling_video_1.mp4', 3]]);
  assert.deepStrictEqual(fs.readdirSync(youtube('exports')), []);
});

test('get-exported-files lista so os arquivos, com nome, caminho, tamanho e criacao, do mais novo para o mais velho', async () => {
  const nascimentos = new Map();
  const { main } = cenario({
    fsAjustes: {
      statSync: (real, traduzir, arquivo) => {
        const estatistica = real.statSync(traduzir(arquivo));
        const nascimento = nascimentos.get(path.basename(arquivo));
        return nascimento ? { isFile: () => estatistica.isFile(), size: estatistica.size, birthtime: nascimento } : estatistica;
      },
    },
  });
  const pasta = pastaDosVideos(main);
  for (const [nome, tamanho, data] of [['a.mp4', 3, '2026-01-01T00:00:00.000Z'], ['b.mp4', 5, '2026-03-01T00:00:00.000Z'], ['c.png', 1, '2026-02-01T00:00:00.000Z']]) {
    const { nascimento } = arquivoComData(pasta, nome, tamanho, data);
    nascimentos.set(nome, nascimento);
  }
  fs.mkdirSync(path.join(pasta, 'subpasta'));
  const caminhoReal = (nome) => path.join(pasta, nome);
  assert.deepStrictEqual(await main.invocar('get-exported-files'), [
    { name: 'b.mp4', path: caminhoReal('b.mp4'), size: 5, created: '2026-03-01T00:00:00.000Z' },
    { name: 'c.png', path: caminhoReal('c.png'), size: 1, created: '2026-02-01T00:00:00.000Z' },
    { name: 'a.mp4', path: caminhoReal('a.mp4'), size: 3, created: '2026-01-01T00:00:00.000Z' },
  ]);
});

test('get-exported-files devolve lista vazia e registra o erro quando a leitura falha', async () => {
  const { main } = cenario({ fsAjustes: { readdirSync: () => { throw new Error('disco ruim'); } } });
  fs.mkdirSync(pastaDosVideos(main), { recursive: true });
  const { resultado, chamadas } = await anotandoConsole(() => main.canais.handle.get('get-exported-files')({ sender: {} }));
  assert.deepStrictEqual(resultado, []);
  assert.strictEqual(chamadas[0][1], 'Error fetching exported files:');
  assert.strictEqual(chamadas[0][2].message, 'disco ruim');
});

test('get-exported-files ignora o que nao da para medir', async () => {
  const { main } = cenario({
    fsAjustes: {
      statSync: (real, traduzir, arquivo) => {
        if (path.basename(arquivo) === 'fantasma.mp4') throw new Error('sumiu');
        return real.statSync(traduzir(arquivo));
      },
    },
  });
  arquivoComData(pastaDosVideos(main), 'fantasma.mp4', 1, '2026-01-01T00:00:00.000Z');
  assert.deepStrictEqual(await main.invocar('get-exported-files'), []);
});

class KlingFalso {
  static construcoes = [];
  constructor(app) { KlingFalso.construcoes.push(app); this.pedidos = []; KlingFalso.ultimo = this; }
  async convertPictureToVideo(pedido) { this.pedidos.push(pedido); return KlingFalso.resposta(pedido); }
}

function comKling(resposta, opcoes = {}) {
  KlingFalso.construcoes = [];
  KlingFalso.resposta = resposta;
  return cenario({ ...opcoes, modulos: { './services/kling-video-service': KlingFalso } });
}

test('o servico do Kling e criado uma vez, com o app, quando os canais sao registrados', () => {
  const { main } = comKling(() => ({}));
  assert.strictEqual(KlingFalso.construcoes.length, 1);
  assert.strictEqual(KlingFalso.construcoes[0], main.app);
});

test('kling:convert-picture-to-video repassa o pedido com o progresso, manda o progresso a janela viva e devolve o resultado', async () => {
  const enviados = [];
  const { main } = comKling((pedido) => { pedido.onProgress({ passo: 1 }); return { success: true, video: '/v.mp4' }; });
  const evento = { sender: { isDestroyed: () => false, send: (canal, dados) => enviados.push([canal, dados]) } };
  assert.deepStrictEqual(await chamar(main, 'kling:convert-picture-to-video', evento, { prompt: 'gato', imagem: 'i.png' }), { success: true, video: '/v.mp4' });
  const pedido = KlingFalso.ultimo.pedidos[0];
  assert.deepStrictEqual({ ...pedido, onProgress: typeof pedido.onProgress }, { prompt: 'gato', imagem: 'i.png', onProgress: 'function' });
  assert.deepStrictEqual(enviados, [['kling:progress', { passo: 1 }]]);
});

test('kling:convert-picture-to-video nao manda progresso quando a janela morreu ou o evento nao tem remetente', async () => {
  const enviados = [];
  const { main } = comKling((pedido) => { pedido.onProgress({ passo: 2 }); return { success: true }; });
  const morto = { sender: { isDestroyed: () => true, send: (...partes) => enviados.push(partes) } };
  assert.deepStrictEqual(await chamar(main, 'kling:convert-picture-to-video', morto, {}), { success: true });
  assert.deepStrictEqual(await chamar(main, 'kling:convert-picture-to-video', {}, undefined), { success: true });
  assert.deepStrictEqual(enviados, []);
  assert.deepStrictEqual(KlingFalso.ultimo.pedidos.map((pedido) => Object.keys(pedido)), [['onProgress'], ['onProgress']]);
});

test('kling:convert-picture-to-video devolve o erro do servico e registra o pedido e a falha', async () => {
  const { main } = comKling(() => { throw new Error('sem credito'); });
  const { resultado, chamadas } = await anotandoConsole(() => main.canais.handle.get('kling:convert-picture-to-video')({ sender: {} }, { prompt: 'gato' }));
  assert.deepStrictEqual(resultado, { success: false, error: 'sem credito' });
  assert.deepStrictEqual(chamadas.map((c) => c.slice(0, 2)), [['saida', '[Main] Kling Picture-to-Video conversion requested:'], ['erro', '[Main] Kling video conversion error:']]);
  assert.strictEqual(chamadas[0][2], 'gato');
});

test('kling:save-video copia o video para Downloads sem sobrescrever, mostra na pasta e devolve o caminho', async () => {
  const mostradas = [];
  const { main, raiz } = cenario({ eletron: { shell: { showItemInFolder: (arquivo) => mostradas.push(arquivo) } } });
  const origem = path.join(raiz, 'gerado.mp4');
  fs.writeFileSync(origem, 'conteudo');
  const downloads = main.pasta('downloads');
  assert.deepStrictEqual(await main.invocar('kling:save-video', { sourcePath: origem }), { success: true, path: path.join(downloads, 'gerado.mp4') });
  assert.deepStrictEqual(await main.invocar('kling:save-video', { sourcePath: `file://${origem}` }), { success: true, path: path.join(downloads, 'gerado-2.mp4') });
  assert.deepStrictEqual(await main.invocar('kling:save-video', { sourcePath: origem }), { success: true, path: path.join(downloads, 'gerado-3.mp4') });
  assert.strictEqual(fs.readFileSync(path.join(downloads, 'gerado-3.mp4'), 'utf8'), 'conteudo');
  assert.deepStrictEqual(mostradas, ['gerado.mp4', 'gerado-2.mp4', 'gerado-3.mp4'].map((nome) => path.join(downloads, nome)));
});

const ORIGENS_NA_UNIDADE_DO_WINDOWS = ['C:/Users/usuario/v.mp4', 'C:\\Users\\usuario\\v.mp4', 'D:/v.mp4'];

function fsComUnidadeDoWindows() {
  const unidade = { origensPedidas: [], arquivoDeVerdade: null };
  const naUnidade = (caminho) => ORIGENS_NA_UNIDADE_DO_WINDOWS.includes(caminho);
  const existe = (alvo, traduzir, caminho) => {
    if (!naUnidade(caminho)) return alvo.existsSync(traduzir(caminho));
    unidade.origensPedidas.push(caminho);
    return true;
  };
  const copiar = (alvo, traduzir, origem, destino) => alvo.copyFileSync(naUnidade(origem) ? unidade.arquivoDeVerdade : traduzir(origem), traduzir(destino));
  unidade.fsAjustes = { existsSync: existe, copyFileSync: copiar };
  return unidade;
}

test('kling:save-video tira a barra e o file: da frente da letra de unidade do Windows, inclusive o /C:/ que a interface manda', async () => {
  const unidade = fsComUnidadeDoWindows();
  const { main, raiz } = cenario({ fsAjustes: unidade.fsAjustes, eletron: { shell: { showItemInFolder: () => {} } } });
  unidade.arquivoDeVerdade = path.join(raiz, 'v.mp4');
  fs.writeFileSync(unidade.arquivoDeVerdade, 'video');
  const entradas = ['/C:/Users/usuario/v.mp4', '/C:\\Users\\usuario\\v.mp4', 'file:///C:/Users/usuario/v.mp4', 'file://C:\\Users\\usuario\\v.mp4', 'D:/v.mp4'];
  for (const sourcePath of entradas) {
    const resposta = await main.invocar('kling:save-video', { sourcePath });
    assert.strictEqual(resposta.success, true, sourcePath);
    assert.strictEqual(fs.readFileSync(resposta.path, 'utf8'), 'video', sourcePath);
  }
  assert.deepStrictEqual(unidade.origensPedidas, ['C:/Users/usuario/v.mp4', 'C:\\Users\\usuario\\v.mp4', 'C:/Users/usuario/v.mp4', 'C:\\Users\\usuario\\v.mp4', 'D:/v.mp4']);
});

test('kling:save-video avisa quando a origem nao existe, nao foi dada ou o shell falha', async () => {
  const { main, raiz } = cenario({ eletron: { shell: { showItemInFolder: () => { throw new Error('sem pasta'); } } } });
  const NAO_ACHADO = { success: false, error: 'Arquivo de origem não encontrado.' };
  assert.deepStrictEqual(await main.invocar('kling:save-video', { sourcePath: path.join(raiz, 'nao-existe.mp4') }), NAO_ACHADO);
  assert.deepStrictEqual(await main.invocar('kling:save-video', {}), NAO_ACHADO);
  assert.deepStrictEqual(await main.invocar('kling:save-video'), NAO_ACHADO);
  const origem = path.join(raiz, 'v.mp4');
  fs.writeFileSync(origem, 'x');
  const { resultado, chamadas } = await anotandoConsole(() => main.canais.handle.get('kling:save-video')({ sender: {} }, { sourcePath: origem }));
  assert.deepStrictEqual(resultado, { success: false, error: 'sem pasta' });
  assert.strictEqual(chamadas[0][1], '[Main] Kling save video error:');
});

function prepararPipeline(youtube) {
  fs.mkdirSync(youtube(), { recursive: true });
  fs.writeFileSync(youtube('pipeline.py'), '');
}

function eventoDoPipeline() {
  const enviados = [];
  return { enviados, evento: { sender: { send: (canal, dados) => enviados.push([canal, dados]) } } };
}

test('run-youtube-pipeline avisa quando o instalador nao traz o pipeline.py, sem rodar nada', async () => {
  const { main, diario } = cenario();
  assert.deepStrictEqual(await main.invocar('run-youtube-pipeline', { phase: 'full' }), { success: false, error: 'The original installer does not include youtube_auto/pipeline.py.' });
  assert.deepStrictEqual(await main.invocar('run-youtube-pipeline'), { success: false, error: 'The original installer does not include youtube_auto/pipeline.py.' });
  assert.deepStrictEqual(diario.exec, []);
});

test('run-youtube-pipeline roda o python com o arquivo de argumentos, fase full e envio existing por padrao, e apaga o arquivo no fim', () => comChaveDoGemini('chave-do-ambiente', async () => {
  const { main, diario, youtube, raiz } = cenario();
  prepararPipeline(youtube);
  const { evento } = eventoDoPipeline();
  const argumentos = path.join(raiz, 'tmp', `nova_yt_args_${AGORA}.json`);
  const resposta = comRelogio(() => chamar(main, 'run-youtube-pipeline', evento, { videoPath: '/v.mp4', thumbnailPath: '/c.png', hints: 'dica', metadata: { titulo: 't' } }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepStrictEqual(diario.exec, [{ comando: `"python-teste" "${path.join(PASTA_REAL_DO_YOUTUBE, 'pipeline.py')}" --args-file "${argumentos}"`, opcoes: { cwd: PASTA_REAL_DO_YOUTUBE, windowsHide: true } }]);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(argumentos, 'utf8')), { phase: 'full', uploadMode: 'existing', videoPath: '/v.mp4', thumbnailPath: '/c.png', hints: 'dica', metadata: { titulo: 't' }, geminiApiKey: 'chave-do-ambiente' });
  diario.processos[0].emit('close', 0);
  assert.deepStrictEqual(await resposta, { success: true, metadata: null, videoPath: null });
  assert.strictEqual(fs.existsSync(argumentos), false);
}));

test('run-youtube-pipeline usa a chave do secret_key.json (apiKey, depois geminiKey) antes da do ambiente', () => comChaveDoGemini('ambiente', async () => {
  const lerChave = async (segredo) => {
    const { main, diario, youtube, raiz } = cenario();
    prepararPipeline(youtube);
    if (segredo !== undefined) fs.writeFileSync(path.join(main.pasta('userData'), 'secret_key.json'), segredo);
    const resposta = comRelogio(() => chamar(main, 'run-youtube-pipeline', eventoDoPipeline().evento, { phase: 'upload', uploadMode: 'new' }));
    await new Promise((resolve) => setImmediate(resolve));
    const lido = JSON.parse(fs.readFileSync(path.join(raiz, 'tmp', `nova_yt_args_${AGORA}.json`), 'utf8'));
    diario.processos[0].emit('close', 0);
    await resposta;
    return [lido.geminiApiKey, lido.phase, lido.uploadMode];
  };
  assert.deepStrictEqual(await lerChave('{"apiKey":"a","geminiKey":"g"}'), ['a', 'upload', 'new']);
  assert.deepStrictEqual(await lerChave('{"geminiKey":"g"}'), ['g', 'upload', 'new']);
  assert.deepStrictEqual(await lerChave('{"outro":1}'), ['ambiente', 'upload', 'new']);
  assert.deepStrictEqual(await lerChave('{quebrado'), ['ambiente', 'upload', 'new']);
  assert.deepStrictEqual(await lerChave(undefined), ['ambiente', 'upload', 'new']);
}));

test('run-youtube-pipeline sem chave em lugar nenhum manda a chave vazia', () => comChaveDoGemini(undefined, async () => {
  const { main, diario, youtube, raiz } = cenario();
  prepararPipeline(youtube);
  const resposta = comRelogio(() => chamar(main, 'run-youtube-pipeline', eventoDoPipeline().evento, {}));
  await new Promise((resolve) => setImmediate(resolve));
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(raiz, 'tmp', `nova_yt_args_${AGORA}.json`), 'utf8')).geminiApiKey, '');
  diario.processos[0].emit('close', 0);
  await resposta;
}));

test('run-youtube-pipeline repassa o status em JSON a janela, le os marcadores de metadados e de video, e ignora o resto', async () => {
  const { main, diario, youtube } = cenario();
  prepararPipeline(youtube);
  const { evento, enviados } = eventoDoPipeline();
  const resposta = comRelogio(() => chamar(main, 'run-youtube-pipeline', evento, { phase: 'full' }));
  await new Promise((resolve) => setImmediate(resolve));
  const saida = diario.processos[0].stdout;
  saida.emit('data', Buffer.from('{"status":"ok","message":"baixando"}\n\ntexto solto\n[[METADATA_JSON]] {"titulo":"T"}\n'));
  saida.emit('data', Buffer.from('{"status":"ok"}\n5\nnull\n[[VIDEO_PATH]]  /saida/video.mp4 \n{"status":"fim","message":"pronto"}'));
  diario.processos[0].emit('close', 0);
  assert.deepStrictEqual(await resposta, { success: true, metadata: { titulo: 'T' }, videoPath: '/saida/video.mp4' });
  assert.deepStrictEqual(enviados, [
    ['youtube-pipeline-status', { status: 'ok', message: 'baixando' }],
    ['youtube-pipeline-status', { status: 'fim', message: 'pronto' }],
  ]);
});

test('run-youtube-pipeline registra o JSON de metadados invalido e segue, e registra o que sai no stdout e no stderr', async () => {
  const { main, diario, youtube } = cenario();
  prepararPipeline(youtube);
  const { evento } = eventoDoPipeline();
  const { resultado, chamadas } = await anotandoConsole(async () => {
    const resposta = comRelogio(() => main.canais.handle.get('run-youtube-pipeline')(evento, {}));
    await new Promise((resolve) => setImmediate(resolve));
    diario.processos[0].stdout.emit('data', Buffer.from('[[METADATA_JSON]]{quebrado\n'));
    diario.processos[0].stderr.emit('data', Buffer.from('aviso do python'));
    diario.processos[0].emit('close', 0);
    return resposta;
  });
  assert.deepStrictEqual(resultado, { success: true, metadata: null, videoPath: null });
  assert.deepStrictEqual(chamadas.map((c) => [c[0], c[1]]), [
    ['saida', '[YouTube Auto]: [[METADATA_JSON]]{quebrado\n'],
    ['erro', 'Failed to parse metadata JSON'],
    ['erro', '[YouTube Auto Error]: aviso do python'],
  ]);
});

test('run-youtube-pipeline devolve o codigo de saida quando o python falha, e apaga o arquivo de argumentos mesmo assim', async () => {
  const { main, diario, youtube, raiz } = cenario();
  prepararPipeline(youtube);
  const resposta = comRelogio(() => chamar(main, 'run-youtube-pipeline', eventoDoPipeline().evento, {}));
  await new Promise((resolve) => setImmediate(resolve));
  const argumentos = path.join(raiz, 'tmp', `nova_yt_args_${AGORA}.json`);
  assert.ok(fs.existsSync(argumentos));
  fs.unlinkSync(argumentos);
  diario.processos[0].emit('close', 3);
  assert.deepStrictEqual(await resposta, { success: false, error: 'Process exited with code 3' });
});

test('run-youtube-pipeline avisa a janela e devolve o erro quando o processo nao sobe, e deixa o arquivo de argumentos', async () => {
  const { main, diario, youtube, raiz } = cenario();
  prepararPipeline(youtube);
  const { evento, enviados } = eventoDoPipeline();
  const resposta = comRelogio(() => chamar(main, 'run-youtube-pipeline', evento, {}));
  await new Promise((resolve) => setImmediate(resolve));
  diario.processos[0].emit('error', new Error('python nao achado'));
  assert.deepStrictEqual(await resposta, { success: false, error: 'python nao achado' });
  assert.deepStrictEqual(enviados, [['youtube-pipeline-status', { status: 'error', message: 'Spawn Error: python nao achado' }]]);
  assert.ok(fs.existsSync(path.join(raiz, 'tmp', `nova_yt_args_${AGORA}.json`)));
});

test('run-youtube-pipeline devolve a mensagem quando nao consegue preparar o arquivo de argumentos ou subir o processo', async () => {
  const semArquivo = cenario();
  prepararPipeline(semArquivo.youtube);
  fs.rmSync(path.join(semArquivo.raiz, 'tmp'), { recursive: true });
  const { resultado, chamadas } = await anotandoConsole(() => semArquivo.main.canais.handle.get('run-youtube-pipeline')(eventoDoPipeline().evento, {}));
  assert.strictEqual(resultado.success, false);
  assert.match(resultado.error, /ENOENT/);
  assert.strictEqual(chamadas[0][1], 'Failed to run YouTube pipeline:');
  const semProcesso = cenario({ modulos: { child_process: { exec: () => { throw new Error('exec negado'); } } } });
  prepararPipeline(semProcesso.youtube);
  assert.deepStrictEqual(await comRelogio(() => chamar(semProcesso.main, 'run-youtube-pipeline', eventoDoPipeline().evento, {})), { success: false, error: 'exec negado' });
});

test('os registros com efeito na hora andam na ordem de hoje: CAM LIVE, servico do Kling, primeira leitura da CPU, navegador, CDP e farm', () => {
  const linhaDoTempo = [];
  const marca = (nome) => linhaDoTempo.push(nome);
  class KlingMarcado { constructor() { marca('kling'); } }
  class FarmMarcado { loadProfiles() {} registerIPC() { marca('farm'); } }
  const modulos = {
    './services/cam-live-service': { register: () => { marca('cam-live'); } },
    './services/kling-video-service': KlingMarcado,
    './services/browser-manager': { registerBrowserHandlers: () => marca('navegador') },
    './services/cdp-shim': { startCdpShim: () => { marca('cdp'); return Promise.resolve(); } },
    './services/browserFarmService': FarmMarcado,
    os: { ...os, cpus: () => { marca('cpu'); return os.cpus(); } },
  };
  carregarMain({ modulos });
  assert.deepStrictEqual(linhaDoTempo.filter((nome, i) => nome !== 'cpu' || linhaDoTempo.indexOf('cpu') === i), ['cam-live', 'kling', 'cpu', 'navegador', 'cdp', 'farm']);
});

test('save-youtube-settings devolve o erro de sistema quando nao consegue ler o .env que ja existe', async () => {
  const { main, youtube } = cenario();
  fs.mkdirSync(youtube('.env'), { recursive: true });
  const { resultado, chamadas } = await anotandoConsole(() => main.canais.handle.get('save-youtube-settings')({ sender: {} }, { geminiKey: 'k' }));
  assert.strictEqual(resultado.success, false);
  assert.match(resultado.error, /^System error: /);
  assert.strictEqual(chamadas[0][1], 'Failed to save YouTube settings:');
});

test('save-youtube-settings sem objeto de configuracao rejeita em vez de devolver um erro', async () => {
  const { main } = cenario();
  await assert.rejects(() => silenciando(() => main.canais.handle.get('save-youtube-settings')({ sender: {} })), TypeError);
});

test('run-youtube-pipeline com argumentos nulos devolve o erro da desestruturacao antes de olhar o pipeline.py', async () => {
  const { main, diario } = cenario();
  const { resultado, chamadas } = await anotandoConsole(() => main.canais.handle.get('run-youtube-pipeline')({ sender: {} }, null));
  assert.strictEqual(resultado.success, false);
  assert.match(resultado.error, /null/);
  assert.strictEqual(chamadas[0][1], 'Failed to run YouTube pipeline:');
  assert.deepStrictEqual(diario.exec, []);
});
