'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIST = path.join(__dirname, '..', 'dist');
const MODULOS = ['cam-live-geometria.js', 'cam-live-arraste.js'];
const LARGURA_DO_CANVAS = 720;
const LARGURA_NA_TELA = 360;
const ESCALA = LARGURA_DO_CANVAS / LARGURA_NA_TELA;
const PRECISAO = 1e-9;

const quadro = (x, y, w, h) => ({ x, y, w, h });
const item = (id, frame, extras = {}) => ({ id, frame, visible: true, locked: false, ...extras });

function carregarModulos() {
  const sandbox = { console, Math, Path2D: class {} };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const modulo of MODULOS) vm.runInContext(fs.readFileSync(path.join(DIST, modulo), 'utf8'), sandbox, { filename: modulo });
  return sandbox.window;
}

function criarCanvas() {
  const ouvintes = {};
  return {
    width: LARGURA_DO_CANVAS, style: { cursor: '' }, capturas: [],
    getBoundingClientRect: () => ({ left: 10, top: 20, width: LARGURA_NA_TELA }),
    addEventListener: (tipo, ouvinte) => { ouvintes[tipo] = ouvinte; },
    setPointerCapture(id) { this.capturas.push(id); },
    disparar: (tipo, evento = {}) => ouvintes[tipo](evento),
  };
}

function montar(itens, sel = null) {
  const eventos = [];
  const janela = carregarModulos();
  const R = { sel };
  const contexto = {
    R, save: () => eventos.push(['save']), paintDocks: () => eventos.push(['paintDocks', R.sel]),
    captureRel: (alvo) => eventos.push(['captureRel', alvo.id]),
    scene: () => ({ items: itens }), findItem: (id) => itens.find((outro) => outro.id === id),
  };
  Object.assign(contexto, janela.CamLiveArraste(contexto));
  const canvas = criarCanvas();
  contexto.bindCanvas(canvas);
  return { canvas, itens, R, eventos };
}

const aTela = (x, y) => ({ clientX: 10 + x / ESCALA, clientY: 20 + y / ESCALA });
const apertar = (pagina, x, y, extras = {}) => pagina.canvas.disparar('pointerdown', { ...aTela(x, y), pointerId: 7, ...extras });
const mexer = (pagina, x, y, extras = {}) => pagina.canvas.disparar('pointermove', { ...aTela(x, y), ...extras });
const soltar = (pagina) => pagina.canvas.disparar('pointerup');
const proximo = (valor, esperado) => assert.ok(Math.abs(valor - esperado) < PRECISAO, `${valor} deveria ser ${esperado}`);
const quadroProximo = (obtido, esperado) => Object.keys(esperado).forEach((chave) => proximo(obtido[chave], esperado[chave]));

test('apertar escolhe o item de cima que está visível e tem quadro, repinta as docas e desmarca no vazio', () => {
  const pagina = montar([
    item('baixo', quadro(100, 100, 300, 300)), item('cima', quadro(250, 250, 300, 300)),
    item('oculto', quadro(600, 600, 50, 50), { visible: false }), item('som', null),
  ]);
  const casos = [[120, 120, 'baixo'], [300, 300, 'cima'], [620, 620, null], [900, 900, null]];
  for (const [x, y, esperado] of casos) {
    apertar(pagina, x, y);
    assert.strictEqual(pagina.R.sel, esperado);
    soltar(pagina);
  }
  assert.deepStrictEqual(pagina.eventos.filter(([nome]) => nome === 'paintDocks').map(([, sel]) => sel), ['baixo', 'cima', null, null]);
});

test('apertar captura o ponteiro, e o de girar vira mão fechada', () => {
  const pagina = montar([item('a', quadro(100, 100, 200, 200))], 'a');
  apertar(pagina, 200, 200);
  assert.deepStrictEqual(pagina.canvas.capturas, [7]);
  assert.strictEqual(pagina.canvas.style.cursor, '');
  soltar(pagina);
  apertar(pagina, 200, 100 - 30 * ESCALA);
  assert.deepStrictEqual(pagina.canvas.capturas, [7, 7]);
  assert.strictEqual(pagina.canvas.style.cursor, 'grabbing');
  soltar(pagina);
  assert.strictEqual(pagina.canvas.style.cursor, '');
});

