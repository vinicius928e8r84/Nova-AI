'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { mediana, resumir, resumirRodadas, maioresPor } = require('../estatistica');

test('a mediana de uma quantidade ímpar é o valor do meio', () => {
  assert.equal(mediana([30, 10, 20]), 20);
});

test('a mediana de uma quantidade par é a média dos dois do meio', () => {
  assert.equal(mediana([40, 10, 20, 30]), 25);
});

test('a mediana de uma lista vazia é nula', () => {
  assert.equal(mediana([]), null);
});

test('resumir ignora o que não é número e guarda mínimo e máximo', () => {
  assert.deepEqual(resumir([5, undefined, 1, null, 3]), { mediana: 3, minimo: 1, maximo: 5, amostras: 3 });
});

test('resumir sem nenhum número devolve amostras zero', () => {
  assert.deepEqual(resumir([undefined]), { mediana: null, minimo: null, maximo: null, amostras: 0 });
});

const rodada = (janela, requires, proprio) => ({
  instantes: { janela_criada: janela },
  arquivos: { 'electron/a.js': { inicio: 10, inclusivo: requires, proprio } },
  pacotes: { ws: { proprio, modulos: 4 } },
});

test('resumirRodadas tira a mediana de cada etapa, arquivo e pacote entre as rodadas', () => {
  const resumo = resumirRodadas([rodada(100, 30, 5), rodada(300, 10, 7), rodada(200, 20, 9)]);
  assert.equal(resumo.rodadas, 3);
  assert.equal(resumo.etapas.janela_criada.mediana, 200);
  assert.equal(resumo.etapas.interface_utilizavel.amostras, 0);
  assert.equal(resumo.arquivos['electron/a.js'].inclusivo.mediana, 20);
  assert.equal(resumo.pacotes.ws.proprio.mediana, 7);
  assert.equal(resumo.pacotes.ws.modulos.mediana, 4);
});

test('um arquivo que só aparece em algumas rodadas conta só as rodadas em que apareceu', () => {
  const comArquivo = rodada(1, 40, 1);
  const semArquivo = { instantes: {}, arquivos: {}, pacotes: {} };
  const resumo = resumirRodadas([comArquivo, semArquivo, comArquivo]);
  assert.equal(resumo.arquivos['electron/a.js'].inclusivo.amostras, 2);
});

test('maioresPor ordena do maior para o menor e corta na quantidade pedida', () => {
  const tabela = {
    a: { inclusivo: { mediana: 5 } },
    b: { inclusivo: { mediana: 50 } },
    c: { inclusivo: { mediana: null } },
    d: { inclusivo: { mediana: 20 } },
  };
  assert.deepEqual(maioresPor(tabela, 'inclusivo', 2).map(([nome]) => nome), ['b', 'd']);
});
