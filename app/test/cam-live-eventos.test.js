'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIST = path.join(__dirname, '..', 'dist');
const FUNCOES_DO_CONTEXTO = [
  'closeWindow', 'renderPanel', 'syncPhoneControlPosition', 'setFormat', 'paintDocks', 'paintModal', 'paint', 'applyAudio', 'toggleVisible', 'toggleLock', 'removeItem', 'moveItem',
  'startEdit', 'commitEdit', 'cancelEdit', 'openProps', 'modalOk', 'fitItem', 'captureRel', 'toast', 'addMenu', 'startStreaming', 'stopStreaming', 'pickFiles', 'mountFile', 'addFiles', 'playAll',
];
const TEMPO_DO_DESTAQUE_MS = 160;

const comoDados = (valor) => JSON.parse(JSON.stringify(valor));
const item = (id, kind, extras = {}) => ({ id, kind, visible: true, locked: false, muted: false, monitor: false, volume: 1, ...extras });

function carregarModulos(eventos) {
  const sandbox = {
    console, Math, Map, clearTimeout: (numero) => eventos.push(['clearTimeout', numero]),
    setTimeout: (funcao, atraso) => { eventos.push(['setTimeout', atraso]); sandbox.agendado = funcao; return 9; },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(DIST, 'cam-live-dados.js'), 'utf8'), sandbox, { filename: 'cam-live-dados.js' });
  sandbox.window.CamLiveModelo = { idbPut: (id, arquivo) => eventos.push(['idbPut', id, arquivo.name]) };
  vm.runInContext(fs.readFileSync(path.join(DIST, 'cam-live-eventos.js'), 'utf8'), sandbox, { filename: 'cam-live-eventos.js' });
  return sandbox;
}

function criarPainel(eventos) {
  const classes = new Set();
  return { classes, classList: { add: (nome) => { classes.add(nome); eventos.push(['classe+', nome]); }, remove: (nome) => { classes.delete(nome); eventos.push(['classe-', nome]); } } };
}

function montar({ itens = [], R = {}, campos = {}, audio = { resume: () => {} } } = {}) {
  const eventos = [];
  const janela = carregarModulos(eventos);
  const painel = criarPainel(eventos);
  const contexto = {
    R: { sel: null, modal: null, streaming: false, min: false, needGesture: false, editing: null, painting: false, missing: {}, ...R },
    findItem: (id) => itens.find((outro) => outro.id === id), save: () => eventos.push(['save']),
    q: (seletor) => campos[seletor] || null, audio: () => audio, panel: painel,
    ctx: (x, y, entradas) => eventos.push(['ctx', x, y, entradas]),
  };
  for (const nome of FUNCOES_DO_CONTEXTO) contexto[nome] = (...argumentos) => eventos.push([nome, ...argumentos.map((valor) => (valor && valor.id ? valor.id : valor))]);
  const raiz = { ouvintes: [], addEventListener(tipo, ouvinte) { this.ouvintes.push([tipo, ouvinte]); } };
  janela.CamLiveEventos(contexto).ligarEventos(raiz);
  const ouvinte = (tipo) => raiz.ouvintes.find(([nome]) => nome === tipo)[1];
  return { contexto, eventos, painel, janela, raiz, itens, ouvinte, R: contexto.R };
}

const elemento = (m, dataset = {}, extras = {}) => ({ dataset: { m, ...dataset }, classList: { contains: (nome) => nome === 'dis' && Boolean(extras.dis) }, getBoundingClientRect: () => ({ left: 30, bottom: 70 }), closest: () => null, ...extras });
const clique = (alvo, ancestrais = {}) => ({ target: { closest: (seletor) => ancestrais[seletor] || (seletor === '[data-m]' ? alvo : null) } });
const eventosSemSalvar = (pagina) => comoDados(pagina.eventos.filter(([nome]) => nome !== 'save'));

const CLIQUES_SOBRE_O_FORMATO = [
  [['fmt', { v: 'pc' }], [['setFormat', { fmt: 'pc' }]]],
  [['q', { v: '1080' }], [['setFormat', { q: 1080 }]]],
  [['orient', { v: 'port' }], [['setFormat', { orient: 'port' }]]],
];

