'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { scriptDaPagina } = require('../roteiros/562/injetar-pagina');

function injetar() {
  const janela = {};
  janela.window = janela;
  const devolvido = vm.runInNewContext(scriptDaPagina(), janela);
  return { janela, devolvido };
}

test('o script injetado no app inteiro devolve algo que o Electron consegue clonar de volta ao condutor', () => {
  const { devolvido } = injetar();
  assert.doesNotThrow(() => structuredClone(devolvido));
});

test('o script injetado deixa a ponte da prova na página, com o contador de chamadas vazio', () => {
  const { janela } = injetar();
  assert.deepEqual(Object.keys(janela.__p562).sort(), ['aberta', 'abrir', 'cartao', 'clicarNa', 'clicarNoIndice', 'estilo', 'inventario', 'quantos', 'respondeu']);
  assert.deepEqual(JSON.parse(JSON.stringify(janela.__prova562)), { chamadas: [] });
});
