'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { carregarMain } = require('./ajuda/carregar-main');

const AGORA = 1790000000000;

function dialogoFalso(respostas = []) {
  const fila = respostas.slice();
  const pedidos = [];
  const proxima = (nome) => (...argumentos) => {
    pedidos.push([nome, ...argumentos]);
    const resposta = fila.length > 1 ? fila.shift() : fila[0];
    if (resposta instanceof Error) throw resposta;
    return resposta;
  };
  return { pedidos, showOpenDialog: proxima('abrir'), showSaveDialog: proxima('salvar') };
}

const escolheu = (...filePaths) => ({ canceled: false, filePaths });
const cancelou = { canceled: true, filePaths: [] };

function chamarDireto(main, canal, ...argumentos) {
  return Promise.resolve(main.canais.handle.get(canal)({ sender: {} }, ...argumentos));
}

function anotandoConsole(funcao) {
  const antes = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  const chamadas = [];
  const comoNivel = { info: 'log' };
  for (const nivel of Object.keys(antes)) console[nivel] = (...partes) => chamadas.push([comoNivel[nivel] || nivel, ...partes]);
  const restaurar = () => Object.assign(console, antes);
  return Promise.resolve().then(funcao).then((resultado) => ({ resultado, chamadas })).finally(restaurar);
}

function gravar(arquivo, conteudo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, conteudo);
  return arquivo;
}

const textoDe = (main) => (nome, conteudo) => gravar(path.join(main.raiz, 'entrada', nome), conteudo);

function carregarComDialogo(respostas, extras = {}) {
  const dialog = dialogoFalso(respostas);
  const main = carregarMain({ electron: { dialog, ...extras.electron }, modulos: { ...extras.modulos } });
  return { main, dialog };
}

function carregarSemJanela() {
  const dialog = dialogoFalso([escolheu('x')]);
  const main = carregarMain({ electron: { dialog } });
  require('../electron/main.estado').estado.janela = null;
  return { dialog, chamar: (canal, ...argumentos) => main.invocar(canal, ...argumentos) };
}