for (const [[acao, dataset], esperado] of CLIQUES_SOBRE_O_FORMATO) {
  test(`o clique em ${acao} troca o formato com o valor do botão`, () => {
    const pagina = montar();
    pagina.ouvinte('click')(clique(elemento(acao, dataset)));
    assert.deepStrictEqual(comoDados(pagina.eventos), esperado);
  });
}

const CLIQUES_NAS_LINHAS = [
  ['eye', { id: 'a' }, {}, [['toggleVisible', 'a']]],
  ['eye', { id: 'sumiu' }, {}, []],
  ['lock', { id: 'a' }, {}, [['toggleLock', 'a']]],
  ['mute', { id: 'a' }, {}, [['applyAudio', 'a'], ['paintDocks']]],
  ['monitor', { id: 'a' }, {}, [['applyAudio', 'a'], ['paintDocks']]],
  ['mute', { id: 'sumiu' }, {}, []],
  ['src-del', {}, { sel: 'a' }, [['removeItem', 'a']]],
  ['src-del', {}, {}, []],
  ['src-up', {}, { sel: 'a' }, [['moveItem', 'a', true]]],
  ['src-up', {}, {}, [['moveItem', null, true]]],
  ['src-down', {}, { sel: 'a' }, [['moveItem', 'a', false]]],
  ['src-rename', {}, { sel: 'a' }, [['startEdit', 'a']]],
  ['src-rename', {}, {}, []],
  ['src-props', {}, { sel: 'a' }, [['openProps', 'a']]],
  ['src-props', {}, {}, [['openProps', null]]],
  ['stream', {}, {}, [['startStreaming']]],
  ['stream', {}, { streaming: true }, [['stopStreaming']]],
  ['modal-ok', {}, {}, [['modalOk']]],
];

for (const [acao, dataset, R, esperado] of CLIQUES_NAS_LINHAS) {
  test(`o clique em ${acao} ${JSON.stringify(dataset)} ${JSON.stringify(R)}`, () => {
    const pagina = montar({ itens: [item('a', 'audio')], R });
    pagina.ouvinte('click')(clique(elemento(acao, dataset)));
    assert.deepStrictEqual(eventosSemSalvar(pagina), esperado);
  });
}

test('mudo e monitor viram o campo do item, mexem no áudio e salvam', () => {
  const pagina = montar({ itens: [item('a', 'audio')] });
  pagina.ouvinte('click')(clique(elemento('mute', { id: 'a' })));
  pagina.ouvinte('click')(clique(elemento('monitor', { id: 'a' })));
  pagina.ouvinte('click')(clique(elemento('mute', { id: 'a' })));
  assert.deepStrictEqual([pagina.itens[0].muted, pagina.itens[0].monitor], [false, true]);
  assert.strictEqual(pagina.eventos.filter(([nome]) => nome === 'save').length, 3);
});

test('escolher a linha pelo nome ou pelo corpo marca o item uma vez só', () => {
  const pagina = montar({ itens: [item('a', 'color'), item('b', 'color')] });
  const linha = { dataset: { id: 'b' } };
  const daLinha = (acao) => elemento(acao, {}, { closest: (seletor) => (seletor === '[data-m="item"]' ? linha : null) });
  pagina.ouvinte('click')(clique(daLinha('name')));
  pagina.ouvinte('click')(clique(daLinha('item')));
  assert.strictEqual(pagina.R.sel, 'b');
  assert.deepStrictEqual(comoDados(pagina.eventos), [['paintDocks']]);
});

test('o botão de mais abre o menu logo abaixo dele', () => {
  const pagina = montar();
  pagina.ouvinte('click')(clique(elemento('add')));
  assert.deepStrictEqual(comoDados(pagina.eventos), [['addMenu', 30, 72]]);
});

test('as configurações e o fechar do modal mexem em R.modal e repintam', () => {
  const pagina = montar();
  pagina.ouvinte('click')(clique(elemento('settings')));
  assert.deepStrictEqual(comoDados(pagina.R.modal), { type: 'settings' });
  pagina.ouvinte('click')(clique(elemento('modal-close')));
  assert.strictEqual(pagina.R.modal, null);
  assert.deepStrictEqual(comoDados(pagina.eventos), [['paintModal'], ['paintModal']]);
});

const GIROS_DO_CAMPO = [['0', 90], ['45', -180], ['90', -180], ['-180', -90], ['abc', 90], ['', 90]];

