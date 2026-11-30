'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { encenar } = require('./browser-farm-pagina.palco');
const { CENAS } = require('./browser-farm-lancamento.cenas');
const ESPERADO = require('./browser-farm-lancamento.esperado.json');

test('cada cena gravada tem a sua cena e vice-versa', () => {
  assert.deepStrictEqual(CENAS.map(cena => cena.nome), Object.keys(ESPERADO));
});

test('os nomes das cenas não se repetem', () => {
  assert.strictEqual(new Set(CENAS.map(cena => cena.nome)).size, CENAS.length);
});

for (const cena of CENAS) {
  test(`browserFarmService (o lançamento e o login): ${cena.nome}`, async () => {
    const registro = await encenar(cena);
    assert.deepStrictEqual(registro, ESPERADO[cena.nome]);
    assert.strictEqual(JSON.stringify(registro), JSON.stringify(ESPERADO[cena.nome]), 'a ordem das chaves mudou');
  });
}
