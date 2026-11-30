'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ErroDeUso, lerArgumentos } = require('../argumentos');
const { prepararANota } = require('../nota-da-prova');
const { faltaDaProva } = require('../../regras/registro-da-pr');
const { corpoComRoteiro, corpoSemRoteiro, sha } = require('./auxiliar');

const passou = nome => ({ nome, origem: 'comum', estado: 'passou', detalhe: 'ok' });
const prDe = (corpo, extras = {}) => ({ numero: 7, head: sha('b'), corpo, roteiro: null, plataformasPedidas: ['mac'], anteriores: {}, ...extras });
const comRoteiro = (plataformas, anteriores = {}) => prDe(corpoComRoteiro([['A', 'node --version']], plataformas.join(', ')), { roteiro: { plataformas, itens: [] }, plataformasPedidas: plataformas, anteriores });

test('prepararANota: o Mac passando dá cobertura total e o check aceita a nota', () => {
  const pr = comRoteiro(['mac']);
  const resultado = prepararANota({ pr, plataforma: 'mac', itens: [passou('A'), passou('B')], data: '20261130', main: sha('a') });
  assert.equal(resultado.cobertura, 'total');
  const corpo = `${pr.corpo}\n## Prova real\n\nPROVADO 100% REAL\nHead: ${pr.head}\n\n${resultado.nota}\n`;
  assert.equal(faltaDaProva(corpo, pr.head), null);
});

test('prepararANota: Windows passando sozinho não substitui o Mac, mesmo quando for a única plataforma listada', () => {
  const itens = [passou('A')];
  const resultado = prepararANota({ pr: comRoteiro(['windows']), plataforma: 'windows', itens, data: '20261130', main: sha('a') });
  assert.equal(resultado.cobertura, 'parcial');
  assert.deepEqual(resultado.faltou, ['plataforma mac (não rodou)']);
  assert.match(resultado.nota, /Plataforma windows: PASSOU/);
});

test('prepararANota: Windows pedido é registrado e nunca bloqueia, mesmo em caso de falha', () => {
  const itens = [{ ...passou('A'), estado: 'falhou', detalhe: 'operação BLOQUEADA' }];
  const resultado = prepararANota({ pr: comRoteiro(['mac', 'windows'], { mac: 'PASSOU' }), plataforma: 'windows', itens, data: '20261130', main: sha('a') });
  assert.match(resultado.nota, /Plataforma windows: FALHOU/);
  assert.equal(resultado.cobertura, 'total');
});

test('prepararANota: item que falhou ou foi pulado, ou PR sem o bloco, deixa a cobertura parcial e diz o que faltou', () => {
  const falhou = prepararANota({ pr: comRoteiro(['mac']), plataforma: 'mac', itens: [{ ...passou('A'), estado: 'falhou', detalhe: 'saiu com 1' }], data: '20261130', main: sha('a') });
  assert.equal(falhou.cobertura, 'parcial');
  assert.deepEqual(falhou.faltou, ['A: saiu com 1', 'plataforma mac (falhou)']);
  const semBloco = prepararANota({ pr: prDe(corpoSemRoteiro), plataforma: 'mac', itens: [passou('A')], data: '20261130', main: sha('a') });
  assert.equal(semBloco.cobertura, 'parcial');
  assert.match(semBloco.faltou[0], /não tem o arquivo do roteiro de prova/);
});

test('prepararANota: a nota que cita NÃO COBERTO ou BLOQUEADA não sai como total', () => {
  const itens = [{ ...passou('A'), detalhe: 'a faixa estava bloqueada' }];
  const resultado = prepararANota({ pr: comRoteiro(['mac']), plataforma: 'mac', itens, data: '20261130', main: sha('a') });
  assert.equal(resultado.cobertura, 'parcial');
  assert.match(resultado.nota, /cobertura parcial/);
});

test('prepararANota: a prova parcial anterior do mesmo head é mantida em citação, e a do próprio lote é trocada', () => {
  const anterior = `${corpoSemRoteiro}\n## Prova real\n\nBLOQUEADA-iPhone\nHead: ${sha('b')}\n\nSessão com o iPhone: a prévia injetada apareceu nos dois lados.\n`;
  const itens = [passou('A')];
  const mantida = prepararANota({ pr: prDe(anterior), plataforma: 'mac', itens, data: '20261130', main: sha('a') });
  assert.match(mantida.nota, /> Sessão com o iPhone: a prévia injetada apareceu nos dois lados\./);
  const dolote = `${corpoSemRoteiro}\n## Prova real\n\nBLOQUEADA-iPhone\nHead: ${sha('b')}\n\n${mantida.nota}\n`;
  const trocada = prepararANota({ pr: prDe(dolote), plataforma: 'mac', itens, data: '20261201', main: sha('a') });
  assert.doesNotMatch(trocada.nota, /Registro anterior/);
});

test('lerArgumentos: plataforma, opções e erros de uso', () => {
  assert.deepEqual(lerArgumentos(['mac', '--pr', '4', '--pr', '9', '--publicar', '--sem-iphone']), { plataforma: 'mac', so: [4, 9], publicar: true, semIphone: true, refazer: false });
  assert.deepEqual(lerArgumentos(['--help']), { ajuda: true });
  assert.deepEqual(lerArgumentos([]), { ajuda: true });
  assert.equal(lerArgumentos(['windows', '--senha-iphone', 'arq', '--repo', 'a/b', '--refazer']).senhaIphone, 'arq');
  for (const ruim of [['linux'], ['mac', '--pr'], ['mac', '--pr', 'x'], ['mac', '--nada']]) assert.throws(() => lerArgumentos(ruim), ErroDeUso);
});
