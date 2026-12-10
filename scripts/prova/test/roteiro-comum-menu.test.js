'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { itemDaTela } = require('../roteiro-comum');
const { lerRoteiro } = require('../roteiro-da-pr');
const { corpoComRoteiro } = require('./auxiliar');

const abertura = entradas => ({ resultado: { text: `${entradas.join('\n')}\n12:00:00` } });
const MAIN = abertura(['NOVA', 'ASSISTENTE DE IA', 'GRAVAÇÃO DE TELA', 'CAM LIVE']);
const HEAD_SEM_ASSISTENTE = abertura(['NOVA', 'GRAVAÇÃO DE TELA', 'CAM LIVE']);

test('lerRoteiro: a linha "Menu sem" lista as entradas que a PR tira do menu, separadas por ponto e vírgula', () => {
  const corpo = corpoComRoteiro([['Um', 'node --version']]).replace('Plataformas: mac', 'Plataformas: mac\nMenu sem: ASSISTENTE DE IA; CAM LIVE');
  assert.deepEqual(lerRoteiro(corpo).menuSem, ['ASSISTENTE DE IA', 'CAM LIVE']);
  assert.deepEqual(lerRoteiro(corpoComRoteiro([['Um', 'node --version']])).menuSem, []);
});

test('itemDaTela: sem declaração, menu diferente da main falha', () => {
  const item = itemDaTela(MAIN, HEAD_SEM_ASSISTENTE);
  assert.equal(item.estado, 'falhou');
  assert.equal(item.detalhe, 'menu da main: 4 entradas; do head: 3');
});

test('itemDaTela: a entrada declarada que sai do head passa e aparece no detalhe', () => {
  const item = itemDaTela(MAIN, HEAD_SEM_ASSISTENTE, ['ASSISTENTE DE IA']);
  assert.equal(item.estado, 'passou');
  assert.equal(item.detalhe, '3 entradas de menu iguais; a PR tira de propósito: ASSISTENTE DE IA');
});

test('itemDaTela: a declaração só vale se a entrada está na main e some do head', () => {
  assert.equal(itemDaTela(MAIN, MAIN, ['ASSISTENTE DE IA']).estado, 'falhou');
  assert.equal(itemDaTela(HEAD_SEM_ASSISTENTE, HEAD_SEM_ASSISTENTE, ['ASSISTENTE DE IA']).estado, 'falhou');
});

test('itemDaTela: outra entrada que some além da declarada continua falhando', () => {
  const headSemCamLive = abertura(['NOVA', 'GRAVAÇÃO DE TELA']);
  assert.equal(itemDaTela(MAIN, headSemCamLive, ['ASSISTENTE DE IA']).estado, 'falhou');
});

test('itemDaTela: menu igual passa sem declaração', () => {
  assert.equal(itemDaTela(MAIN, MAIN).estado, 'passou');
});
