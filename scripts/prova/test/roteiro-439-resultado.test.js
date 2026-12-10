'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { medidaDoSom } = require('../roteiros/439/resultado-da-pagina');

test('acha a medida de som na última rodada', () => {
  const texto = [
    JSON.stringify({ modo: 'som', eventos: [{ t: 1, tipo: 'som', nivelMaximo: 0.004, frequenciaHz: 120, taxa: 48000 }] }),
    JSON.stringify({ modo: 'som', eventos: [{ t: 2, tipo: 'som', nivelMaximo: 0.35, frequenciaHz: 1000, taxa: 44100 }, { t: 3, tipo: 'fim' }] }),
    '',
  ].join('\n');
  assert.deepStrictEqual(medidaDoSom(texto), { nivelMaximo: 0.35, frequenciaHz: 1000, taxa: 44100 });
});

test('devolve o erro quando a página registrou um', () => {
  const texto = JSON.stringify({ modo: 'som', eventos: [{ t: 1, tipo: 'erro', nome: 'NotAllowedError', mensagem: 'permissão negada' }] });
  assert.deepStrictEqual(medidaDoSom(texto), { erro: 'NotAllowedError: permissão negada' });
});

test('ignora linha que não é JSON e linha vazia', () => {
  const texto = 'lixo\n\n' + JSON.stringify({ modo: 'som', eventos: [{ t: 1, tipo: 'som', nivelMaximo: 0.3, frequenciaHz: 990, taxa: 48000 }] });
  assert.deepStrictEqual(medidaDoSom(texto), { nivelMaximo: 0.3, frequenciaHz: 990, taxa: 48000 });
});

test('devolve nulo sem medida, sem erro e sem texto', () => {
  assert.strictEqual(medidaDoSom(''), null);
  assert.strictEqual(medidaDoSom(undefined), null);
  assert.strictEqual(medidaDoSom(JSON.stringify({ modo: 'som', eventos: [] })), null);
  assert.strictEqual(medidaDoSom('[]'), null);
});
