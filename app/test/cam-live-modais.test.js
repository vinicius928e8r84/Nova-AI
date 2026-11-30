'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIST = path.join(__dirname, '..', 'dist');
const MODULOS = ['cam-live-dados.js', 'cam-live-modais.js'];

const esc = (texto) => `«${texto}»`;
const ic = (nome, tamanho = 14) => `[${nome}:${tamanho}]`;
const comoDados = (valor) => JSON.parse(JSON.stringify(valor));
const item = (id, kind, extras = {}) => ({
  id, kind, name: `Item ${id}`, path: null, color: '#336699', deviceId: '', frame: { x: 10, y: 20, w: 300, h: 200 }, visible: true, locked: false, loop: true, rot: 0, ...extras,
});

function criarCampo(valor, extras = {}) {
  return { value: valor, checked: false, ...extras };
}

function criarPagina(eventos) {
  const sandbox = { console, Math, String, parseFloat, isNaN, Array, Promise, navigator: { mediaDevices: { enumerateDevices: async () => [] } } };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const modulo of MODULOS) vm.runInContext(fs.readFileSync(path.join(DIST, modulo), 'utf8'), sandbox, { filename: modulo });
  return sandbox;
}

function montar({ itens = [], stream = {}, video = {}, R = {}, hasIpc = true, telas = [], dispositivos = [], campos = {} } = {}) {
  const eventos = [];
  const janela = criarPagina(eventos);
  const elementos = { '#modal': { innerHTML: '', querySelector: () => null }, ...campos };
  janela.navigator.mediaDevices.enumerateDevices = async () => dispositivos;
  const contexto = {
    P: { video: { w: 720, h: 1280, fps: 30, ...video }, stream: { target: 'iphone', url: 'rtmp://a', key: 'k', dyn: false, bitrate: 2500, keyint: 2, drop: 700, pdrop: 900, retryDelay: 2, maxRetries: 25, ...stream }, scenes: [{ items: itens }] },
    R: { modal: null, streaming: false, srcErr: {}, missing: {}, ...R },
    ic, esc, hasIpc, rt: new Map(),
    bridge: { invoke: async (canal) => { eventos.push(['invoke', canal]); return telas; } },
    q: (seletor) => elementos[seletor] || null,
    save: () => eventos.push(['save']),
    paint: () => eventos.push(['paint']),
    reconcile: () => eventos.push(['reconcile']),
    unmount: (id) => eventos.push(['unmount', id]),
    captureRel: (alvo) => eventos.push(['captureRel', alvo.id]),
  };
  contexto.scene = () => contexto.P.scenes[0];
  contexto.findItem = (id) => contexto.P.scenes[0].items.find((outro) => outro.id === id);
  Object.assign(contexto, janela.CamLiveModais(contexto));
  return { contexto, eventos, elementos };
}

const pintar = (pagina) => {
  pagina.contexto.paintModal();
  return pagina.elementos['#modal'].innerHTML;
};

test('sem modal aberto o modal fica vazio, e sem a caixa do modal pintar não faz nada', () => {
  assert.strictEqual(pintar(montar()), '');
  const semCaixa = montar({ R: { modal: { type: 'error', text: 'x' } } });
  semCaixa.contexto.q = () => null;
  assert.doesNotThrow(() => semCaixa.contexto.paintModal());
});

test('o modal de erro escapa o texto e traz só o botão OK, e um tipo desconhecido pinta a folha vazia', () => {
  const erro = pintar(montar({ R: { modal: { type: 'error', text: '<b>' } } }));
  assert.strictEqual(erro, '<div class="sheet-back"><div class="sheet"><h3>Erro</h3><p style="font-size:13px;line-height:1.5">«<b>»</p><div class="sheet-bt"><button class="obtn blue" data-m="modal-close">OK</button></div></div></div>');
  assert.strictEqual(pintar(montar({ R: { modal: { type: 'outro' } } })), '<div class="sheet-back"><div class="sheet"></div></div>');
  assert.strictEqual(pintar(montar({ R: { modal: { type: 'toString' } } })), '<div class="sheet-back"><div class="sheet"></div></div>');
});

