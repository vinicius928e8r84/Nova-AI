'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIST = path.join(__dirname, '..', 'dist');
const MODULOS = ['cam-live-dados.js', 'cam-live-modelo.js', 'cam-live-documento.js'];

const comoDados = (valor) => JSON.parse(JSON.stringify(valor));
const quadro = (x, y, w, h) => ({ x, y, w, h });
const nomesDosItens = (contexto) => comoDados(contexto.P.scenes[0].items.map((item) => item.name));

function carregarModulos(guardado) {
  const sandbox = { localStorage: { getItem: () => guardado }, console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const modulo of MODULOS) vm.runInContext(fs.readFileSync(path.join(DIST, modulo), 'utf8'), sandbox, { filename: modulo });
  return sandbox.window;
}

function montarContexto({ resposta, guardado = null, falha = false } = {}) {
  const janela = carregarModulos(guardado);
  const logs = [];
  const contexto = {
    hasIpc: resposta !== undefined,
    bridge: { invoke: async () => { if (falha) throw new Error('sem resposta'); return resposta; } },
    ipcLog: (mensagem) => logs.push(mensagem),
    R: { missing: {}, loaded: false },
    rt: new Map(),
    mountFile: () => {},
    P: janela.CamLiveModelo.defaultDoc(),
  };
  contexto.scene = () => contexto.P.scenes[0];
  Object.assign(contexto, janela.CamLiveDocumento(contexto));
  return { contexto, logs };
}

const VIDEO_DE_PC = { fmt: 'pc', ratio: '16:9', q: 720, orient: 'land', fps: 30, w: 1280, h: 720 };
const estudoDePc = (items) => ({ video: { ...VIDEO_DE_PC }, stream: { target: 'iphone' }, scenes: [{ id: 's', items }] });

test('o estudo antigo é normalizado: cenas juntas, tipo desconhecido vira padrão de teste, volume limitado e destino do iPhone', async () => {
  const antigo = {
    video: { w: 1920, h: 1080 },
    stream: { url: 'rtmp://127.0.0.1:11935/live' },
    scenes: [
      { id: 'a', items: [{ id: 'x', kind: 'mistério', volume: 2, frame: quadro(0, 0, 1920, 1080) }] },
      { id: 'b', items: [{ id: 'y', kind: 'audio', name: 'Tom', frame: quadro(1, 2, 3, 4), volume: 0.4 }] },
    ],
  };
  const { contexto } = montarContexto({ resposta: antigo });
  await contexto.load();
  const P = comoDados(contexto.P);
  assert.deepStrictEqual(P.video, { w: 1920, h: 1080, fps: 30, fmt: 'pc', orient: 'land', q: 1080, ratio: '16:9' });
  assert.deepStrictEqual(P.stream, { url: 'rtmp://127.0.0.1:11935/live', target: 'iphone' });
  assert.deepStrictEqual(P.scenes.map((cena) => [cena.id, cena.name, cena.items.length]), [['a', 'Cena 1', 2]]);
  assert.strictEqual(P.active, 'a');
  assert.deepStrictEqual(P.scenes[0].items[0], {
    id: 'x', kind: 'test', name: 'Padrão de teste', frame: quadro(0, 0, 1920, 1080), volume: 1, visible: true, locked: false, rot: 0, muted: false, monitor: false, loop: true,
  });
  assert.deepStrictEqual(P.scenes[0].items[1], {
    id: 'y', kind: 'audio', name: 'Tom', frame: null, volume: 0.4, visible: true, locked: false, rot: 0, muted: false, monitor: false, loop: true,
  });
  assert.strictEqual(contexto.R.loaded, true);
  assert.deepStrictEqual(comoDados(contexto.R.missing), { y: true });
});