test('o item bloqueado é escolhido mas não anda, e o que ganha alças vale mais que o item de cima', () => {
  const pagina = montar([item('baixo', quadro(100, 100, 300, 300)), item('cima', quadro(250, 250, 300, 300)), item('preso', quadro(600, 600, 50, 50), { locked: true })], 'baixo');
  apertar(pagina, 625, 625);
  mexer(pagina, 700, 700);
  soltar(pagina);
  assert.strictEqual(pagina.R.sel, 'preso');
  assert.deepStrictEqual(pagina.itens[2].frame, quadro(600, 600, 50, 50));
  pagina.R.sel = 'baixo';
  apertar(pagina, 400, 400);
  assert.strictEqual(pagina.R.sel, 'baixo');
  mexer(pagina, 430, 410);
  soltar(pagina);
  assert.deepStrictEqual(pagina.itens[1].frame, quadro(250, 250, 300, 300));
  assert.ok(pagina.itens[0].frame.w > 300);
});

test('mover anda o quadro pela distância na tela vezes a escala, e soltar deixa o modo livre, guarda a posição relativa e salva', () => {
  const pagina = montar([item('a', quadro(100, 100, 200, 200), { fitMode: 'fit' })]);
  apertar(pagina, 200, 200);
  mexer(pagina, 230, 180);
  quadroProximo(pagina.itens[0].frame, quadro(130, 80, 200, 200));
  assert.strictEqual(pagina.itens[0].fitMode, 'fit');
  assert.deepStrictEqual(pagina.eventos.filter(([nome]) => nome === 'save'), []);
  soltar(pagina);
  assert.strictEqual(pagina.itens[0].fitMode, 'free');
  assert.deepStrictEqual(pagina.eventos.slice(-2), [['captureRel', 'a'], ['save']]);
});

test('apertar e soltar sem mexer só salva: o modo e a posição relativa ficam como estavam', () => {
  const pagina = montar([item('a', quadro(100, 100, 200, 200), { fitMode: 'fit' })]);
  apertar(pagina, 200, 200);
  mexer(pagina, 200, 200);
  soltar(pagina);
  assert.strictEqual(pagina.itens[0].fitMode, 'fit');
  assert.deepStrictEqual(pagina.eventos.filter(([nome]) => nome !== 'paintDocks'), [['save']]);
  soltar(pagina);
  assert.strictEqual(pagina.eventos.filter(([nome]) => nome === 'save').length, 1);
});

test('o item que fica bloqueado ou some no meio do arrasto não anda e não quebra', () => {
  const pagina = montar([item('a', quadro(100, 100, 200, 200))]);
  apertar(pagina, 200, 200);
  pagina.itens[0].locked = true;
  mexer(pagina, 260, 260);
  soltar(pagina);
  assert.deepStrictEqual(pagina.itens[0].frame, quadro(100, 100, 200, 200));
  assert.strictEqual(pagina.itens[0].fitMode, undefined);
  pagina.itens[0].locked = false;
  apertar(pagina, 200, 200);
  pagina.itens.length = 0;
  mexer(pagina, 260, 260);
  soltar(pagina);
  assert.deepStrictEqual(pagina.eventos.filter(([nome]) => nome === 'captureRel'), []);
});

const GIROS = [
  ['em cima fica em zero', 200, 20, false, 0],
  ['à direita fica em 90', 400, 200, false, 90],
  ['embaixo vira 180 e não -180', 200, 400, false, 180],
  ['à esquerda fica em -90', 0, 200, false, -90],
  ['perto de 90 é atraído para 90', 400, 195, false, 90],
  ['longe de 90 não é atraído', 400, 188, false, 86.5664],
  ['com Shift vai de 15 em 15', 400, 188, true, 90],
  ['com Shift perto de 45', 380, 25, true, 45],
];