for (const [digitado, esperado] of GIROS_DO_CAMPO) {
  test(`girar 90 no modal com ${JSON.stringify(digitado)} no campo vira ${esperado}, e zerar vira 0`, () => {
    const campo = { value: digitado };
    const pagina = montar({ campos: { '#f-rot': campo } });
    pagina.ouvinte('click')(clique(elemento('modal-rot90')));
    assert.strictEqual(campo.value, esperado);
    pagina.ouvinte('click')(clique(elemento('modal-rot0')));
    assert.strictEqual(campo.value, 0);
  });
}

test('girar no modal sem o campo não faz nada', () => {
  const pagina = montar();
  pagina.ouvinte('click')(clique(elemento('modal-rot90')));
  assert.deepStrictEqual(pagina.eventos, []);
});

for (const modo of ['fit', 'cover', 'stretch']) {
  test(`o botão ${modo} do modal enquadra o item, copia o modal, salva e repinta`, () => {
    const pagina = montar({ itens: [item('a', 'image')], R: { modal: { type: 'props', id: 'a' } } });
    const modalAntes = pagina.R.modal;
    pagina.ouvinte('click')(clique(elemento(`modal-${modo}`)));
    assert.deepStrictEqual(comoDados(pagina.eventos), [['fitItem', 'a', modo], ['save'], ['paintModal']]);
    assert.notStrictEqual(pagina.R.modal, modalAntes);
    assert.deepStrictEqual(comoDados(pagina.R.modal), { type: 'props', id: 'a' });
  });
}

test('o botão de enquadrar do modal de um item que sumiu não faz nada', () => {
  const pagina = montar({ R: { modal: { type: 'props', id: 'sumiu' } } });
  pagina.ouvinte('click')(clique(elemento('modal-fit')));
  assert.deepStrictEqual(pagina.eventos, []);
});

test('escolher outro arquivo pede a escolha do tipo do item e, com o arquivo, troca o caminho e monta', () => {
  const pagina = montar({ itens: [item('a', 'image', { path: 'velho.png' })], R: { modal: { type: 'props', id: 'a' }, missing: { a: true, b: true } } });
  pagina.ouvinte('click')(clique(elemento('modal-reopen')));
  const [, tipo, varios, aoEscolher] = pagina.eventos[0];
  assert.deepStrictEqual([pagina.eventos[0][0], tipo, varios], ['pickFiles', 'image', false]);
  const modalAntes = pagina.R.modal;
  aoEscolher([{ name: 'novo.png' }]);
  assert.strictEqual(pagina.itens[0].path, 'novo.png');
  assert.deepStrictEqual(comoDados(pagina.R.missing), { b: true });
  assert.notStrictEqual(pagina.R.modal, modalAntes);
  assert.deepStrictEqual(comoDados(pagina.eventos.slice(1)), [['idbPut', 'a', 'novo.png'], ['mountFile', 'a', { name: 'novo.png' }, true], ['save'], ['paint']]);
});

test('escolher outro arquivo de um item que sumiu não pede nada', () => {
  const pagina = montar({ R: { modal: { type: 'props', id: 'sumiu' } } });
  pagina.ouvinte('click')(clique(elemento('modal-reopen')));
  assert.deepStrictEqual(pagina.eventos, []);
});

test('fechar chama a janela e minimizar alterna: ao restaurar posiciona ao lado do Phone Control e repinta', () => {
  const pagina = montar();
  const daJanela = (act) => clique(elemento('x'), { '[data-act]': { dataset: { act } } });
  pagina.ouvinte('click')(daJanela('close'));
  pagina.ouvinte('click')(daJanela('min'));
  assert.strictEqual(pagina.R.min, true);
  pagina.ouvinte('click')(daJanela('min'));
  assert.strictEqual(pagina.R.min, false);
  pagina.ouvinte('click')(daJanela('outra'));
  assert.deepStrictEqual(comoDados(pagina.eventos), [['closeWindow'], ['renderPanel'], ['syncPhoneControlPosition'], ['renderPanel']]);
});

