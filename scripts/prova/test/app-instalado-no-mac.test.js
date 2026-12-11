'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { appInstaladoNoMac, recursosDoAppNoMac } = require('../app-instalado-no-mac');

const ANTIGO = '/Applications/Nova AI Mac.app';
const NOVO = '/Applications/Encenario.app';

test('quem atualizou continua em /Applications/Nova AI Mac.app, que a prova acha primeiro', () => {
  assert.equal(appInstaladoNoMac((app) => app === ANTIGO), ANTIGO);
  assert.equal(appInstaladoNoMac(() => true), ANTIGO);
});

test('a instalação limpa fica em /Applications/Encenario.app, que a prova acha quando o nome antigo não existe', () => {
  assert.equal(appInstaladoNoMac((app) => app === NOVO), NOVO);
  assert.equal(recursosDoAppNoMac((app) => app === NOVO), '/Applications/Encenario.app/Contents/Resources');
});

test('sem nenhum dos dois, a prova aponta para o nome antigo e diz que não existe', () => {
  assert.equal(appInstaladoNoMac(() => false), ANTIGO);
});
