'use strict';

const { avaliar, abrirPagina } = require('./cam-live-janela.palco');
const { auxiliaresDaPagina } = require('./cam-live-janela.pagina.cenas');

const SEM_IPC = "Object.defineProperty(window, 'electronAPI', { configurable: true, get: () => undefined, set: () => {} });";
const CHAVE_DO_ESTUDO = 'nova-camlive-studio';
const URL_LOCAL = 'rtmp://127.0.0.1:11935/live';
const FOTO = ['/fixtures/photo.png', 'photo.png', 'image/png'];

const quadro = (x, y, w, h) => ({ x, y, w, h });
const item = (id, kind, extras = {}) => ({ id, kind, name: `Item ${id}`, frame: quadro(10, 20, 640, 360), ...extras });
const cena = (id, items) => ({ id, name: `Cena ${id}`, items });
const estudo = (video, stream, scenes) => ({ video, stream, scenes });

const ESTUDO_ANTIGO = estudo(
  { w: 1920, h: 1080, fps: 24 },
  { url: URL_LOCAL, key: 'cam', bitrate: 4000 },
  [
    cena('a', [
      item('i1', 'color', { name: '', color: '#112233', frame: quadro(0, 0, 1920, 1080) }),
      item('i2', 'image', { path: 'logo.png', volume: 2, visible: undefined }),
      item('i3', 'mistério', { rot: 'torto', visible: false }),
      item('i4', 'audio', { frame: quadro(1, 2, 3, 4), volume: -3, loop: false, muted: 1, monitor: 1 }),
    ]),
    cena('b', [item('i5', 'video', { locked: 1, volume: 0.37 }), { id: 'i6', kind: 'test' }]),
  ],
);

const ESTUDO_EXTERNO = estudo({ w: 1280, h: 720 }, { url: 'rtmp://example.com/app', key: 'k' }, [cena('a', [item('i1', 'camera')])]);

const ESTUDO_DE_CELULAR = estudo(
  { fmt: 'phone', ratio: '7:7', q: 1080, orient: 'port', fps: 0, w: 720, h: 1280 },
  { target: 'rtmp', url: 'rtmp://example.com/live', key: 'k' },
  [cena('a', [item('i1', 'image', { fitMode: 'fit' }), item('i2', 'color', { fitMode: 'stretch', frame: quadro(0, 0, 720, 1280) })])],
);

const ESTUDO_QUE_REESCALA = estudo(
  { fmt: 'pc', ratio: '4:3', q: 720, orient: 'land', fps: 30, w: 1920, h: 1080 },
  { target: 'iphone', url: URL_LOCAL, key: 'cam' },
  [cena('a', [
    item('i1', 'color', { fitMode: 'stretch', frame: quadro(0, 0, 1920, 1080) }),
    item('i2', 'image', { fitMode: 'cover', frame: quadro(100, 100, 800, 450) }),
    item('i3', 'video', { fitMode: 'fit', frame: quadro(0, 0, 640, 360) }),
    item('i4', 'image', { fitMode: 'free', frame: quadro(300, 200, 960, 540), rel: { w: 0.5, h: 0.5, cx: 0.5, cy: 0.5 } }),
    item('i5', 'camera', { fitMode: 'free', frame: quadro(1900, 1000, 300, 300) }),
    item('i6', 'screen', { frame: quadro(0, 0, 1920, 1080) }),
    item('i7', 'audio', { frame: null }),
    { id: 'i8', kind: 'test', name: 'Sem quadro', frame: null },
  ])],
);

const ESTUDOS_DA_JANELA = [
  { nome: 'o estudo antigo, sem formato nem destino', documento: ESTUDO_ANTIGO },
  { nome: 'o estudo antigo com servidor externo', documento: ESTUDO_EXTERNO },
  { nome: 'o estudo de celular com proporção inválida', documento: ESTUDO_DE_CELULAR },
  { nome: 'o estudo que muda de formato e reescala os itens', documento: ESTUDO_QUE_REESCALA },
  { nome: 'o estudo sem cenas', documento: estudo({ w: 1, h: 1 }, {}, []) },
  { nome: 'o estudo com formato de vídeo vazio', documento: estudo({}, {}, [cena('a', [item('i1', 'camera', { frame: quadro(5, 6, 7, 8) })])]) },
  { nome: 'o estudo sem formato de vídeo', documento: { stream: {}, scenes: [cena('a', [])] } },
  { nome: 'o estudo que quebra ao normalizar', documento: estudo({ w: 1, h: 1 }, {}, [{ id: 'x', items: 5 }]) },
  { nome: 'a resposta do canal falha e o estudo vem do localStorage', documento: ESTUDO_ANTIGO, opcoes: { falha: true } },
  { nome: 'o canal responde vazio', documento: null },
  { nome: 'sem IPC o estudo vem do localStorage', documento: ESTUDO_QUE_REESCALA, opcoes: { semIpc: true } },
  { nome: 'sem IPC e sem estudo guardado', documento: null, opcoes: { semIpc: true } },
];

const PROPORCOES = [
  ['pc', '16:9', 720, 'land'], ['pc', '16:10', 1080, 'land'], ['pc', '4:3', 720, 'port'], ['pc', '9:9', 1080, 'port'],
  ['phone', '16:9', 720, 'port'], ['phone', '19.5:9', 1080, 'land'], ['phone', '4:5', 720, 'port'], ['phone', '1:1', 1080, 'land'], ['phone', '16:10', 720, 'land'],
];

