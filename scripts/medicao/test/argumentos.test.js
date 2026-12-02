'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { lerArgumentos, RAIZ_DO_REPO } = require('../argumentos');

test('sem argumentos valem as rodadas, o aquecimento e o app do repositório', () => {
  const opcoes = lerArgumentos([]);
  assert.equal(opcoes.rodadas, 5);
  assert.equal(opcoes.aquecimento, 1);
  assert.equal(opcoes.app, path.join(RAIZ_DO_REPO, 'app'));
  assert.equal(opcoes.empacotado, false);
});

test('os argumentos trocam números, textos e o modo empacotado', () => {
  const opcoes = lerArgumentos(['--rodadas', '9', '--aquecimento', '0', '--eletron', 'x/Nova', '--empacotado', '--rotulo', 'Mac']);
  assert.equal(opcoes.rodadas, 9);
  assert.equal(opcoes.aquecimento, 0);
  assert.equal(opcoes.eletron, 'x/Nova');
  assert.equal(opcoes.empacotado, true);
  assert.equal(opcoes.rotulo, 'Mac');
});

test('--commit guarda o commit a medir e não vale com o app empacotado', () => {
  assert.equal(lerArgumentos([]).commit, null);
  assert.equal(lerArgumentos(['--commit', '9281915']).commit, '9281915');
  assert.throws(() => lerArgumentos(['--commit', '9281915', '--empacotado']), /--commit mede o app do repositório naquele commit e não vale com --empacotado/);
});

test('opção desconhecida, valor faltando e número ruim são recusados', () => {
  assert.throws(() => lerArgumentos(['--nada']), /opção desconhecida: --nada/);
  assert.throws(() => lerArgumentos(['--rodadas']), /--rodadas pede um valor/);
  assert.throws(() => lerArgumentos(['--rodadas', 'tres']), /número inteiro/);
  assert.throws(() => lerArgumentos(['--rodadas', '0']), /pelo menos 1/);
  assert.throws(() => lerArgumentos(['solto']), /argumento inesperado: solto/);
});
