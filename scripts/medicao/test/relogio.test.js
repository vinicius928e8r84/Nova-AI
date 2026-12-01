'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { criarRelogio } = require('../relogio');
const { criarMarcas, interfaceEstaUtilizavel } = require('../marcas');

test('o relógio conta desde a largada do processo e converte instantes da época', () => {
  let desempenho = 1000;
  const relogio = criarRelogio({ uptime: () => 2 }, { now: () => desempenho }, { now: () => 50000 });
  assert.equal(relogio.agora(), 2000);
  desempenho = 1300;
  assert.equal(relogio.agora(), 2300);
  assert.equal(relogio.daEpoca(50500), 2500);
});

test('a marca guarda só o primeiro instante de cada nome', () => {
  let agora = 10;
  const marcas = criarMarcas(() => agora);
  marcas.marcar('janela');
  agora = 99;
  marcas.marcar('janela');
  marcas.marcarEm('pintura', 7);
  marcas.marcarEm('pintura', 8);
  assert.deepEqual(marcas.instantes(), { janela: 10, pintura: 7 });
});

const leitura = (mudanca = {}) => ({ filhos: 1, controles: 3, telaDeCarga: false, pintura: 1234, ...mudanca });

test('a interface só é utilizável com conteúdo, controles, sem tela de carga e já pintada', () => {
  assert.equal(interfaceEstaUtilizavel(leitura()), true);
  assert.equal(interfaceEstaUtilizavel(leitura({ filhos: 0 })), false);
  assert.equal(interfaceEstaUtilizavel(leitura({ controles: 0 })), false);
  assert.equal(interfaceEstaUtilizavel(leitura({ telaDeCarga: true })), false);
  assert.equal(interfaceEstaUtilizavel(leitura({ pintura: null })), false);
  assert.equal(interfaceEstaUtilizavel(null), false);
});
