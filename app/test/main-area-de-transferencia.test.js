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
    },
  };
}

test('main.js registra os canais da area de transferencia', () => {
  const main = carregarMain();
  for (const canal of ['clipboard-read', 'set-clipboard']) {
    assert.ok(main.canais.handle.has(canal), canal);
  }
});

test('clipboard-read: texto, html e imagem em data URL, null sem imagem, e o erro', async () => {
  const area = areaFalsa();
  const main = carregarMain({ electron: { clipboard: area.clipboard } });
  assert.deepStrictEqual(await main.invocar('clipboard-read'), { text: 'copiado', html: '<b>copiado</b>', image: 'data:image/png;base64,AAA' });
  area.estado.imagemVazia = true;
  assert.deepStrictEqual(await main.invocar('clipboard-read'), { text: 'copiado', html: '<b>copiado</b>', image: null });
  area.clipboard.readHTML = () => { throw new Error('sem acesso'); };
  assert.deepStrictEqual(await main.invocar('clipboard-read'), { error: 'sem acesso' });
});

test('set-clipboard: converte para texto, escreve e devolve success, ou success false com o erro', async () => {
  const area = areaFalsa();
  const main = carregarMain({ electron: { clipboard: area.clipboard } });
  assert.deepStrictEqual(await main.invocar('set-clipboard', 'prompt'), { success: true });
  assert.deepStrictEqual(await main.invocar('set-clipboard', 42), { success: true });
  assert.deepStrictEqual(await main.invocar('set-clipboard', undefined), { success: true });
  assert.deepStrictEqual(area.estado.escritas, [['texto', 'prompt'], ['texto', '42'], ['texto', 'undefined']]);
  assert.deepStrictEqual(await main.invocar('set-clipboard', 'quebra'), { success: false, error: 'area ocupada' });
});