test('a caixa do modal foca e seleciona o campo marcado para foco', () => {
  const pagina = montar({ R: { modal: { type: 'error', text: 'x' } } });
  const campo = { focado: false, selecionado: false, focus() { this.focado = true; }, select() { this.selecionado = true; } };
  pagina.elementos['#modal'].querySelector = (seletor) => (seletor === 'input[autofocus]' ? campo : null);
  pagina.contexto.paintModal();
  assert.deepStrictEqual([campo.focado, campo.selecionado], [true, true]);
});

test('as configurações para o iPhone escondem a parte do RTMP e marcam o destino e o FPS do estudo', () => {
  const html = pintar(montar({ R: { modal: { type: 'settings' } }, video: { fps: 48 } }));
  assert.match(html, /<select id="f-target" ><option value="iphone" selected>iPhone por USB — automático<\/option><option value="rtmp" >Servidor RTMP — avançado<\/option><\/select>/);
  assert.match(html, /<p id="f-usb-note" style="font-size:12px;line-height:1.6;color:#9db6c6;">Conecte seu iPhone/);
  assert.match(html, /<div id="f-rtmp" style="display:none">/);
  assert.match(html, /<option >24<\/option><option >25<\/option><option >30<\/option><option selected>48<\/option><option >50<\/option><option >60<\/option>/);
  assert.match(html, /<span style="font-family:'JetBrains Mono',monospace;color:#ffb020">720×1280<\/span>/);
  assert.doesNotMatch(html, /Mudanças de FPS e bitrate/);
});