test('o clique que não conta: campo de nome, botão desabilitado, ação desconhecida e data-act que sobra', () => {
  const pagina = montar({ R: { sel: 'a' } });
  pagina.ouvinte('click')(clique(elemento('src-del'), { '[data-edit]': {} }));
  pagina.ouvinte('click')(clique(elemento('src-del', {}, { dis: true })));
  pagina.ouvinte('click')(clique(elemento('desconhecida')));
  pagina.ouvinte('click')(clique(elemento('src-del'), { '[data-act]': { dataset: { act: 'desconhecida' } } }));
  pagina.ouvinte('click')({ target: { closest: () => null } });
  assert.deepStrictEqual(pagina.eventos, []);
});

test('o clique pede ao áudio para retomar, mesmo se falhar, e toca de novo só quando o navegador exigiu um gesto', () => {
  const chamadas = [];
  const comFalha = { resume: () => { chamadas.push('resume'); throw new Error('falhou'); } };
  const pagina = montar({ audio: comFalha, R: { needGesture: true } });
  pagina.ouvinte('click')({ target: { closest: () => null } });
  pagina.R.needGesture = false;
  pagina.ouvinte('click')({ target: { closest: () => null } });
  assert.deepStrictEqual(chamadas, ['resume', 'resume']);
  assert.deepStrictEqual(pagina.eventos, [['playAll']]);
  const semAudio = montar({ audio: null, R: { needGesture: true } });
  semAudio.ouvinte('click')({ target: { closest: () => null } });
  assert.deepStrictEqual(semAudio.eventos, [['playAll']]);
});

const ROTULOS_DO_ITEM_COM_QUADRO = ['Renomear', 'Propriedades…', '-', 'Ajustar', 'Preencher tela', 'Esticar', 'Girar 90°', 'Zerar rotação', '-', 'Bloquear posição', 'Ocultar na saída', '-', 'Remover'];
const ROTULOS_DO_ITEM_SEM_QUADRO = ['Renomear', 'Propriedades…', '-', 'Bloquear posição', 'Ocultar na saída', '-', 'Remover'];
const rotulos = (entradas) => comoDados(entradas.map((entrada) => (entrada === '-' ? entrada : entrada.label)));

function abrirOMenu(pagina, id) {
  let cancelado = false;
  pagina.ouvinte('contextmenu')({ clientX: 11, clientY: 22, preventDefault: () => { cancelado = true; }, composedPath: () => [{}, { dataset: { m: 'name' } }, { dataset: { m: 'item', id } }] });
  const menu = pagina.eventos.find(([nome]) => nome === 'ctx');
  return { cancelado, menu };
}

test('o botão direito numa linha abre o menu do item na posição do mouse e marca a linha', () => {
  const pagina = montar({ itens: [item('a', 'image')] });
  const { cancelado, menu } = abrirOMenu(pagina, 'a');
  assert.strictEqual(cancelado, true);
  assert.deepStrictEqual([menu[1], menu[2]], [11, 22]);
  assert.deepStrictEqual(rotulos(menu[3]), ROTULOS_DO_ITEM_COM_QUADRO);
  assert.strictEqual(pagina.R.sel, 'a');
  assert.deepStrictEqual(pagina.eventos.slice(0, 1), [['paintDocks']]);
});

test('o menu de um item sem quadro não tem enquadramento nem rotação', () => {
  const pagina = montar({ itens: [item('a', 'audio')] });
  assert.deepStrictEqual(rotulos(abrirOMenu(pagina, 'a').menu[3]), ROTULOS_DO_ITEM_SEM_QUADRO);
});

test('o menu de um item bloqueado e oculto mostra o contrário nos rótulos e nos ícones', () => {
  const pagina = montar({ itens: [item('a', 'image', { locked: true, visible: false })] });
  const entradas = abrirOMenu(pagina, 'a').menu[3];
  const bloqueio = entradas.find((entrada) => entrada.label === 'Desbloquear posição');
  const visibilidade = entradas.find((entrada) => entrada.label === 'Mostrar na saída');
  assert.deepStrictEqual([bloqueio.icon, visibilidade.icon], ['unlock', 'eye']);
  assert.deepStrictEqual(comoDados(entradas.filter((entrada) => entrada.danger).map((entrada) => entrada.label)), ['Remover']);
});