test('o destino de um servidor que não é o do iPhone fica RTMP, e o formato e a proporção inválidos voltam ao padrão', async () => {
  const doc = { video: { fmt: 'phone', ratio: '7:7', q: 1080, orient: 'port', fps: 0, w: 1080, h: 1920 }, stream: { url: 'rtmp://example.com/app' }, scenes: [{ id: 'a', items: [] }] };
  const { contexto } = montarContexto({ resposta: doc });
  await contexto.load();
  assert.strictEqual(contexto.P.stream.target, 'rtmp');
  assert.deepStrictEqual(comoDados(contexto.P.video), { fmt: 'phone', ratio: '16:9', q: 1080, orient: 'port', fps: 30, w: 1080, h: 1920 });
});

test('ao normalizar, os itens se ajustam às medidas do estudo que estava aberto, e não às do novo', async () => {
  const doc = { video: { fmt: 'pc', ratio: '4:3', q: 720, orient: 'land', w: 1920, h: 1080 }, stream: { target: 'rtmp' }, scenes: [{ id: 'a', items: [{ id: 'c', kind: 'color', fitMode: 'stretch', frame: quadro(0, 0, 1920, 1080) }] }] };
  const { contexto } = montarContexto({ resposta: doc });
  await contexto.load();
  assert.deepStrictEqual(comoDados(contexto.P.video), { fmt: 'pc', ratio: '4:3', q: 720, orient: 'land', w: 960, h: 720, fps: 30 });
  assert.deepStrictEqual(comoDados(contexto.P.scenes[0].items[0].frame), quadro(0, 0, 720, 1280));
});

test('um estudo que quebra ao normalizar volta ao estudo padrão e registra o motivo', async () => {
  const { contexto, logs } = montarContexto({ resposta: { video: {}, stream: {}, scenes: [{ id: 'x', items: 5 }] } });
  await contexto.load();
  assert.deepStrictEqual(nomesDosItens(contexto), ['Padrão de teste']);
  assert.strictEqual(logs.length, 1);
  assert.match(logs[0], /^studio inválido: /);
});

test('sem resposta do IPC, ou com ela falhando, o estudo vem do localStorage; sem nada, fica o padrão', async () => {
  const guardado = JSON.stringify(estudoDePc([{ id: 'g', kind: 'camera', name: 'Guardada', frame: quadro(0, 0, 640, 360) }]));
  for (const opcoes of [{ guardado }, { resposta: null, guardado }, { resposta: {}, guardado, falha: true }]) {
    const { contexto } = montarContexto(opcoes);
    await contexto.load();
    assert.deepStrictEqual(nomesDosItens(contexto), ['Guardada']);
  }
  const { contexto } = montarContexto({ resposta: null });
  await contexto.load();
  assert.deepStrictEqual(nomesDosItens(contexto), ['Padrão de teste']);
});

test('os arquivos que o estudo cita e o navegador não guarda ficam marcados como ausentes', async () => {
  const { contexto } = montarContexto({ resposta: estudoDePc([{ id: 'f', kind: 'image', frame: quadro(0, 0, 10, 10) }, { id: 'c', kind: 'color', frame: quadro(0, 0, 10, 10) }]) });
  await contexto.load();
  assert.deepStrictEqual(comoDados(contexto.R.missing), { f: true });
});

test('fitItem ajusta, preenche ou estica o item e zera a rotação e a proporção guardada', async () => {
  const { contexto } = montarContexto({ resposta: estudoDePc([{ id: 'i', kind: 'image', frame: quadro(0, 0, 10, 10) }]) });
  await contexto.load();
  contexto.rt.set('i', { img: { naturalWidth: 800, naturalHeight: 600 } });
  const item = contexto.P.scenes[0].items[0];
  Object.assign(item, { rot: 30, rel: { w: 1, h: 1, cx: 0.5, cy: 0.5 } });
  const ajustes = [['fit', quadro(160, 0, 960, 720)], ['cover', quadro(0, -120, 1280, 960)], ['stretch', quadro(0, 0, 1280, 720)]];
  for (const [modo, esperado] of ajustes) {
    contexto.fitItem(item, modo);
    assert.deepStrictEqual([comoDados(item.frame), item.fitMode, item.rot, 'rel' in item], [esperado, modo, 0, false]);
  }
});

