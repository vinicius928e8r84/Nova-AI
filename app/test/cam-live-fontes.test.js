'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIST = path.join(__dirname, '..', 'dist');
const MODULOS = ['cam-live-dados.js', 'cam-live-modelo.js', 'cam-live-fontes.js'];

const comoDados = (valor) => JSON.parse(JSON.stringify(valor));
const arquivo = (name, type = '') => ({ name, type });
const pausa = () => new Promise((resolver) => setImmediate(resolver));

function criarFluxo() {
  const trilha = { parada: false, stop() { this.parada = true; } };
  return { trilha, getTracks: () => [trilha] };
}

function criarMixer() {
  const chamadas = [];
  const registrar = (nome) => (...argumentos) => chamadas.push([nome, ...argumentos.map((valor) => (valor && valor.tagName) || valor)]);
  return { chamadas, setParams: registrar('setParams'), attach: registrar('attach'), detach: registrar('detach'), resume: registrar('resume') };
}

function criarPagina({ mixer, pedidos }) {
  const criados = [];
  const sandbox = {
    console,
    URL: { createObjectURL: () => 'blob:teste', revokeObjectURL: () => {} },
    Image: class { },
    document: { createElement: (tag) => { const no = { tagName: tag.toUpperCase(), pause() {}, removeAttribute() {}, load() {}, play: () => Promise.resolve(), click() {} }; criados.push(no); return no; } },
    navigator: { mediaDevices: { getUserMedia: (restricoes) => pedidos.responder(restricoes) } },
    CamLiveAudio: mixer,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const modulo of MODULOS) vm.runInContext(fs.readFileSync(path.join(DIST, modulo), 'utf8'), sandbox, { filename: modulo });
  return { janela: sandbox.window, criados };
}

function montarContexto({ semMixer = false, telas } = {}) {
  const pedidos = { feitos: [], fluxos: [], responder(restricoes) { const fluxo = criarFluxo(); this.feitos.push(comoDados(restricoes)); this.fluxos.push(fluxo); return Promise.resolve(fluxo); } };
  const mixer = semMixer ? undefined : criarMixer();
  const { janela, criados } = criarPagina({ mixer, pedidos });
  const eventos = [];
  const anotar = (nome) => (...argumentos) => eventos.push([nome, ...argumentos]);
  const contexto = {
    hasIpc: true,
    bridge: { invoke: async (canal) => { eventos.push(['invoke', canal]); return telas; } },
    ipcLog: anotar('log'),
    R: { open: true, streaming: false, srcErr: {}, missing: {}, sel: null, editing: null, needGesture: false },
    rt: new Map(),
    P: janela.CamLiveModelo.defaultDoc(),
    save: anotar('save'),
    paint: anotar('paint'),
    paintDocks: anotar('paintDocks'),
    ensureLoop: anotar('ensureLoop'),
    toast: anotar('toast'),
    fitItem: (item, modo) => eventos.push(['fitItem', item.name, modo]),
  };
  contexto.scene = () => contexto.P.scenes[0];
  contexto.findItem = (id) => contexto.scene().items.find((item) => item.id === id);
  Object.assign(contexto, janela.CamLiveFontes(contexto));
  return { contexto, eventos, mixer, pedidos, criados, janela };
}

const nomes = (contexto) => comoDados(contexto.scene().items.map((item) => item.name));
const tipos = (itens) => comoDados(itens.map((item) => [item.name, item.kind]));

test('o tipo do arquivo vem do tipo informado, depois da extensão, depois da dica; sem nada, o arquivo é ignorado', () => {
  const { contexto, eventos } = montarContexto();
  const entrada = [
    arquivo('a.mp3', 'image/png'), arquivo('b.png', 'VIDEO/MP4'), arquivo('c.PNG'), arquivo('d.jpeg'), arquivo('e.mkv'), arquivo('f.opus'), arquivo('g.txt', 'text/plain'), arquivo('semextensao'),
  ];
  const adicionados = contexto.addFiles(entrada);
  assert.deepStrictEqual(tipos(adicionados), [['a', 'image'], ['b', 'video'], ['c', 'image'], ['d', 'image'], ['e', 'video'], ['f', 'audio']]);
  assert.deepStrictEqual(eventos.filter(([nome]) => nome === 'toast'), [['toast', '2 arquivo(s) ignorado(s): use foto, vídeo ou áudio.']]);
  assert.deepStrictEqual(tipos(contexto.addFiles([arquivo('h.txt', 'text/plain'), arquivo('i.png', 'image/png')], 'audio')), [['h', 'audio'], ['i', 'image']]);
});

