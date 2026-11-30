'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIST = path.join(__dirname, '..', 'dist');
const MODULOS = ['cam-live-dados.js', 'cam-live-docas.js'];
const TEMPO_DO_AVISO_MS = 4500;
const LARGURA_DA_JANELA = 1000;
const ALTURA_DA_JANELA = 800;
const LARGURA_DO_MENU = 120;

const esc = (texto) => `«${texto}»`;
const ic = (nome, tamanho = 14) => `[${nome}:${tamanho}]`;
const item = (id, kind, extras = {}) => ({ id, kind, name: `Item ${id}`, visible: true, locked: false, muted: false, monitor: false, volume: 1, ...extras });

function criarElemento(extras = {}) {
  return { innerHTML: '', textContent: '', className: '', title: '', value: '', style: {}, ...extras };
}

function criarMenu() {
  const filhos = [];
  return {
    className: '', style: {}, filhos, offsetWidth: LARGURA_DO_MENU, offsetHeight: 90,
    appendChild: (no) => filhos.push(no), remove() { this.removido = true; },
  };
}

function criarPagina(eventos) {
  const agendados = [];
  const elementos = { '[data-st]': {} };
  const criados = [];
  const ouvintes = [];
  const raiz = { filhos: [], appendChild: (no) => raiz.filhos.push(no) };
  const sandbox = {
    console, Math, String, Boolean, Date: { now: () => 1000000 }, innerWidth: LARGURA_DA_JANELA, innerHeight: ALTURA_DA_JANELA,
    setTimeout: (funcao, atraso) => { agendados.push({ funcao, atraso }); return agendados.length; },
    clearTimeout: (numero) => eventos.push(['clearTimeout', numero]),
    addEventListener: (tipo, ouvinte, captura) => { ouvintes.push([tipo, ouvinte, captura]); eventos.push(['addEventListener', tipo, captura]); },
    removeEventListener: (tipo, ouvinte, captura) => eventos.push(['removeEventListener', tipo, captura]),
    document: {
      createElement: (tag) => {
        const no = tag === 'div' ? { ...criarMenu(), tag } : { tag };
        criados.push(no);
        return no;
      },
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const modulo of MODULOS) vm.runInContext(fs.readFileSync(path.join(DIST, modulo), 'utf8'), sandbox, { filename: modulo });
  return { janela: sandbox, agendados, elementos, criados, raiz, ouvintes };
}

function montar({ itens = [], stream = {}, video = {}, R = {}, semAudio = false, semShadow = false } = {}) {
  const eventos = [];
  const { janela, agendados, elementos, criados, raiz, ouvintes } = criarPagina(eventos);
  const contexto = {
    P: { video: { fmt: 'phone', ratio: '16:9', q: 720, orient: 'port', fps: 30, w: 720, h: 1280, ...video }, stream: { target: 'iphone', url: 'rtmp://a', key: 'k', bitrate: 2500, dyn: false, ...stream }, scenes: [{ items: itens }] },
    R: { sel: null, editing: null, streaming: false, starting: false, status: 'Pronto', liveSince: 0, srcErr: {}, missing: {}, lastTick: 0, lastFrames: 0, lagged: 0, stats: { fps: 0, kbps: 0, dropped: 0, cong: 0, lagged: 0, bitrate: 0 }, ...R },
    ic, esc, enc: null,
    shadow: semShadow ? null : { querySelector: (seletor) => (seletor === '.root' ? raiz : null) },
    audio: () => (semAudio ? null : {}),
    q: (seletor) => elementos[seletor] || null,
    save: () => eventos.push(['save']),
    cacheMeters: () => eventos.push(['cacheMeters']),
    paintModal: () => eventos.push(['paintModal']),
    pickFiles: (tipo, varios, retorno) => eventos.push(['pickFiles', tipo, varios, typeof retorno]),
    addFiles: (arquivos, tipo) => eventos.push(['addFiles', arquivos, tipo]),
    addSource: (tipo) => eventos.push(['addSource', tipo]),
  };
  contexto.scene = () => contexto.P.scenes[0];
  contexto.findItem = (id) => contexto.scene().items.find((outro) => outro.id === id);
  Object.assign(contexto, janela.CamLiveDocas(contexto));
  return { contexto, eventos, agendados, elementos, criados, raiz, ouvintes };
}

const pintarAsDocas = (pagina) => {
  pagina.elementos['#docks'] = criarElemento();
  pagina.contexto.paintDocks();
  return pagina.elementos['#docks'].innerHTML;
};

test('a lista de cenas mostra o último item no topo, escapa o nome e diz por que a fonte não serve', () => {
  const pagina = montar({
    itens: [item('a', 'color', { name: '<A>' }), item('b', 'image', { name: 'B' }), item('c', 'camera', { name: 'C' }), item('d', 'video', { name: 'D' })],
    R: { srcErr: { c: 'recusado', d: 'x' }, missing: { b: true, d: true } },
  });
  const html = pintarAsDocas(pagina);
  const ordem = ['data-id="d"', 'data-id="c"', 'data-id="b"', 'data-id="a"'].map((trecho) => html.indexOf(trecho));
  assert.deepStrictEqual([...ordem].sort((x, y) => x - y), ordem);
  assert.match(html, /<span class="nm" data-m="name" title="Duplo clique para renomear">«<A>»<\/span>/);
  assert.match(html, /<small style="opacity:.55;font-size:11px;white-space:nowrap">sem sinal<\/small><\/div>\s*<div class="orow[^>]*data-id="b"/);
  assert.match(html, /arquivo ausente<\/small><\/div>\s*<div class="orow[^>]*data-id="a"/);
  assert.match(html, /Cor<\/small><\/div><\/div><div class="dtools">/);
});

test('a linha marca o item selecionado, o oculto e o bloqueado, e o campo de nome aparece só no item em edição', () => {
  const pagina = montar({ itens: [item('a', 'color'), item('b', 'color', { visible: false, locked: true })], R: { sel: 'b', editing: 'b' } });
  const html = pintarAsDocas(pagina);
  assert.match(html, /<div class="orow osel hid" data-m="item" data-id="b">/);
  assert.match(html, /<div class="orow  " data-m="item" data-id="a">/);
  assert.match(html, /<span class="oic off" data-m="eye" data-id="b" title="Mostrar na saída">\[eyeOff:14\]<\/span>/);
  assert.match(html, /<span class="oic amber" data-m="lock" data-id="b" title="Desbloquear \(permite mover\)">\[lock:13\]<\/span>/);
  assert.match(html, /<input data-edit value="«Item b»" maxlength="80">/);
  assert.doesNotMatch(html, /data-edit value="«Item a»"/);
});

test('só vídeo e áudio entram na lista de áudio, e o oculto leva o aviso no nome', () => {
  const pagina = montar({ itens: [item('a', 'color'), item('v', 'video', { visible: false, muted: true, volume: 0.37 }), item('m', 'audio', { monitor: true })] });
  const html = pintarAsDocas(pagina);
  assert.match(html, /<div class="arow ahid" data-id="v">/);
  assert.match(html, /«Item v» \(oculto\)<\/span>/);
  assert.match(html, /<span class="oic on" data-m="mute" data-id="v" title="Ativar som">\[volumeX:14\]<\/span>/);
  assert.match(html, /<span class="oic mon" data-m="monitor" data-id="m" title="Parar de ouvir \(fone\)">\[headphones:14\]<\/span>/);
  assert.match(html, /<input type="range" min="0" max="100" value="37" data-vol="v" title="Volume"><small data-volv="v">37%<\/small>/);
  assert.doesNotMatch(html, /class="arow[^>]*data-id="a"/);
});

test('sem item e sem áudio as docas explicam o que fazer, e sem o módulo de áudio avisam que sai só vídeo', () => {
  const vazia = pintarAsDocas(montar());
  assert.match(vazia, /<div class="aempty">Nenhum item\. Use \+ para adicionar foto, vídeo, áudio e mais\.<\/div>/);
  assert.match(vazia, /Adicione um vídeo ou áudio em Cenas\. O CAM LIVE nunca usa o microfone nem o áudio do computador\.<\/div>/);
  assert.doesNotMatch(vazia, /awarn/);
  const semModulo = pintarAsDocas(montar({ semAudio: true, itens: [item('v', 'video')] }));
  assert.match(semModulo, /<div class="awarn">Módulo de áudio indisponível nesta instalação: a transmissão sai só com vídeo\.<\/div>/);
  assert.doesNotMatch(semModulo, /class="arow/);
});

test('os botões da doca de cenas só ficam ativos com um item selecionado', () => {
  const sem = pintarAsDocas(montar({ itens: [item('a', 'color')] }));
  const com = pintarAsDocas(montar({ itens: [item('a', 'color')], R: { sel: 'a' } }));
  for (const acao of ['src-del', 'src-up', 'src-down', 'src-rename', 'src-props']) {
    assert.match(sem, new RegExp(`<b data-m="${acao}" class="dis"`));
    assert.match(com, new RegExp(`<b data-m="${acao}" class=""`));
  }
  assert.match(com, /<b data-m="add" title="Adicionar foto, vídeo, áudio, captura\.\.\.">\[plus:14\]<\/b>/);
});

test('o painel de controles muda o botão e o resumo conforme o destino e o estado', () => {
  const textos = (extras) => pintarAsDocas(montar({ itens: [], ...extras })).replace(/\s+/g, ' ');
  assert.match(textos({}), /class="obtn big blue" data-m="stream" >\[radio:14\] Transmitir para o iPhone<\/button>/);
  assert.match(textos({}), /Destino: iPhone por USB<br>Rede configurada automaticamente<br>Áudio das cenas → iPhone<br>720×1280 @ 30 fps<\/div>/);
  assert.match(textos({ video: { fps: 60 } }), /720×1280 @ 30 fps<\/div>/);
  assert.match(textos({ video: { fps: 24 } }), /720×1280 @ 24 fps<\/div>/);
  assert.match(textos({ stream: { target: 'rtmp' } }), /Iniciar Transmissão<\/button>/);
  assert.match(textos({ stream: { target: 'rtmp', url: 'a&b', dyn: true } }), /Servidor: «a&b»<br>720×1280 @ 30 fps, 2500 kbps, bitrate dinâmico<\/div>/);
  assert.match(textos({ stream: { target: 'rtmp' } }), /Servidor: «rtmp:\/\/a»<br>720×1280 @ 30 fps, 2500 kbps<\/div>/);
  assert.match(textos({ stream: { target: 'outro' } }), /Destino: iPhone por USB<br>Conexão automática — sem IP ou servidor<br>720×1280 @ 30 fps<\/div>/);
  assert.match(textos({ R: { streaming: true } }), /class="obtn big red" data-m="stream" >\[stop:14\] Parar Transmissão<\/button>/);
  assert.match(textos({ R: { starting: true, streaming: true } }), /class="obtn big red" data-m="stream" disabled>\[stop:14\] Preparando…<\/button>/);
});

test('repintar as docas com o nome em edição guarda o texto digitado e a seleção, e devolve o foco', () => {
  const pagina = montar({ itens: [item('a', 'color')], R: { editing: 'a' } });
  const campoAntigo = criarElemento({ value: 'meio do texto', selectionStart: 2, selectionEnd: 5 });
  const campoNovo = criarElemento({ focado: false, selecao: null, focus() { this.focado = true; }, setSelectionRange(inicio, fim) { this.selecao = [inicio, fim]; } });
  let leituras = 0;
  pagina.elementos['#docks'] = criarElemento();
  pagina.contexto.q = (seletor) => {
    if (seletor === '#docks') return pagina.elementos['#docks'];
    if (seletor !== '[data-edit]') return null;
    leituras += 1;
    return leituras === 1 ? campoAntigo : campoNovo;
  };
  pagina.contexto.paintDocks();
  assert.strictEqual(campoNovo.value, 'meio do texto');
  assert.strictEqual(campoNovo.focado, true);
  assert.deepStrictEqual(campoNovo.selecao, [2, 5]);
  assert.strictEqual(pagina.contexto.R.painting, false);
  assert.deepStrictEqual(pagina.eventos, [['cacheMeters']]);
});

test('a barra de formato mostra o formato, a proporção e a resolução, e trava no ar', () => {
  const pagina = montar({ video: { fmt: 'pc', ratio: '4:3', q: 1080, orient: 'land', w: 1440, h: 1080 } });
  pagina.elementos['#fbar'] = criarElemento();
  pagina.contexto.paintFormat();
  const barra = pagina.elementos['#fbar'];
  assert.strictEqual(barra.className, 'fbar');
  assert.strictEqual(barra.title, '');
  assert.match(barra.innerHTML, /<b data-m="fmt" data-v="pc" class="on">\[monitor:13\]Computador<\/b><b data-m="fmt" data-v="phone" class="">Celular<\/b>/);
  assert.match(barra.innerHTML, /<select id="f-ratio" title="Proporção" ><option value="16:9" >«16:9»<\/option><option value="16:10" >«16:10»<\/option><option value="4:3" selected>«4:3»<\/option><\/select>/);
  assert.match(barra.innerHTML, /<b data-m="q" data-v="720" class="">HD 720p<\/b><b data-m="q" data-v="1080" class="on">Full HD 1080p<\/b>/);
  assert.match(barra.innerHTML, /<b data-m="orient" data-v="land" class="on">\[rectH:14\]Deitado<\/b><b data-m="orient" data-v="port" class="">\[rectV:14\]Em pé<\/b>/);
  assert.match(barra.innerHTML, /<span class="fres" title="Resolução da transmissão">1440×1080<\/span>$/);
  pagina.contexto.R.streaming = true;
  pagina.contexto.paintFormat();
  assert.strictEqual(barra.className, 'fbar lock');
  assert.strictEqual(barra.title, 'O formato não pode ser mudado durante a transmissão. Pare a transmissão para alterar.');
  assert.match(barra.innerHTML, /<select id="f-ratio" title="Proporção" disabled>/);
});

test('o painel inteiro pinta as docas, o formato, o modal e a barra de estado, nessa ordem', () => {
  const pagina = montar();
  const ordem = [];
  pagina.elementos['#docks'] = criarElemento();
  pagina.elementos['#fbar'] = criarElemento();
  pagina.contexto.paintModal = () => ordem.push('modal');
  pagina.contexto.cacheMeters = () => ordem.push('medidores');
  Object.defineProperty(pagina.elementos['#docks'], 'innerHTML', { set: () => ordem.push('docas'), get: () => '' });
  Object.defineProperty(pagina.elementos['#fbar'], 'innerHTML', { set: () => ordem.push('formato'), get: () => '' });
  pagina.elementos['[data-st="status"]'] = criarElemento();
  Object.defineProperty(pagina.elementos['[data-st="status"]'], 'textContent', { get: () => '', set: () => ordem.push('estado') });
  pagina.contexto.paint();
  assert.deepStrictEqual(ordem, ['docas', 'medidores', 'formato', 'modal', 'estado']);
});

function montarEdicao({ nome = 'Antigo', digitado }) {
  const pagina = montar({ itens: [item('a', 'color', { name: nome })], R: { sel: 'a', editing: 'a' } });
  pagina.elementos['[data-edit]'] = criarElemento({ value: digitado });
  pagina.elementos['#docks'] = criarElemento();
  return pagina;
}

test('confirmar a edição grava o nome sem espaços, guarda o estudo e fecha o campo', () => {
  const pagina = montarEdicao({ digitado: '  Novo nome  ' });
  pagina.contexto.commitEdit();
  assert.strictEqual(pagina.contexto.scene().items[0].name, 'Novo nome');
  assert.strictEqual(pagina.contexto.R.editing, null);
  assert.deepStrictEqual(pagina.eventos, [['save'], ['cacheMeters']]);
});

test('confirmar com o nome em branco, igual ao antigo ou sem campo não grava nada, e confirmar sem edição não faz nada', () => {
  for (const digitado of ['   ', 'Antigo']) {
    const pagina = montarEdicao({ digitado });
    pagina.contexto.commitEdit();
    assert.strictEqual(pagina.contexto.scene().items[0].name, 'Antigo');
    assert.strictEqual(pagina.contexto.R.editing, null);
    assert.deepStrictEqual(pagina.eventos, [['cacheMeters']]);
  }
  const semCampo = montar({ itens: [item('a', 'color', { name: 'Antigo' })], R: { editing: 'a' } });
  semCampo.contexto.commitEdit();
  assert.strictEqual(semCampo.contexto.scene().items[0].name, 'Antigo');
  assert.strictEqual(semCampo.contexto.R.editing, null);
  const parado = montar({ itens: [item('a', 'color')] });
  parado.contexto.commitEdit();
  assert.strictEqual(parado.contexto.R.editing, null);
});

test('começar a editar seleciona o item e abre o campo com o texto marcado; cancelar fecha o campo sem gravar', () => {
  const pagina = montar({ itens: [item('a', 'color')] });
  const campo = criarElemento({ focado: false, marcado: false, focus() { this.focado = true; }, select() { this.marcado = true; } });
  pagina.elementos['#docks'] = criarElemento();
  pagina.contexto.q = (seletor) => (seletor === '#docks' ? pagina.elementos['#docks'] : seletor === '[data-edit]' ? campo : null);
  pagina.contexto.startEdit('a');
  assert.strictEqual(pagina.contexto.R.sel, 'a');
  assert.strictEqual(pagina.contexto.R.editing, 'a');
  assert.deepStrictEqual([campo.focado, campo.marcado], [true, true]);
  pagina.contexto.cancelEdit();
  assert.strictEqual(pagina.contexto.R.editing, null);
});

function pintarEstado(pagina) {
  const nomes = ['status', 'time', 'fps', 'kbps', 'dropped', 'cong', 'lagged', 'bitrate'];
  for (const nome of nomes) pagina.elementos[`[data-st="${nome}"]`] = criarElemento();
  pagina.elementos['#sdot'] = criarElemento();
  pagina.elementos['#badge'] = criarElemento();
  pagina.contexto.updateStatusDom();
  return {
    ...Object.fromEntries(nomes.map((nome) => [nome, pagina.elementos[`[data-st="${nome}"]`].textContent])),
    bolinha: pagina.elementos['#sdot'].style.background, selo: `${pagina.elementos['#badge'].className}|${pagina.elementos['#badge'].textContent}`,
  };
}

test('a barra de estado parada mostra tudo zerado, o bitrate do estudo e o selo desconectado', () => {
  assert.deepStrictEqual(pintarEstado(montar()), {
    status: 'Pronto', time: '', fps: '0 fps', kbps: '0 kb/s', dropped: 'Quadros perdidos: 0', cong: 'Congestão: 0%', lagged: 'Atrasados: 0', bitrate: 'Bitrate: 2500 kbps', bolinha: '#7c8196', selo: 'badge dim|DESCONECTADO',
  });
});

test('ao vivo a barra conta o tempo desde o início, limita a congestão a 100% e mostra o bitrate medido', () => {
  const estado = { streaming: true, status: 'AO VIVO', liveSince: 1000000 - 3725000, stats: { fps: 29.6, kbps: 2400, dropped: 3, cong: 0.254, lagged: 7, bitrate: 2200 } };
  assert.deepStrictEqual(pintarEstado(montar({ R: estado })), {
    status: 'AO VIVO', time: '01:02:05', fps: '30 fps', kbps: '2400 kb/s', dropped: 'Quadros perdidos: 3', cong: 'Congestão: 25%', lagged: 'Atrasados: 7', bitrate: 'Bitrate: 2200 kbps', bolinha: '#ff4d4d', selo: 'badge live|AO VIVO',
  });
  const congestionada = pintarEstado(montar({ R: { ...estado, stats: { ...estado.stats, cong: 4 } } }));
  assert.strictEqual(congestionada.cong, 'Congestão: 100%');
});

test('o selo mostra o status enquanto conecta, e o tempo só conta com o status AO VIVO e uma hora de início', () => {
  const conectando = pintarEstado(montar({ R: { streaming: true, status: 'Conectando…', liveSince: 1 } }));
  assert.deepStrictEqual([conectando.selo, conectando.time], ['badge live|Conectando…', '']);
  const semInicio = pintarEstado(montar({ R: { streaming: true, status: 'AO VIVO', liveSince: 0 } }));
  assert.strictEqual(semInicio.time, '');
  const parado = pintarEstado(montar({ R: { streaming: false, status: 'Erro', liveSince: 5 } }));
  assert.deepStrictEqual([parado.status, parado.selo], ['Erro', 'badge dim|DESCONECTADO']);
});

test('sem a janela montada a barra de estado não faz nada, e só reescreve o texto que mudou', () => {
  const pagina = montar({ semShadow: true });
  assert.doesNotThrow(() => pagina.contexto.updateStatusDom());
  const comJanela = montar();
  let escritas = 0;
  comJanela.elementos['[data-st="status"]'] = criarElemento({ textContent: 'Pronto' });
  Object.defineProperty(comJanela.elementos['[data-st="status"]'], 'textContent', { get: () => 'Pronto', set: () => { escritas += 1; } });
  comJanela.contexto.updateStatusDom();
  assert.strictEqual(escritas, 0);
  comJanela.contexto.R.status = 'Outro';
  comJanela.contexto.updateStatusDom();
  assert.strictEqual(escritas, 1);
});

test('uma vez por segundo as estatísticas contam os quadros do codificador, e parado zeram a taxa e a congestão', () => {
  const pagina = montar({ R: { streaming: true, lastFrames: 10, lagged: 4, stats: { fps: 0, kbps: 900, dropped: 0, cong: 0.5, lagged: 0, bitrate: 0 } } });
  pagina.contexto.enc = { frames: 40 };
  pagina.contexto.updateStatsDom(500);
  assert.deepStrictEqual([pagina.contexto.R.lastTick, pagina.contexto.R.stats.fps], [0, 0]);
  pagina.contexto.updateStatsDom(1000);
  assert.deepStrictEqual([pagina.contexto.R.lastTick, pagina.contexto.R.stats.fps, pagina.contexto.R.lastFrames, pagina.contexto.R.stats.lagged, pagina.contexto.R.stats.kbps], [1000, 30, 40, 4, 900]);
  pagina.contexto.R.streaming = false;
  pagina.contexto.updateStatsDom(2000);
  assert.deepStrictEqual([pagina.contexto.R.stats.fps, pagina.contexto.R.stats.kbps, pagina.contexto.R.stats.cong], [0, 0, 0]);
  pagina.contexto.enc = null;
  pagina.contexto.updateStatsDom(3000);
  assert.strictEqual(pagina.contexto.R.lastFrames, 0);
});

test('o aviso aparece na caixa de avisos, some depois de 4,5 segundos e o novo aviso reinicia a contagem', () => {
  const pagina = montar();
  pagina.contexto.toast('ninguém vê');
  pagina.elementos['#toast'] = criarElemento();
  pagina.contexto.toast('Primeiro');
  assert.deepStrictEqual([pagina.elementos['#toast'].textContent, pagina.elementos['#toast'].style.opacity], ['Primeiro', 1]);
  pagina.contexto.toast('Segundo');
  assert.deepStrictEqual(pagina.eventos.filter(([nome]) => nome === 'clearTimeout').map(([, numero]) => numero), [undefined, 1]);
  assert.deepStrictEqual(pagina.agendados.map((agendado) => agendado.atraso), [TEMPO_DO_AVISO_MS, TEMPO_DO_AVISO_MS]);
  pagina.agendados[1].funcao();
  assert.strictEqual(pagina.elementos['#toast'].style.opacity, 0);
});

test('o menu de contexto põe cada entrada com ícone, separador e cor de perigo, e a escolha fecha o menu e roda a ação', () => {
  const pagina = montar();
  const rodou = [];
  pagina.contexto.ctx(50, 60, [{ icon: 'edit', label: 'Renomear', fn: () => rodou.push('renomear') }, '-', { label: 'Remover', danger: true, fn: () => rodou.push('remover') }]);
  const [menu] = pagina.raiz.filhos;
  assert.strictEqual(menu.className, 'ctxm');
  assert.deepStrictEqual(menu.filhos.map((no) => no.tag), ['div', 'hr', 'div']);
  assert.strictEqual(menu.filhos[0].innerHTML, '[edit:13]<span>Renomear</span>');
  assert.strictEqual(menu.filhos[2].innerHTML, '<span>Remover</span>');
  assert.strictEqual(menu.filhos[2].style.color, '#ff7b7b');
  assert.deepStrictEqual([menu.style.left, menu.style.top], ['50px', '60px']);
  menu.filhos[2].onclick();
  assert.deepStrictEqual(rodou, ['remover']);
  assert.strictEqual(menu.removido, true);
});

test('o menu de contexto fica dentro da janela, e abrir outro fecha o anterior', () => {
  const pagina = montar();
  pagina.contexto.ctx(LARGURA_DA_JANELA, ALTURA_DA_JANELA, []);
  const [primeiro] = pagina.raiz.filhos;
  assert.deepStrictEqual([primeiro.style.left, primeiro.style.top], [`${LARGURA_DA_JANELA - LARGURA_DO_MENU - 4}px`, `${ALTURA_DA_JANELA - 90 - 4}px`]);
  pagina.contexto.ctx(-30, -30, []);
  assert.strictEqual(primeiro.removido, true);
  const segundo = pagina.raiz.filhos[1];
  assert.deepStrictEqual([segundo.style.left, segundo.style.top], ['4px', '4px']);
});

test('um clique fora do menu o fecha; um clique dentro não, e fechar sem menu aberto não faz nada', () => {
  const pagina = montar();
  assert.doesNotThrow(() => pagina.contexto.closeCtx());
  pagina.contexto.ctx(10, 10, []);
  pagina.agendados[0].funcao();
  const [primeiro] = pagina.raiz.filhos;
  const [[tipo, fechar, captura]] = pagina.ouvintes;
  assert.deepStrictEqual([tipo, captura], ['pointerdown', true]);
  fechar({ composedPath: () => [primeiro] });
  assert.strictEqual(primeiro.removido, undefined);
  fechar({ composedPath: () => [] });
  assert.strictEqual(primeiro.removido, true);
});

test('o menu do mais lista as fontes, e cada escolha pede arquivos do tipo certo ou acrescenta a fonte', () => {
  const pagina = montar();
  pagina.contexto.addMenu(5, 6);
  const [menu] = pagina.raiz.filhos;
  const rotulos = menu.filhos.map((no) => (no.tag === 'hr' ? '-' : no.innerHTML.replace(/^\[[a-z]+:13\]<span>|<\/span>$/g, '')));
  assert.deepStrictEqual(rotulos, ['Foto…', 'Vídeo…', 'Áudio…', '-', 'Captura de Tela', 'Câmera (só vídeo)', 'Cor', 'Padrão de teste']);
  menu.filhos[1].onclick();
  menu.filhos[5].onclick();
  menu.filhos[7].onclick();
  assert.deepStrictEqual(pagina.eventos.filter(([nome]) => nome !== 'removeEventListener' && nome !== 'addEventListener'), [['pickFiles', 'video', true, 'function'], ['addSource', 'camera'], ['addSource', 'test']]);
});