test('o botão direito fora das linhas, ou numa linha que sumiu, não abre o menu', () => {
  const pagina = montar();
  let cancelado = false;
  pagina.ouvinte('contextmenu')({ preventDefault: () => { cancelado = true; }, composedPath: () => [{}, { dataset: { m: 'name' } }] });
  assert.strictEqual(cancelado, false);
  assert.strictEqual(abrirOMenu(pagina, 'sumiu').menu, undefined);
  assert.deepStrictEqual(pagina.eventos, []);
});

const ENTRADAS_DO_MENU = [
  ['Renomear', {}, [['startEdit', 'a']]],
  ['Propriedades…', {}, [['openProps', 'a']]],
  ['Ajustar', {}, [['fitItem', 'a', 'fit'], ['save']]],
  ['Preencher tela', {}, [['fitItem', 'a', 'cover'], ['save']]],
  ['Esticar', {}, [['fitItem', 'a', 'stretch'], ['save']]],
  ['Bloquear posição', {}, [['toggleLock', 'a']]],
  ['Ocultar na saída', {}, [['toggleVisible', 'a']]],
  ['Remover', {}, [['removeItem', 'a']]],
  ['Zerar rotação', { rot: 40, fitMode: 'fit' }, [['captureRel', 'a'], ['save']]],
  ['Girar 90°', { rot: 40, fitMode: 'fit' }, [['captureRel', 'a'], ['save']]],
  ['Girar 90°', { locked: true }, [['toast', 'Item bloqueado: desbloqueie para girar.']]],
];

for (const [rotulo, extras, esperado] of ENTRADAS_DO_MENU) {
  test(`escolher ${rotulo} no menu do item ${JSON.stringify(extras)}`, () => {
    const pagina = montar({ itens: [item('a', 'image', extras)] });
    const entradas = abrirOMenu(pagina, 'a').menu[3];
    pagina.eventos.length = 0;
    entradas.find((entrada) => entrada.label === rotulo).fn();
    assert.deepStrictEqual(comoDados(pagina.eventos), esperado);
  });
}

test('girar 90 pelo menu anda de quadrante em quadrante a partir do ângulo do item, e zerar volta a zero', () => {
  const pagina = montar({ itens: [item('a', 'image', { rot: 40 })] });
  const entradas = abrirOMenu(pagina, 'a').menu[3];
  const girar = entradas.find((entrada) => entrada.label === 'Girar 90°').fn;
  const angulos = [];
  for (let volta = 0; volta < 5; volta++) { girar(); angulos.push(pagina.itens[0].rot); }
  assert.deepStrictEqual(angulos, [90, -180, -90, 0, 90]);
  assert.strictEqual(pagina.itens[0].fitMode, 'free');
  entradas.find((entrada) => entrada.label === 'Zerar rotação').fn();
  assert.strictEqual(pagina.itens[0].rot, 0);
});

test('o duplo clique no nome abre a edição e no ícone ou no campo de nome não faz nada', () => {
  const pagina = montar();
  const duplo = (ancestrais) => ({ target: { closest: (seletor) => ancestrais[seletor] || null } });
  pagina.ouvinte('dblclick')(duplo({ '.oic, [data-edit]': {}, '[data-m="item"]': { dataset: { id: 'a' } } }));
  pagina.ouvinte('dblclick')(duplo({}));
  pagina.ouvinte('dblclick')(duplo({ '[data-m="item"]': { dataset: { id: 'b' } } }));
  assert.deepStrictEqual(comoDados(pagina.eventos), [['startEdit', 'b']]);
});

function teclar(pagina, tecla, alvo, estado = {}) {
  const chamadas = [];
  pagina.ouvinte('keydown')({ key: tecla, target: alvo, stopPropagation: () => chamadas.push('stop'), preventDefault: () => chamadas.push('prevent'), ...estado });
  return chamadas;
}

const campoDeNome = { hasAttribute: (nome) => nome === 'data-edit' };
const campoDeTexto = { tagName: 'INPUT', type: 'text', hasAttribute: () => false };
const caixaDeMarcar = { tagName: 'INPUT', type: 'checkbox', hasAttribute: () => false };
const lista = { tagName: 'SELECT', hasAttribute: () => false };

const TECLAS_NO_CAMPO_DE_NOME = [['Enter', ['stop', 'prevent'], [['commitEdit']]], ['Escape', ['stop', 'prevent'], [['cancelEdit']]], ['a', ['stop'], []]];