for (const [nome, x, y, shift, esperado] of GIROS) {
  test(`girar pela alça: ${nome}`, () => {
    const pagina = montar([item('a', quadro(100, 100, 200, 200))], 'a');
    apertar(pagina, 200, 100 - 30 * ESCALA);
    mexer(pagina, x, y, { shiftKey: shift });
    assert.ok(Math.abs(pagina.itens[0].rot - esperado) < 1e-3, `${pagina.itens[0].rot} deveria ser ${esperado}`);
    soltar(pagina);
    assert.strictEqual(pagina.itens[0].fitMode, 'free');
  });
}

const REDIMENSIONAMENTOS = [
  ['o canto de baixo à direita mantém a proporção', [300, 200], [400, 210], false, quadro(100, 100, 300, 150)],
  ['o canto com Shift deixa a proporção livre', [300, 200], [400, 210], true, quadro(100, 100, 300, 110)],
  ['a borda da direita muda só a largura', [300, 150], [350, 150], false, quadro(100, 100, 250, 100)],
  ['a borda de cima muda só a altura e ancora embaixo', [200, 100], [200, 60], false, quadro(100, 60, 200, 140)],
  ['o canto de cima à esquerda ancora no canto oposto', [100, 100], [60, 70], true, quadro(60, 70, 240, 130)],
  ['a borda da esquerda nunca passa do tamanho mínimo', [100, 150], [1000, 150], false, quadro(284, 100, 16, 100)],
  ['o canto arrastado para o outro lado fica no tamanho mínimo e na proporção', [300, 200], [0, 0], false, quadro(100, 100, 32, 16)],
];

for (const [nome, de, para, shift, esperado] of REDIMENSIONAMENTOS) {
  test(`redimensionar: ${nome}`, () => {
    const pagina = montar([item('a', quadro(100, 100, 200, 100))], 'a');
    apertar(pagina, de[0], de[1]);
    mexer(pagina, para[0], para[1], { shiftKey: shift });
    quadroProximo(pagina.itens[0].frame, esperado);
  });
}

test('redimensionar com o item girado em 90 graus mantém o canto oposto no mesmo lugar', () => {
  const pagina = montar([item('a', quadro(100, 100, 200, 100), { rot: 90 })], 'a');
  apertar(pagina, 150, 250);
  mexer(pagina, 110, 310, { shiftKey: true });
  const { x, y, w, h } = pagina.itens[0].frame;
  quadroProximo({ w, h }, { w: 260, h: 140 });
  proximo(x + w / 2 + h / 2, 250);
  proximo(y + h / 2 - w / 2, 50);
  assert.strictEqual(pagina.itens[0].rot, 90);
});

test('um quadro sem largura nem altura pega a primeira alça e fica no tamanho mínimo, sem manter a proporção', () => {
  const pagina = montar([item('a', quadro(300, 300, 0, 0))], 'a');
  apertar(pagina, 300, 300);
  mexer(pagina, 340, 330);
  quadroProximo(pagina.itens[0].frame, quadro(284, 284, 16, 16));
});

const CURSORES = [
  ['sobre a alça de girar', 200, 100 - 30 * ESCALA, 'grab'],
  ['sobre o canto de baixo à direita', 300, 300, 'nwse-resize'],
  ['sobre a borda de cima', 200, 100, 'ns-resize'],
  ['dentro do item', 200, 200, 'move'],
  ['fora do item', 600, 600, ''],
];

for (const [nome, x, y, esperado] of CURSORES) {
  test(`o cursor sem arrastar: ${nome}`, () => {
    const pagina = montar([item('a', quadro(100, 100, 200, 200))], 'a');
    mexer(pagina, x, y);
    assert.strictEqual(pagina.canvas.style.cursor, esperado);
  });
}

test('o cursor fica sem forma sem seleção e com o item selecionado bloqueado, oculto ou sem quadro', () => {
  for (const extras of [{ locked: true }, { visible: false }, { frame: null }]) {
    const pagina = montar([item('a', quadro(100, 100, 200, 200), extras)], 'a');
    pagina.canvas.style.cursor = 'move';
    mexer(pagina, 200, 200);
    assert.strictEqual(pagina.canvas.style.cursor, '');
  }
  const semSelecao = montar([item('a', quadro(100, 100, 200, 200))]);
  semSelecao.canvas.style.cursor = 'move';
  mexer(semSelecao, 200, 200);
  assert.strictEqual(semSelecao.canvas.style.cursor, '');
});
