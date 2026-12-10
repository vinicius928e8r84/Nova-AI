'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { carregarMain } = require('./ajuda/carregar-main');

function areaFalsa() {
  const estado = { texto: 'copiado', html: '<b>copiado</b>', imagemVazia: false, escritas: [] };
  return {
    estado,
    clipboard: {
      readText: () => estado.texto,
      readHTML: () => estado.html,
      readImage: () => ({ isEmpty: () => estado.imagemVazia, toDataURL: () => 'data:image/png;base64,AAA' }),
      writeText: (texto) => { if (texto === 'quebra') throw new Error('area ocupada'); estado.escritas.push(['texto', texto]); },
      writeHTML: (html) => estado.escritas.push(['html', html]),
      writeImage: (imagem) => estado.escritas.push(['imagem', imagem]),
    },
    nativeImage: { createFromDataURL: (url) => ({ deUrl: url }) },
  };
}

test('main.js registra os canais da area de transferencia', () => {
  const main = carregarMain();
  for (const canal of ['clipboard-read', 'clipboard-write', 'set-clipboard']) {
    assert.ok(main.canais.handle.has(canal), canal);
  }
});

test('clipboard-read: texto, html e imagem em data URL, null sem imagem, e o erro', async () => {
  const area = areaFalsa();
  const main = carregarMain({ electron: { clipboard: area.clipboard, nativeImage: area.nativeImage } });
  assert.deepStrictEqual(await main.invocar('clipboard-read'), { text: 'copiado', html: '<b>copiado</b>', image: 'data:image/png;base64,AAA' });
  area.estado.imagemVazia = true;
  assert.deepStrictEqual(await main.invocar('clipboard-read'), { text: 'copiado', html: '<b>copiado</b>', image: null });
  area.clipboard.readHTML = () => { throw new Error('sem acesso'); };
  assert.deepStrictEqual(await main.invocar('clipboard-read'), { error: 'sem acesso' });
});

test('clipboard-write: escreve so o que veio, imagem pelo nativeImage, e devolve o erro', async () => {
  const area = areaFalsa();
  const main = carregarMain({ electron: { clipboard: area.clipboard, nativeImage: area.nativeImage } });
  assert.deepStrictEqual(await main.invocar('clipboard-write', { text: 'oi', html: '<i>oi</i>', image: 'data:image/png;base64,BBB' }), { success: true });
  assert.deepStrictEqual(await main.invocar('clipboard-write', { text: '', html: '' }), { success: true });
  assert.deepStrictEqual(await main.invocar('clipboard-write', { html: '<p>so html</p>' }), { success: true });
  assert.deepStrictEqual(area.estado.escritas, [
    ['texto', 'oi'],
    ['html', '<i>oi</i>'],
    ['imagem', { deUrl: 'data:image/png;base64,BBB' }],
    ['html', '<p>so html</p>'],
  ]);
  assert.deepStrictEqual(await main.invocar('clipboard-write', { text: 'quebra' }), { error: 'area ocupada' });
});

test('set-clipboard: converte para texto, escreve e devolve success, ou success false com o erro', async () => {
  const area = areaFalsa();
  const main = carregarMain({ electron: { clipboard: area.clipboard, nativeImage: area.nativeImage } });
  assert.deepStrictEqual(await main.invocar('set-clipboard', 'prompt'), { success: true });
  assert.deepStrictEqual(await main.invocar('set-clipboard', 42), { success: true });
  assert.deepStrictEqual(await main.invocar('set-clipboard', undefined), { success: true });
  assert.deepStrictEqual(area.estado.escritas, [['texto', 'prompt'], ['texto', '42'], ['texto', 'undefined']]);
  assert.deepStrictEqual(await main.invocar('set-clipboard', 'quebra'), { success: false, error: 'area ocupada' });
});