test('as configurações do RTMP escolhem a predefinição pelo endereço e pela chave, e o resto é personalizado', () => {
  const predefinicao = (stream) => pintar(montar({ R: { modal: { type: 'settings' } }, stream: { target: 'rtmp', ...stream } })).match(/<option value="([a-z]+)" selected>«[^»]*»<\/option>/)[1];
  assert.strictEqual(predefinicao({ url: 'rtmp://127.0.0.1:1935/obs', key: 'live' }), 'mediamtx');
  assert.strictEqual(predefinicao({ url: 'rtmp://127.0.0.1:11935/live', key: 'cam' }), 'nova');
  assert.strictEqual(predefinicao({ url: 'rtmp://127.0.0.1:1935/obs', key: 'outra' }), 'custom');
  assert.strictEqual(predefinicao({ url: 'rtmp://example.com/app', key: 'k' }), 'custom');
  const html = pintar(montar({ R: { modal: { type: 'settings' } }, stream: { target: 'rtmp', url: 'a"b', key: 'k"1', dyn: true } }));
  assert.match(html, /<div id="f-rtmp" >/);
  assert.match(html, /<input class="input" id="f-url" value="«a"b»"><\/div>/);
  assert.match(html, /<input class="input" id="f-key" type="password" value="«k"1»">/);
  assert.match(html, /<input type="checkbox" id="f-dyn" checked> reduz o bitrate/);
  assert.match(html, /<p id="f-usb-note" style="[^"]*display:none">/);
  assert.match(html, /<p id="f-usb-info" style="font-size:12px;line-height:1.6;display:none">/);
  assert.match(html, /<div id="f-rtmp-settings" style="">/);
});

test('com a transmissão no ar as configurações travam o destino e avisam que FPS e bitrate valem na próxima', () => {
  const html = pintar(montar({ R: { streaming: true, modal: { type: 'settings' } } }));
  assert.match(html, /<select id="f-target" disabled>/);
  assert.match(html, /<\/details><p style="font-size:11px;color:#ffb020;margin-top:8px">Mudanças de FPS e bitrate valem na próxima transmissão\.<\/p>/);
});

test('os números das configurações saem do estudo, e os botões são Cancelar e Aplicar', () => {
  const html = pintar(montar({ R: { modal: { type: 'settings' } }, stream: { bitrate: 3100, keyint: 4, drop: 800, pdrop: 1000, retryDelay: 3, maxRetries: 9 } }));
  for (const [id, valor] of [['f-br', 3100], ['f-ki', 4], ['f-dr', 800], ['f-pd', 1000], ['f-rd', 3], ['f-mr', 9]]) assert.match(html, new RegExp(`id="${id}" type="number"[^>]*value="${valor}"`));
  assert.ok(html.endsWith('<div class="sheet-bt"><button class="obtn" data-m="modal-close">Cancelar</button><button class="obtn blue" data-m="modal-ok">Aplicar</button></div></div></div>'));
});

test('as propriedades mostram o nome, o tipo e, conforme o tipo, a cor, o arquivo, a repetição e a transformação', () => {
  const cor = pintar(montar({ itens: [item('a', 'color', { name: '<A>', rot: 15.4 })], R: { modal: { type: 'props', id: 'a' } } }));
  assert.match(cor, /<h3>Propriedades<\/h3><div class="frow"><label>Nome<\/label><div><input class="input" id="f-name" value="«<A>»"><\/div><\/div>/);
  assert.match(cor, /<label>Tipo<\/label><div><span>Cor<\/span><\/div>/);
  assert.match(cor, /<input type="color" id="f-color" value="#336699" style="width:60px;height:28px;padding:0">/);
  assert.doesNotMatch(cor, /Arquivo|Reprodução|f-dev/);
  assert.match(cor, /<input type="checkbox" id="f-locked" > Bloqueado/);
  assert.match(cor, /Transformação \(área de edição 720×1280\)/);
  assert.match(cor, /id="f-x" type="number" value="10"><input class="input" id="f-y" type="number" value="20">/);
  assert.match(cor, /id="f-pw" type="number" value="300"><input class="input" id="f-ph" type="number" value="200">/);
  assert.match(cor, /id="f-rot" type="number" step="1" value="15">/);
  assert.match(cor, /data-m="modal-fit">\[fit:13\] Ajustar<\/button><button class="obtn" data-m="modal-cover">\[fit:13\] Preencher tela<\/button><button class="obtn" data-m="modal-stretch">\[fit:13\] Esticar/);
});

test('as propriedades de um arquivo mostram o caminho, o aviso de ausente e a repetição marcada', () => {
  const html = pintar(montar({ itens: [item('v', 'video', { path: 'clipe.mp4', loop: false })], R: { missing: { v: true }, modal: { type: 'props', id: 'v' } } }));
  assert.match(html, /<span style="flex:1;word-break:break-all">«clipe\.mp4» <b style="color:#ffb020">\(ausente\)<\/b><\/span><button class="obtn" data-m="modal-reopen">Escolher…<\/button>/);
  assert.match(html, /<input type="checkbox" id="f-loop" > Repetir/);
  const semCaminho = pintar(montar({ itens: [item('f', 'image')], R: { modal: { type: 'props', id: 'f' } } }));
  assert.match(semCaminho, /«\(nenhum\)»<\/span>/);
  assert.doesNotMatch(semCaminho, /ausente|f-loop/);
});

test('as propriedades do áudio não têm posição nem transformação, e a repetição vem marcada', () => {
  const html = pintar(montar({ itens: [item('m', 'audio', { frame: null })], R: { modal: { type: 'props', id: 'm' } } }));
  assert.match(html, /<input type="checkbox" id="f-loop" checked> Repetir/);
  assert.doesNotMatch(html, /f-locked|Transformação|f-x/);
});

test('as propriedades da câmera e da tela listam os dispositivos com a opção padrão e marcam o escolhido', () => {
  const camera = item('c', 'camera', { deviceId: 'b' });
  const html = pintar(montar({ itens: [camera], R: { modal: { type: 'props', id: 'c', devices: [{ id: 'a', name: 'Câmera A' }, { id: 'b', name: '<B>' }] } } }));
  assert.match(html, /<label>Dispositivo<\/label><div><select id="f-dev"><option value="">Padrão do sistema<\/option><option value="«a»" >«Câmera A»<\/option><option value="«b»" selected>«<B>»<\/option><\/select>/);
  const tela = pintar(montar({ itens: [item('t', 'screen')], R: { modal: { type: 'props', id: 't', devices: [{ id: 'x', name: 'Tela: 1' }] } } }));
  assert.match(tela, /<label>Tela \/ janela<\/label><div><select id="f-dev"><option value="">Tela principal<\/option><option value="«x»" >«Tela: 1»<\/option>/);
  const semLista = pintar(montar({ itens: [camera], R: { modal: { type: 'props', id: 'c' } } }));
  assert.match(semLista, /<select id="f-dev"><option value="">Padrão do sistema<\/option><\/select>/);
});

test('as propriedades de um item que sumiu deixam a caixa vazia, sem folha', () => {
  assert.strictEqual(pintar(montar({ R: { modal: { type: 'props', id: 'nenhum' } } })), '');
});

test('abrir as propriedades da câmera lista só as entradas de vídeo, dá nome às sem rótulo e repinta', async () => {
  const pagina = montar({
    itens: [item('c', 'camera')],
    dispositivos: [{ kind: 'audioinput', deviceId: 'm', label: 'Microfone' }, { kind: 'videoinput', deviceId: 'a', label: 'Câmera A' }, { kind: 'videoinput', deviceId: 'b', label: '' }],
  });
  const pintadas = [];
  pagina.elementos['#modal'] = { set innerHTML(html) { pintadas.push(html); }, querySelector: () => null };
  const promessa = pagina.contexto.openProps('c');
  assert.deepStrictEqual(comoDados(pagina.contexto.R.modal), { type: 'props', id: 'c', devices: [] });
  await promessa;
  assert.deepStrictEqual(comoDados(pagina.contexto.R.modal.devices), [{ id: 'a', name: 'Câmera A' }, { id: 'b', name: 'Câmera 2' }]);
  assert.strictEqual(pintadas.length, 2);
});

test('abrir as propriedades da tela pede as fontes ao app e diz se é tela ou janela, e sem app não pede', async () => {
  const fontes = [{ id: 'screen:1:0', name: 'Principal' }, { id: 'window:9:0', name: 'Editor' }];
  const pagina = montar({ itens: [item('t', 'screen')], telas: fontes });
  await pagina.contexto.openProps('t');
  assert.deepStrictEqual(comoDados(pagina.contexto.R.modal.devices), [{ id: 'screen:1:0', name: 'Tela: Principal' }, { id: 'window:9:0', name: 'Janela: Editor' }]);
  assert.deepStrictEqual(pagina.eventos, [['invoke', 'screen-recorder:get-sources']]);
  const semApp = montar({ itens: [item('t', 'screen')], hasIpc: false, telas: fontes });
  await semApp.contexto.openProps('t');
  assert.deepStrictEqual(comoDados(semApp.contexto.R.modal.devices), []);
  assert.deepStrictEqual(semApp.eventos, []);
  const semFontes = montar({ itens: [item('t', 'screen')], telas: null });
  await semFontes.contexto.openProps('t');
  assert.deepStrictEqual(comoDados(semFontes.contexto.R.modal.devices), []);
});

test('abrir as propriedades de outros tipos não procura dispositivo, e a lista que falha deixa o modal sem lista nem segunda pintura', async () => {
  const cor = montar({ itens: [item('a', 'color')] });
  await cor.contexto.openProps('a');
  assert.deepStrictEqual(comoDados(cor.contexto.R.modal), { type: 'props', id: 'a', devices: [] });
  assert.deepStrictEqual(cor.eventos, []);
  const tela = montar({ itens: [item('t', 'screen')] });
  const pintadas = [];
  tela.elementos['#modal'] = { set innerHTML(html) { pintadas.push(html); }, querySelector: () => null };
  tela.contexto.bridge.invoke = async () => { throw new Error('sem fontes'); };
  await tela.contexto.openProps('t');
  assert.deepStrictEqual([comoDados(tela.contexto.R.modal.devices), pintadas.length], [[], 1]);
  const semItem = montar();
  await semItem.contexto.openProps('nenhum');
  assert.deepStrictEqual(comoDados(semItem.contexto.R.modal), { type: 'props', id: 'nenhum', devices: [] });
});

test('se o modal fecha enquanto a lista de dispositivos chega, nada é repintado nem lança', async () => {
  const pagina = montar({ itens: [item('c', 'camera')], dispositivos: [{ kind: 'videoinput', deviceId: 'a', label: 'A' }] });
  const pintadas = [];
  pagina.elementos['#modal'] = { set innerHTML(html) { pintadas.push(html); }, querySelector: () => null };
  const promessa = pagina.contexto.openProps('c');
  pagina.contexto.R.modal = null;
  await promessa;
  assert.strictEqual(pintadas.length, 1);
});

function modalDeConfiguracoes(valores, extras = {}) {
  const campos = Object.fromEntries(Object.entries(valores).map(([id, valor]) => [`#${id}`, typeof valor === 'boolean' ? criarCampo('', { checked: valor }) : criarCampo(valor)]));
  return montar({ ...extras, campos, R: { modal: { type: 'settings' }, ...extras.R } });
}

const QUADRO_IGUAL = { 'f-x': '10', 'f-y': '20', 'f-pw': '300', 'f-ph': '200', 'f-rot': '0' };
const VALORES_DENTRO_DOS_LIMITES = { 'f-target': 'rtmp', 'f-url': '  rtmp://example.com/live  ', 'f-key': ' chave ', 'f-dyn': true, 'f-br': '3000', 'f-ki': '4', 'f-fps': '60', 'f-dr': '900', 'f-pd': '1100', 'f-rd': '5', 'f-mr': '7' };

test('aplicar as configurações grava destino, endereço sem espaços, chave inteira e os números, fecha o modal e repinta', () => {
  const pagina = modalDeConfiguracoes(VALORES_DENTRO_DOS_LIMITES);
  pagina.contexto.modalOk();
  assert.deepStrictEqual(comoDados(pagina.contexto.P.stream), { target: 'rtmp', url: 'rtmp://example.com/live', key: ' chave ', dyn: true, bitrate: 3000, keyint: 4, drop: 900, pdrop: 1100, retryDelay: 5, maxRetries: 7 });
  assert.strictEqual(pagina.contexto.P.video.fps, 60);
  assert.strictEqual(pagina.contexto.R.modal, null);
  assert.deepStrictEqual(pagina.eventos, [['save'], ['reconcile'], ['paint']]);
});

test('os números das configurações ficam dentro dos limites, e o que não é número mantém o valor de antes', () => {
  const abaixo = modalDeConfiguracoes({ ...VALORES_DENTRO_DOS_LIMITES, 'f-br': '50', 'f-ki': '0', 'f-dr': '5', 'f-pd': 'abc', 'f-rd': '0', 'f-mr': '-3' });
  abaixo.contexto.modalOk();
  assert.deepStrictEqual([abaixo.contexto.P.stream.bitrate, abaixo.contexto.P.stream.keyint, abaixo.contexto.P.stream.drop, abaixo.contexto.P.stream.pdrop, abaixo.contexto.P.stream.retryDelay, abaixo.contexto.P.stream.maxRetries], [200, 1, 100, 900, 1, 0]);
  const acima = modalDeConfiguracoes({ ...VALORES_DENTRO_DOS_LIMITES, 'f-br': '99999', 'f-ki': '99', 'f-dr': '99999', 'f-pd': '4000', 'f-rd': '600', 'f-mr': '1000' });
  acima.contexto.modalOk();
  assert.deepStrictEqual([acima.contexto.P.stream.bitrate, acima.contexto.P.stream.keyint, acima.contexto.P.stream.drop, acima.contexto.P.stream.pdrop, acima.contexto.P.stream.retryDelay, acima.contexto.P.stream.maxRetries], [20000, 10, 5000, 4000, 60, 100]);
});

test('o destino que não é rtmp vira iPhone, e o FPS vazio ou inválido mantém o de antes', () => {
  const pagina = modalDeConfiguracoes({ ...VALORES_DENTRO_DOS_LIMITES, 'f-target': 'qualquer', 'f-fps': '' }, { stream: { target: 'rtmp' }, video: { fps: 24 } });
  pagina.contexto.modalOk();
  assert.deepStrictEqual([pagina.contexto.P.stream.target, pagina.contexto.P.video.fps], ['iphone', 24]);
});

test('com a transmissão no ar o destino e o FPS não mudam, e o resto muda', () => {
  const pagina = modalDeConfiguracoes(VALORES_DENTRO_DOS_LIMITES, { R: { streaming: true }, video: { fps: 24 } });
  pagina.contexto.modalOk();
  assert.deepStrictEqual([pagina.contexto.P.stream.target, pagina.contexto.P.video.fps, pagina.contexto.P.stream.bitrate], ['iphone', 24, 3000]);
});

test('sem os campos na caixa as configurações viram texto vazio e os números ficam como estavam', () => {
  const pagina = montar({ R: { modal: { type: 'settings' } }, campos: { '#f-dyn': criarCampo('', { checked: false }) } });
  pagina.contexto.modalOk();
  assert.deepStrictEqual(comoDados(pagina.contexto.P.stream), { target: 'iphone', url: '', key: '', dyn: false, bitrate: 2500, keyint: 2, drop: 700, pdrop: 900, retryDelay: 2, maxRetries: 25 });
  assert.strictEqual(pagina.contexto.P.video.fps, 30);
});

function modalDePropriedades(alvo, valores = {}, extras = {}) {
  const campos = Object.fromEntries(Object.entries(valores).map(([id, valor]) => [`#${id}`, typeof valor === 'boolean' ? criarCampo('', { checked: valor }) : criarCampo(valor)]));
  return montar({ itens: [alvo], ...extras, campos, R: { modal: { type: 'props', id: alvo.id }, ...extras.R } });
}

test('aplicar as propriedades grava o nome sem espaços e ignora o nome em branco', () => {
  const trocado = modalDePropriedades(item('a', 'audio', { frame: null }), { 'f-name': '  Novo  ' });
  trocado.contexto.modalOk();
  assert.strictEqual(trocado.contexto.scene().items[0].name, 'Novo');
  const branco = modalDePropriedades(item('a', 'audio', { frame: null }), { 'f-name': '   ' });
  branco.contexto.modalOk();
  assert.strictEqual(branco.contexto.scene().items[0].name, 'Item a');
  assert.deepStrictEqual(branco.eventos, [['save'], ['reconcile'], ['paint']]);
});

test('aplicar a cor só vale para o item de cor, e o bloqueio e a repetição seguem as caixas de marcar', () => {
  const cor = modalDePropriedades(item('a', 'color'), { 'f-color': '#00ff00', 'f-locked': true });
  cor.contexto.modalOk();
  assert.deepStrictEqual([cor.contexto.scene().items[0].color, cor.contexto.scene().items[0].locked], ['#00ff00', true]);
  const foto = modalDePropriedades(item('a', 'image'), { 'f-color': '#00ff00' });
  foto.contexto.modalOk();
  assert.strictEqual(foto.contexto.scene().items[0].color, '#336699');
  const video = item('v', 'video');
  const repete = modalDePropriedades(video, { 'f-loop': false });
  const midia = { loop: true };
  repete.contexto.rt.set('v', { media: midia });
  repete.contexto.modalOk();
  assert.deepStrictEqual([repete.contexto.scene().items[0].loop, midia.loop], [false, false]);
  const semMidia = modalDePropriedades(item('v', 'video'), { 'f-loop': false });
  semMidia.contexto.rt.set('v', {});
  semMidia.contexto.modalOk();
  assert.strictEqual(semMidia.contexto.scene().items[0].loop, false);
});

test('trocar o dispositivo solta a captura e limpa o erro da fonte; o mesmo dispositivo não mexe em nada', () => {
  const trocar = modalDePropriedades(item('c', 'camera', { deviceId: 'a' }), { ...QUADRO_IGUAL, 'f-dev': 'b' }, { R: { srcErr: { c: 'recusado' } } });
  trocar.contexto.modalOk();
  assert.strictEqual(trocar.contexto.scene().items[0].deviceId, 'b');
  assert.deepStrictEqual(comoDados(trocar.contexto.R.srcErr), {});
  assert.deepStrictEqual(trocar.eventos, [['unmount', 'c'], ['save'], ['reconcile'], ['paint']]);
  const igual = modalDePropriedades(item('c', 'camera', { deviceId: 'a' }), { ...QUADRO_IGUAL, 'f-dev': 'a' }, { R: { srcErr: { c: 'recusado' } } });
  igual.contexto.modalOk();
  assert.deepStrictEqual(comoDados(igual.contexto.R.srcErr), { c: 'recusado' });
  assert.deepStrictEqual(igual.eventos, [['save'], ['reconcile'], ['paint']]);
});

test('mudar a posição ou o tamanho põe o item em modo livre e guarda a proporção; fora dos limites o valor é limitado', () => {
  const pagina = modalDePropriedades(item('a', 'color'), { 'f-x': '40.4', 'f-y': '-7', 'f-pw': '0', 'f-ph': '99999999', 'f-rot': '400', 'f-locked': false });
  pagina.contexto.modalOk();
  const alvo = pagina.contexto.scene().items[0];
  assert.deepStrictEqual(comoDados(alvo.frame), { x: 40.4, y: -7, w: 1, h: 99999 });
  assert.deepStrictEqual([alvo.rot, alvo.fitMode, alvo.locked], [360, 'free', false]);
  assert.deepStrictEqual(pagina.eventos, [['captureRel', 'a'], ['save'], ['reconcile'], ['paint']]);
});

test('mudar só a rotação põe o item em modo livre e mantém o quadro; sem mudar nada o modo de ajuste fica', () => {
  const girar = modalDePropriedades(item('a', 'image', { fitMode: 'fit' }), { 'f-x': '10', 'f-y': '20', 'f-pw': '300', 'f-ph': '200', 'f-rot': '30' });
  girar.contexto.modalOk();
  const alvo = girar.contexto.scene().items[0];
  assert.deepStrictEqual([alvo.rot, alvo.fitMode, comoDados(alvo.frame)], [30, 'free', { x: 10, y: 20, w: 300, h: 200 }]);
  const quieto = modalDePropriedades(item('a', 'image', { fitMode: 'fit', rot: 10.2 }), { 'f-x': '10.4', 'f-y': '19.7', 'f-pw': '300', 'f-ph': '200', 'f-rot': '10' });
  quieto.contexto.modalOk();
  assert.deepStrictEqual([quieto.contexto.scene().items[0].fitMode, quieto.contexto.scene().items[0].rot], ['fit', 10.2]);
  assert.deepStrictEqual(quieto.eventos, [['save'], ['reconcile'], ['paint']]);
});

test('o áudio não lê posição nem tamanho, e o item de imagem sem quadro gravado conta o tamanho como zero', () => {
  const audio = modalDePropriedades(item('m', 'audio', { frame: null }), { 'f-x': '5' });
  audio.contexto.modalOk();
  assert.strictEqual(audio.contexto.scene().items[0].frame, null);
  const semQuadro = modalDePropriedades(item('c', 'camera', { frame: null }), { 'f-x': '0', 'f-y': '0', 'f-pw': '1', 'f-ph': '1', 'f-rot': '0' });
  semQuadro.contexto.modalOk();
  assert.deepStrictEqual([comoDados(semQuadro.contexto.scene().items[0].frame), semQuadro.contexto.scene().items[0].fitMode], [{ x: 0, y: 0, w: 1, h: 1 }, 'free']);
});

test('aplicar com o item já removido só fecha o modal, e sem modal aberto aplicar não faz nada', () => {
  const sumiu = montar({ R: { modal: { type: 'props', id: 'nenhum' } } });
  sumiu.contexto.modalOk();
  assert.strictEqual(sumiu.contexto.R.modal, null);
  assert.deepStrictEqual(sumiu.eventos, [['save'], ['reconcile'], ['paint']]);
  const fechado = montar();
  fechado.contexto.modalOk();
  assert.deepStrictEqual(fechado.eventos, []);
  const erro = montar({ R: { modal: { type: 'error', text: 'x' } } });
  erro.contexto.modalOk();
  assert.strictEqual(erro.contexto.R.modal, null);
});