test('o item que entra pelo arquivo ocupa o formato todo, menos o áudio, que não tem quadro, e fica selecionado', () => {
  const { contexto, eventos } = montarContexto();
  const [foto, tom] = contexto.addFiles([arquivo('foto.png'), arquivo('tom.wav')]);
  assert.deepStrictEqual(comoDados(foto.frame), { x: 0, y: 0, w: 720, h: 1280 });
  assert.strictEqual(foto.path, 'foto.png');
  assert.strictEqual(tom.frame, null);
  assert.strictEqual(contexto.R.sel, tom.id);
  assert.deepStrictEqual(eventos.map(([nome]) => nome), ['save', 'paint', 'ensureLoop', 'save', 'paint', 'ensureLoop']);
});

test('o nome repetido ganha um número, e o arquivo só com extensão guarda o nome inteiro', () => {
  const { contexto } = montarContexto();
  contexto.addFiles([arquivo('foto.png'), arquivo('foto.jpg'), arquivo('.png'), arquivo('foto.bmp')]);
  assert.deepStrictEqual(nomes(contexto), ['Padrão de teste', 'foto', 'foto 2', '.png', 'foto 3']);
});

test('as fontes de cor e câmera entram ajustadas, sem arquivo, e o mixer de áudio é retomado só com arquivos', () => {
  const { contexto, eventos, mixer } = montarContexto();
  contexto.addSource('color');
  contexto.addSource('color');
  assert.deepStrictEqual(nomes(contexto), ['Padrão de teste', 'Cor', 'Cor 2']);
  assert.deepStrictEqual(eventos.filter(([nome]) => nome === 'fitItem').map(([, , modo]) => modo), ['stretch', 'stretch']);
  assert.deepStrictEqual(mixer.chamadas, []);
  contexto.addFiles([arquivo('a.mp3')]);
  assert.deepStrictEqual(mixer.chamadas.map(([nome]) => nome), ['attach', 'setParams', 'resume']);
});

test('subir e descer trocam o item com o vizinho, e nas pontas, ou sem item, nada muda', () => {
  const { contexto } = montarContexto();
  contexto.addSource('color');
  contexto.addSource('test');
  const [padrao, cor, teste] = contexto.scene().items;
  contexto.moveItem(teste.id, true);
  assert.deepStrictEqual(nomes(contexto), [padrao.name, cor.name, teste.name]);
  contexto.moveItem(padrao.id, false);
  contexto.moveItem(null, true);
  assert.deepStrictEqual(nomes(contexto), [padrao.name, cor.name, teste.name]);
  contexto.moveItem(cor.id, true);
  assert.deepStrictEqual(nomes(contexto), [padrao.name, teste.name, cor.name]);
  contexto.moveItem(cor.id, false);
  assert.deepStrictEqual(nomes(contexto), [padrao.name, cor.name, teste.name]);
});

test('remover o item solta a fonte, apaga o erro e a ausência e limpa a seleção e a edição dele', () => {
  const { contexto } = montarContexto();
  const [foto, cor] = contexto.addFiles([arquivo('foto.png'), arquivo('cor.png')]);
  Object.assign(contexto.R, { sel: foto.id, editing: foto.id });
  contexto.R.srcErr[foto.id] = 'erro';
  contexto.R.missing[foto.id] = true;
  contexto.removeItem(foto.id);
  assert.deepStrictEqual([nomes(contexto), contexto.rt.has(foto.id), contexto.R.sel, contexto.R.editing, comoDados(contexto.R.srcErr), comoDados(contexto.R.missing)], [['Padrão de teste', 'cor'], false, null, null, {}, {}]);
  contexto.R.sel = cor.id;
  contexto.removeItem(foto.id);
  assert.strictEqual(contexto.R.sel, cor.id);
});

test('olho e cadeado trocam o estado, e o olho avisa o mixer só nos itens com áudio', () => {
  const { contexto, mixer } = montarContexto();
  const [foto, tom] = contexto.addFiles([arquivo('foto.png'), arquivo('tom.wav')]);
  mixer.chamadas.length = 0;
  contexto.toggleVisible(foto);
  contexto.toggleVisible(tom);
  contexto.toggleLock(tom);
  assert.deepStrictEqual([foto.visible, tom.visible, tom.locked], [false, false, true]);
  assert.deepStrictEqual(comoDados(mixer.chamadas), [['setParams', tom.id, { volume: 1, muted: false, visible: false, monitor: false }]]);
});

test('sem o módulo de áudio nada quebra ao adicionar, ocultar e remover', () => {
  const { contexto } = montarContexto({ semMixer: true });
  const [tom] = contexto.addFiles([arquivo('tom.wav')]);
  contexto.toggleVisible(tom);
  contexto.removeItem(tom.id);
  assert.deepStrictEqual(nomes(contexto), ['Padrão de teste']);
});