test('trocar o formato guarda a proporção de cada item e a reaplica nas medidas novas', async () => {
  const camera = { id: 'k', kind: 'camera', fitMode: 'free', frame: quadro(0, 0, 640, 360) };
  const cor = { id: 'c', kind: 'color', fitMode: 'stretch', frame: quadro(0, 0, 1280, 720) };
  const { contexto } = montarContexto({ resposta: estudoDePc([camera, cor]) });
  await contexto.load();
  contexto.trocarFormato({ fmt: 'phone' });
  const { video, scenes } = comoDados(contexto.P);
  assert.deepStrictEqual(video, { fmt: 'phone', ratio: '16:9', q: 720, orient: 'port', fps: 30, w: 720, h: 1280 });
  assert.deepStrictEqual(scenes[0].items[0].frame, quadro(0, 218.75, 360, 202.5));
  assert.deepStrictEqual(scenes[0].items[0].rel, { w: 0.5, h: 0.5, cx: 0.25, cy: 0.25 });
  assert.deepStrictEqual(scenes[0].items[1].frame, quadro(0, 0, 720, 1280));
});

test('trocar só a proporção para uma que o formato não tem volta à primeira da tabela', async () => {
  const { contexto } = montarContexto({ resposta: estudoDePc([]) });
  await contexto.load();
  contexto.trocarFormato({ ratio: '1:1' });
  assert.strictEqual(contexto.P.video.ratio, '16:9');
  contexto.trocarFormato({ fmt: 'phone', ratio: '1:1', orient: 'land' });
  assert.deepStrictEqual(comoDados(contexto.P.video), { fmt: 'phone', ratio: '1:1', q: 720, orient: 'land', fps: 30, w: 720, h: 720 });
});

test('um estudo sem medidas de vídeo recebe as do formato e não reescala os itens', async () => {
  const { contexto } = montarContexto({ resposta: { video: {}, stream: {}, scenes: [{ id: 'a', items: [{ id: 'k', kind: 'camera', frame: quadro(5, 6, 7, 8) }] }] } });
  await contexto.load();
  assert.deepStrictEqual(comoDados(contexto.P.video), { fmt: 'pc', orient: 'land', q: 720, ratio: '16:9', fps: 30, w: 1280, h: 720 });
  assert.deepStrictEqual(comoDados(contexto.P.scenes[0].items[0].frame), quadro(5, 6, 7, 8));
});

test('itemNoTamanho dá o quadro do item em outra medida igual ao de trocar o formato, sem mexer no estudo', async () => {
  const camera = { id: 'k', kind: 'camera', fitMode: 'free', rot: 30, frame: quadro(0, 0, 640, 360) };
  const cor = { id: 'c', kind: 'color', fitMode: 'stretch', rot: 45, frame: quadro(0, 0, 1280, 720) };
  const { contexto } = montarContexto({ resposta: estudoDePc([camera, cor]) });
  await contexto.load();
  const antes = comoDados(contexto.P);
  const [daCamera, daCor] = contexto.P.scenes[0].items.map((item) => contexto.itemNoTamanho(item, 720, 1280));
  assert.deepStrictEqual(comoDados(daCamera.frame), quadro(0, 218.75, 360, 202.5));
  assert.strictEqual(daCamera.rot, 30);
  assert.deepStrictEqual(comoDados(daCor.frame), quadro(0, 0, 720, 1280));
  assert.strictEqual(daCor.rot, 0);
  assert.deepStrictEqual(comoDados(contexto.P), antes);
});

test('itemNoTamanho devolve o próprio item quando ele não tem quadro', async () => {
  const som = { id: 'a', kind: 'audio', frame: null };
  const { contexto } = montarContexto({ resposta: estudoDePc([som]) });
  await contexto.load();
  const item = contexto.P.scenes[0].items[0];
  assert.strictEqual(contexto.itemNoTamanho(item, 720, 1280), item);
});