const TROCAS_DE_FORMATO = [
  { fmt: 'pc' }, { ratio: '4:3' }, { q: 1080 }, { orient: 'port' }, { fmt: 'phone' }, { fmt: 'phone', orient: 'land' },
  { ratio: '1:1' }, { fmt: 'pc' }, { fmt: 'pc', ratio: '16:10', q: 720 }, { ratio: '16:10' }, { fps: 60 },
];

const chamar = (ctx, expressao) => avaliar(ctx.cdp, `window.__aux.${expressao}`);

async function abrirSemEstudo(ctx, antes) {
  await ctx.cdp.enviar('Storage.clearDataForOrigin', { origin: ctx.url, storageTypes: 'all' });
  await abrirPagina(ctx.cdp, `${ctx.url}/`, antes);
  await avaliar(ctx.cdp, `(${auxiliaresDaPagina.toString()})()`);
}

async function guardarNoLocalStorage(ctx, documento) {
  if (documento === null) return;
  await avaliar(ctx.cdp, `localStorage.setItem(${JSON.stringify(CHAVE_DO_ESTUDO)}, ${JSON.stringify(JSON.stringify(documento))})`);
}

async function abrirComEstudo(ctx, documento, { falha = false, semIpc = false } = {}) {
  await abrirSemEstudo(ctx, semIpc ? SEM_IPC : undefined);
  if (semIpc || falha) await guardarNoLocalStorage(ctx, documento);
  if (!semIpc) {
    await chamar(ctx, 'registrarLogs()');
    await chamar(ctx, `trocarEstudo(${JSON.stringify(documento)}, ${falha})`);
  }
  await avaliar(ctx.cdp, 'window.camLive.open()');
}

const logsDaPagina = (ctx) => avaliar(ctx.cdp, 'window.__logs || null');

async function registrarEstudo(ctx, deps, { nome, documento, opcoes }) {
  await abrirComEstudo(ctx, documento, opcoes);
  const { P, R } = await deps.estadoEstavel(ctx);
  return { passo: nome, P, R, logs: await logsDaPagina(ctx) };
}

async function carregarCadaEstudo(ctx, deps) {
  const passos = [];
  for (const caso of ESTUDOS_DA_JANELA) passos.push(await registrarEstudo(ctx, deps, caso));
  return passos;
}

const estudoDaProporcao = ([fmt, ratio, q, orient]) => estudo({ fmt, ratio, q, orient, fps: 30, w: 100, h: 100 }, { target: 'iphone' }, [cena('a', [item('i1', 'color', { fitMode: 'stretch' }), item('i2', 'camera', { fitMode: 'free' })])]);

async function carregarCadaProporcao(ctx, deps) {
  const passos = [];
  for (const proporcao of PROPORCOES) {
    await abrirComEstudo(ctx, estudoDaProporcao(proporcao));
    const { P } = await deps.estadoDaJanela(ctx);
    passos.push({ passo: proporcao.join(' '), video: P.video, itens: P.scenes[0].items.map((i) => [i.fitMode, i.frame, i.rel]) });
  }
  return passos;
}

async function trocarOFormato(ctx, deps, patch) {
  const retorno = await avaliar(ctx.cdp, `window.camLive.setFormat(${JSON.stringify(patch)})`);
  const { P } = await deps.estadoDaJanela(ctx);
  return { passo: JSON.stringify(patch), retorno, video: P.video, itens: P.scenes[0].items.map((i) => [i.name, i.fitMode, i.frame, i.rel, i.rot]) };
}

async function preparaItensParaTrocarDeFormato(ctx, deps) {
  await abrirSemEstudo(ctx);
  await avaliar(ctx.cdp, 'window.camLive.open()');
  await chamar(ctx, 'clicar(\'[data-m="add"]\')');
  await chamar(ctx, 'clicar(\'.ctxm div\', \'Cor\')');
  await chamar(ctx, `adicionar(${JSON.stringify([FOTO])})`);
  await deps.esperarEstado(ctx, ({ P }) => P.scenes[0].items.some((i) => i.name === 'photo' && i.fitMode === 'fit'), 'a foto não entrou');
}

async function trocarDeFormatoVariasVezes(ctx, deps) {
  await preparaItensParaTrocarDeFormato(ctx, deps);
  const passos = [];
  for (const patch of TROCAS_DE_FORMATO) passos.push(await trocarOFormato(ctx, deps, patch));
  await avaliar(ctx.cdp, 'window.camLive.state().R.streaming = true');
  passos.push(await trocarOFormato(ctx, deps, { fmt: 'phone' }));
  passos.push(await deps.registrar(ctx, 'o aviso de que a transmissão trava o formato'));
  await avaliar(ctx.cdp, 'window.camLive.state().R.streaming = false');
  return passos;
}

const cenasDeDocumento = (deps) => [
  { nome: 'janela: cada estudo guardado entra pelo canal ou pelo localStorage', roteiro: (ctx) => carregarCadaEstudo(ctx, deps) },
  { nome: 'janela: cada proporção das tabelas de formato', roteiro: (ctx) => carregarCadaProporcao(ctx, deps) },
  { nome: 'janela: as trocas de formato reescalam os itens', roteiro: (ctx) => trocarDeFormatoVariasVezes(ctx, deps) },
];

module.exports = { cenasDeDocumento };