const FILTRO_DE_MIDIA = [{ name: 'Media Files', extensions: ['mp4', 'mkv', 'avi', 'jpg', 'jpeg', 'png'] }];
const FILTRO_DE_AUDIO = [{ name: 'Audio Files', extensions: ['wav'] }];
const FILTRO_DE_VIDEOS = [{ name: 'Videos', extensions: ['mp4', 'mkv', 'mov'] }];
const FILTRO_DE_AUDIOS = [{ name: 'Audio', extensions: ['mp3', 'wav', 'aac'] }];
const FILTRO_DE_IMAGENS = [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png'] }];

test('dialog:open-file abre a janela de escolha sobre a janela principal, com as opções pedidas ou as padrão, e devolve null se cancelou', async () => {
  const { main, dialog } = carregarComDialogo([escolheu('a.txt'), cancelou]);
  const opcoes = { properties: ['openDirectory'], title: 'x' };
  assert.deepStrictEqual(await main.invocar('dialog:open-file', opcoes), escolheu('a.txt'));
  assert.strictEqual(dialog.pedidos[0][1], main.janelaPrincipal);
  assert.strictEqual(dialog.pedidos[0][2], opcoes);
  assert.strictEqual(await main.invocar('dialog:open-file'), null);
  assert.deepStrictEqual(dialog.pedidos[1].slice(2), [{ properties: ['openFile'] }]);
  assert.strictEqual(dialog.pedidos[1][1], main.janelaPrincipal);
  assert.strictEqual(await main.invocar('dialog:open-file', null), null);
  assert.deepStrictEqual(dialog.pedidos[2].slice(2), [{ properties: ['openFile'] }]);
});

const JANELAS_DE_UM_ARQUIVO = [
  ['open-media-dialog', FILTRO_DE_MIDIA],
  ['open-audio-dialog', FILTRO_DE_AUDIO],
];

for (const [canal, filtros] of JANELAS_DE_UM_ARQUIVO) {
  test(`${canal}: abre sobre a janela principal com o filtro dele, devolve o primeiro caminho e null se cancelou`, async () => {
    const { main, dialog } = carregarComDialogo([escolheu('um.mp4', 'dois.mp4'), cancelou, escolheu()]);
    assert.strictEqual(await main.invocar(canal), 'um.mp4');
    assert.strictEqual(dialog.pedidos[0][1], main.janelaPrincipal);
    assert.deepStrictEqual(dialog.pedidos[0].slice(2), [{ properties: ['openFile'], filters: filtros }]);
    assert.strictEqual(await main.invocar(canal), null);
    assert.strictEqual(await main.invocar(canal), undefined);
    assert.strictEqual(dialog.pedidos.length, 3);
  });
}

test('as janelas de escolha que dependem da janela principal não abrem nada sem ela', async () => {
  const { dialog, chamar } = carregarSemJanela();
  assert.strictEqual(await chamar('dialog:open-file', { properties: ['openFile'] }), null);
  assert.strictEqual(await chamar('open-media-dialog'), null);
  assert.strictEqual(await chamar('open-audio-dialog'), null);
  assert.deepStrictEqual(dialog.pedidos, []);
  assert.deepStrictEqual(await chamar('select-directory'), 'x');
  assert.deepStrictEqual(dialog.pedidos, [['abrir', { properties: ['openDirectory'] }]]);
});

const FILTROS_DO_TIPO = [
  ['video', FILTRO_DE_VIDEOS],
  ['audio', FILTRO_DE_AUDIOS],
  ['image', FILTRO_DE_IMAGENS],
  [undefined, FILTRO_DE_IMAGENS],
  ['qualquer coisa', FILTRO_DE_IMAGENS],
  ['constructor', FILTRO_DE_IMAGENS],
];

test('select-media-file: filtra por tipo (vídeo, áudio, imagem para o resto), sem janela-mãe, e devolve o primeiro caminho ou null', async () => {
  for (const [tipo, filtros] of FILTROS_DO_TIPO) {
    const { main, dialog } = carregarComDialogo([escolheu('um', 'dois'), cancelou, escolheu()]);
    assert.strictEqual(await main.invocar('select-media-file', tipo), 'um', String(tipo));
    assert.strictEqual(await main.invocar('select-media-file', tipo), null);
    assert.strictEqual(await main.invocar('select-media-file', tipo), null);
    assert.deepStrictEqual(dialog.pedidos[0], ['abrir', { properties: ['openFile'], filters: filtros }], String(tipo));
    assert.strictEqual(dialog.pedidos.length, 3);
  }
});

test('select-directory pede uma pasta, sem janela-mãe, e devolve o primeiro caminho ou null', async () => {
  const { main, dialog } = carregarComDialogo([escolheu('/pasta', '/outra'), cancelou, escolheu()]);
  assert.strictEqual(await main.invocar('select-directory'), '/pasta');
  assert.strictEqual(await main.invocar('select-directory'), null);
  assert.strictEqual(await main.invocar('select-directory'), null);
  assert.deepStrictEqual(dialog.pedidos[0], ['abrir', { properties: ['openDirectory'] }]);
  assert.strictEqual(dialog.pedidos.length, 3);
});

test('select-multiple-media: vídeo ou áudio (áudio para o resto), vários arquivos, devolve todos os caminhos ou null', async () => {
  const filtrosDoTipo = [['video', FILTRO_DE_VIDEOS], ['audio', FILTRO_DE_AUDIOS], [undefined, FILTRO_DE_AUDIOS], ['image', FILTRO_DE_AUDIOS]];
  for (const [tipo, filtros] of filtrosDoTipo) {
    const { main, dialog } = carregarComDialogo([escolheu('um', 'dois'), cancelou, escolheu()]);
    assert.deepStrictEqual(await main.invocar('select-multiple-media', tipo), ['um', 'dois'], String(tipo));
    assert.strictEqual(await main.invocar('select-multiple-media', tipo), null);
    assert.strictEqual(await main.invocar('select-multiple-media', tipo), null);
    assert.deepStrictEqual(dialog.pedidos[0], ['abrir', { properties: ['openFile', 'multiSelections'], filters: filtros }], String(tipo));
  }
});

test('open-file abre pelo shell e devolve true; erro do shell e exceção devolvem false e vão para o console', async () => {
  const pedidos = [];
  const respostas = ['', 'não achei', new Error('shell caiu')];
  const shell = { openPath: async (caminho) => { pedidos.push(caminho); const r = respostas.shift(); if (r instanceof Error) throw r; return r; } };
  const main = carregarMain({ electron: { shell } });
  const { resultado, chamadas } = await anotandoConsole(async () => [
    await chamarDireto(main, 'open-file', '/a.txt'),
    await chamarDireto(main, 'open-file', '/b.txt'),
    await chamarDireto(main, 'open-file', '/c.txt'),
  ]);
  assert.deepStrictEqual(resultado, [true, false, false]);
  assert.deepStrictEqual(pedidos, ['/a.txt', '/b.txt', '/c.txt']);
  assert.deepStrictEqual(chamadas.slice(0, 1), [['error', 'Failed to open file:', 'não achei']]);
  assert.deepStrictEqual(chamadas[1].slice(0, 2), ['error', 'Failed to open file exception:']);
  assert.strictEqual(chamadas[1][2].message, 'shell caiu');
  assert.strictEqual(chamadas.length, 2);
});

test('delete-file apaga o arquivo e devolve true, com ou sem arquivo; se não consegue apagar devolve false e avisa no console', async () => {
  const main = carregarMain();
  const arquivo = textoDe(main)('apagar.txt', 'x');
  assert.strictEqual(await main.invocar('delete-file', arquivo), true);
  assert.ok(!fs.existsSync(arquivo));
  assert.strictEqual(await main.invocar('delete-file', arquivo), true);
  const pasta = path.join(main.raiz, 'pasta-no-lugar');
  fs.mkdirSync(pasta);
  const { resultado, chamadas } = await anotandoConsole(() => chamarDireto(main, 'delete-file', pasta));
  assert.strictEqual(resultado, false);
  assert.strictEqual(chamadas.length, 1);
  assert.deepStrictEqual(chamadas[0].slice(0, 2), ['error', 'Error deleting file:']);
  assert.ok(chamadas[0][2] instanceof Error);
  assert.ok(fs.existsSync(pasta));
});

test('save-file pergunta onde salvar sobre a janela focada, copia o vídeo e devolve true; cancelado devolve false; erro devolve false', async () => {
  const { main, dialog } = carregarComDialogo([]);
  const origem = textoDe(main)('video.mp4', 'conteudo do video');
  const destino = path.join(main.raiz, 'salvos', 'copia.mp4');
  fs.mkdirSync(path.dirname(destino));
  const focada = { nome: 'focada' };
  main.focar(focada);
  dialog.showSaveDialog = (...argumentos) => { dialog.pedidos.push(['salvar', ...argumentos]); return { filePath: destino }; };
  assert.strictEqual(await main.invocar('save-file', origem, 'nome.mp4'), true);
  assert.strictEqual(fs.readFileSync(destino, 'utf8'), 'conteudo do video');
  assert.deepStrictEqual(dialog.pedidos, [['salvar', focada, { title: 'Salvar Vídeo', defaultPath: 'nome.mp4', filters: [{ name: 'Videos', extensions: ['mp4'] }] }]]);

  dialog.showSaveDialog = () => ({ canceled: true });
  fs.rmSync(destino);
  assert.strictEqual(await main.invocar('save-file', origem, 'nome.mp4'), false);
  assert.ok(!fs.existsSync(destino));

  dialog.showSaveDialog = () => ({ filePath: destino });
  const { resultado, chamadas } = await anotandoConsole(() => chamarDireto(main, 'save-file', path.join(main.raiz, 'nao-existe.mp4'), 'x.mp4'));
  assert.strictEqual(resultado, false);
  assert.deepStrictEqual(chamadas[0].slice(0, 2), ['error', 'Failed to save file:']);
  assert.strictEqual(chamadas[0][2].code, 'ENOENT');
  assert.strictEqual(chamadas.length, 1);
});

test('save-image grava o PNG em Downloads com a hora no nome, aceita o prefixo data URL e devolve o caminho', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: AGORA });
  const main = carregarMain();
  const esperado = path.join(main.pasta('downloads'), `NOVA_Generated_${AGORA}.png`);
  const bytes = Buffer.from('imagem de mentira');
  assert.strictEqual(await main.invocar('save-image', { base64Data: `data:image/png;base64,${bytes.toString('base64')}` }), esperado);
  assert.deepStrictEqual(fs.readFileSync(esperado), bytes);
  fs.rmSync(esperado);
  assert.strictEqual(await main.invocar('save-image', { base64Data: bytes.toString('base64') }), esperado);
  assert.deepStrictEqual(fs.readFileSync(esperado), bytes);
  await assert.rejects(main.invocar('save-image', {}), TypeError);
});