for (const [tecla, esperadoNoEvento, esperado] of TECLAS_NO_CAMPO_DE_NOME) {
  test(`a tecla ${tecla} no campo de nome não segue para o app`, () => {
    const pagina = montar({ R: { modal: { type: 'settings' } } });
    assert.deepStrictEqual(teclar(pagina, tecla, campoDeNome), esperadoNoEvento);
    assert.deepStrictEqual(comoDados(pagina.eventos), esperado);
  });
}

const TECLAS_NO_MODAL = [
  ['Enter', campoDeTexto, [['modalOk']]], ['Enter', caixaDeMarcar, []], ['Enter', lista, []], ['Escape', campoDeTexto, [['paintModal']]], ['a', campoDeTexto, []],
];

for (const [tecla, alvo, esperado] of TECLAS_NO_MODAL) {
  test(`com o modal aberto, ${tecla} em ${alvo.tagName}/${alvo.type} fica no modal`, () => {
    const pagina = montar({ R: { modal: { type: 'settings' } } });
    assert.deepStrictEqual(teclar(pagina, tecla, alvo), ['stop']);
    assert.deepStrictEqual(comoDados(pagina.eventos), esperado);
    assert.strictEqual(pagina.R.modal === null, tecla === 'Escape');
  });
}

test('sem modal e fora do campo de nome a tecla segue para o app', () => {
  const pagina = montar();
  assert.deepStrictEqual(teclar(pagina, 'Escape', campoDeTexto), []);
  assert.deepStrictEqual(teclar(pagina, 'Enter', undefined), []);
  assert.deepStrictEqual(pagina.eventos, []);
});

test('perder o foco do campo de nome grava, mas não enquanto a doca está sendo repintada nem sem edição', () => {
  const casos = [[{ editing: 'a' }, campoDeNome, [['commitEdit']]], [{ editing: 'a', painting: true }, campoDeNome, []], [{}, campoDeNome, []], [{ editing: 'a' }, campoDeTexto, []]];
  for (const [R, alvo, esperado] of casos) {
    const pagina = montar({ R });
    pagina.ouvinte('focusout')({ target: alvo });
    assert.deepStrictEqual(comoDados(pagina.eventos), esperado);
  }
});

function campoFalso(extras = {}) {
  return { style: {}, value: '', textContent: '', ...extras };
}

test('mudar o destino mostra os campos do RTMP ou a nota do USB', () => {
  const campos = { '#f-rtmp': campoFalso(), '#f-usb-note': campoFalso() };
  const pagina = montar({ campos });
  pagina.ouvinte('change')({ target: { id: 'f-target', value: 'iphone', dataset: {} } });
  assert.deepStrictEqual([campos['#f-rtmp'].style.display, campos['#f-usb-note'].style.display], ['none', '']);
  pagina.ouvinte('change')({ target: { id: 'f-target', value: 'rtmp', dataset: {} } });
  assert.deepStrictEqual([campos['#f-rtmp'].style.display, campos['#f-usb-note'].style.display], ['', 'none']);
});

test('escolher a predefinição preenche o endereço e a chave e mostra os campos certos', () => {
  const campos = { '#f-url': campoFalso(), '#f-key': campoFalso(), '#f-rtmp-settings': campoFalso(), '#f-usb-info': campoFalso() };
  const pagina = montar({ campos });
  const predefinicoes = pagina.janela.CamLiveDados.PRESETS;
  const comEndereco = predefinicoes.find((predefinicao) => predefinicao.url);
  pagina.ouvinte('change')({ target: { id: 'f-preset', value: comEndereco.id, dataset: {} } });
  assert.deepStrictEqual([campos['#f-url'].value, campos['#f-key'].value], [comEndereco.url, comEndereco.key]);
  assert.deepStrictEqual([campos['#f-rtmp-settings'].style.display, campos['#f-usb-info'].style.display], ['', 'none']);
  campos['#f-url'].value = 'fica';
  pagina.ouvinte('change')({ target: { id: 'f-preset', value: 'iphone', dataset: {} } });
  assert.strictEqual(campos['#f-url'].value, 'fica');
  assert.deepStrictEqual([campos['#f-rtmp-settings'].style.display, campos['#f-usb-info'].style.display], ['none', '']);
});