test('a câmera pede o aparelho escolhido e a taxa do formato, e ao ocultar a trilha para', async () => {
  const { contexto, pedidos } = montarContexto();
  contexto.R.open = false;
  contexto.addSource('camera');
  const camera = contexto.scene().items[1];
  camera.deviceId = 'aparelho-1';
  contexto.R.open = true;
  contexto.reconcile();
  await pausa();
  assert.deepStrictEqual(pedidos.feitos, [{ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, deviceId: { exact: 'aparelho-1' } }, audio: false }]);
  assert.strictEqual(contexto.rt.get(camera.id).stream, pedidos.fluxos[0]);
  contexto.toggleVisible(camera);
  assert.deepStrictEqual([pedidos.fluxos[0].trilha.parada, contexto.rt.has(camera.id)], [true, false]);
});

test('a tela escolhe a primeira fonte de tela, ou a primeira fonte, e sem nenhuma fica o erro com o aviso', async () => {
  const casos = [
    [[{ id: 'window:1' }, { id: 'screen:2:0' }, { id: 'screen:3:0' }], 'screen:2:0'],
    [[{ id: 'window:1' }], 'window:1'],
  ];
  for (const [telas, esperada] of casos) {
    const { contexto, pedidos } = montarContexto({ telas });
    contexto.addSource('screen');
    await pausa();
    assert.deepStrictEqual(pedidos.feitos[0].video, { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: esperada, maxFrameRate: 30 } });
  }
  const { contexto, eventos, pedidos } = montarContexto({ telas: [] });
  contexto.addSource('screen');
  await pausa();
  const tela = contexto.scene().items[1];
  assert.deepStrictEqual(pedidos.feitos, []);
  assert.deepStrictEqual(comoDados(contexto.R.srcErr), { [tela.id]: 'nenhuma tela encontrada' });
  assert.deepStrictEqual(eventos.filter(([nome]) => nome === 'toast'), [['toast', 'Não foi possível abrir "Captura de Tela": nenhuma tela encontrada']]);
  assert.deepStrictEqual(eventos.filter(([nome]) => nome === 'log'), [['log', "fonte 'Captura de Tela': nenhuma tela encontrada"]]);
  contexto.reconcile();
  await pausa();
  assert.strictEqual(eventos.filter(([nome, canal]) => nome === 'invoke' && canal === 'screen-recorder:get-sources').length, 1);
});

test('a captura que chega depois de o item sair para a trilha e não deixa a fonte guardada', async () => {
  const { contexto, pedidos } = montarContexto();
  let liberar = null;
  pedidos.responder = function responder() { const fluxo = criarFluxo(); this.fluxos.push(fluxo); return new Promise((resolver) => { liberar = () => resolver(fluxo); }); };
  contexto.addSource('camera');
  const camera = contexto.scene().items[1];
  contexto.removeItem(camera.id);
  liberar();
  await pausa();
  assert.deepStrictEqual([pedidos.fluxos[0].trilha.parada, contexto.rt.size], [true, 0]);
});

test('o item de captura que não precisa mais, ou que saiu da cena, é solto; a janela fechada não pede captura', async () => {
  const { contexto, pedidos } = montarContexto();
  contexto.R.open = false;
  contexto.addSource('camera');
  await pausa();
  assert.deepStrictEqual(pedidos.feitos, []);
  contexto.R.open = true;
  contexto.reconcile();
  await pausa();
  assert.strictEqual(pedidos.feitos.length, 1);
  contexto.scene().items.pop();
  contexto.reconcile();
  assert.deepStrictEqual([pedidos.fluxos[0].trilha.parada, contexto.rt.size], [true, 0]);
});

test('tocar tudo zera o pedido de gesto e pausar tudo para só as mídias', () => {
  const { contexto, criados } = montarContexto();
  contexto.addFiles([arquivo('tom.wav')]);
  const [elemento] = criados;
  let pausas = 0;
  elemento.pause = () => { pausas += 1; };
  contexto.rt.set('sem-midia', { img: {} });
  contexto.R.needGesture = true;
  contexto.playAll();
  assert.strictEqual(contexto.R.needGesture, false);
  contexto.pauseAll();
  assert.strictEqual(pausas, 1);
});

test('escolher arquivos cria a entrada do tipo certo e só chama de volta quando há arquivo', () => {
  const { contexto, criados } = montarContexto();
  const recebidos = [];
  contexto.pickFiles('video', true, (lista) => recebidos.push(lista));
  const entrada = criados[0];
  assert.deepStrictEqual([entrada.type, entrada.accept, entrada.multiple], ['file', 'video/*', true]);
  entrada.files = [];
  entrada.onchange();
  entrada.files = ['a', 'b'];
  entrada.onchange();
  assert.deepStrictEqual(comoDados(recebidos), [['a', 'b']]);
});