test('mudar a proporção troca o formato, e soltar um controle de volume só salva', () => {
  const pagina = montar();
  pagina.ouvinte('change')({ target: { id: 'f-ratio', value: '4:5', dataset: {} } });
  pagina.ouvinte('change')({ target: { id: 'outro', value: '', dataset: { vol: 'a' } } });
  pagina.ouvinte('change')({ target: { id: 'outro', value: '', dataset: {} } });
  assert.deepStrictEqual(comoDados(pagina.eventos), [['setFormat', { ratio: '4:5' }], ['save']]);
});

test('mexer no controle de volume limita o valor, atualiza o rótulo, aplica no áudio e salva', () => {
  const rotulo = campoFalso();
  const pagina = montar({ itens: [item('a', 'audio')], campos: { '[data-volv="a"]': rotulo } });
  const volume = (valor, id = 'a') => pagina.ouvinte('input')({ target: { dataset: { vol: id }, value: valor } });
  volume('35');
  assert.deepStrictEqual([pagina.itens[0].volume, rotulo.textContent], [0.35, '35%']);
  volume('500');
  assert.deepStrictEqual([pagina.itens[0].volume, rotulo.textContent], [1, '100%']);
  volume('-20');
  assert.strictEqual(pagina.itens[0].volume, 0);
  volume('50', 'sumiu');
  pagina.ouvinte('input')({ target: { dataset: {} } });
  assert.deepStrictEqual(comoDados(pagina.eventos), Array(3).fill([['applyAudio', 'a'], ['save']]).flat());
});

function arrastarArquivos(pagina, tipo, { tipos = ['Files'], arquivos = [] } = {}) {
  const chamadas = [];
  const evento = { dataTransfer: { types: tipos, files: arquivos, dropEffect: '' }, preventDefault: () => chamadas.push('prevent') };
  pagina.ouvinte(tipo)(evento);
  return { chamadas, evento };
}

test('passar arquivos por cima destaca a janela por 160 ms e passar texto ou estar minimizada não', () => {
  const pagina = montar();
  const { chamadas, evento } = arrastarArquivos(pagina, 'dragover');
  assert.deepStrictEqual([chamadas, evento.dataTransfer.dropEffect, [...pagina.painel.classes]], [['prevent'], 'copy', ['dropping']]);
  assert.deepStrictEqual(pagina.eventos.filter(([nome]) => nome === 'setTimeout'), [['setTimeout', TEMPO_DO_DESTAQUE_MS]]);
  pagina.janela.agendado();
  assert.deepStrictEqual([...pagina.painel.classes], []);
  assert.deepStrictEqual(arrastarArquivos(pagina, 'dragover', { tipos: ['text/plain'] }).chamadas, []);
  pagina.R.min = true;
  assert.deepStrictEqual(arrastarArquivos(pagina, 'dragover').chamadas, []);
});

test('soltar arquivos tira o destaque e adiciona; soltar sem arquivo, texto ou minimizado não adiciona', () => {
  const pagina = montar();
  const arquivos = [{ name: 'a.png' }, { name: 'b.wav' }];
  arrastarArquivos(pagina, 'dragover');
  const { chamadas } = arrastarArquivos(pagina, 'drop', { arquivos });
  assert.deepStrictEqual([chamadas, [...pagina.painel.classes]], [['prevent'], []]);
  assert.deepStrictEqual(comoDados(pagina.eventos.filter(([nome]) => nome === 'addFiles')), [['addFiles', arquivos]]);
  const antes = pagina.eventos.length;
  arrastarArquivos(pagina, 'drop');
  arrastarArquivos(pagina, 'drop', { tipos: ['text/plain'], arquivos });
  pagina.R.min = true;
  arrastarArquivos(pagina, 'drop', { arquivos });
  assert.strictEqual(pagina.eventos.filter(([nome]) => nome === 'addFiles').length, 1);
  assert.strictEqual(pagina.eventos.slice(antes).filter(([nome]) => nome === 'clearTimeout').length, 1);
});

test('ligar os eventos registra os nove ouvintes na ordem de sempre', () => {
  const pagina = montar();
  assert.deepStrictEqual(pagina.raiz.ouvintes.map(([tipo]) => tipo), ['click', 'dblclick', 'keydown', 'contextmenu', 'change', 'input', 'focusout', 'dragover', 'drop']);
});
