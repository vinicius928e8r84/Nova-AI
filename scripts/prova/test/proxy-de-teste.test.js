'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');
const { Bancada } = require('../roteiros/333/proxy-de-teste');

const CREDENCIAL = 'prova:teste';
const COMPORTAMENTOS = {
  mudo: { mudo: true },
  recusaOTunel: { recusaOTunel: true },
  comSenha: { exige: CREDENCIAL, checagem: 204 },
};

const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));

function pedirOTunelEDerrubar(porta) {
  return new Promise((resolve, reject) => {
    const cliente = net.connect(porta, '127.0.0.1', () => cliente.write('CONNECT accounts.google.com:443 HTTP/1.1\r\nHost: accounts.google.com:443\r\n\r\n'));
    cliente.on('error', reject);
    cliente.on('data', () => cliente.resetAndDestroy());
    cliente.on('close', resolve);
    setTimeout(() => cliente.resetAndDestroy(), 300);
  });
}

async function comOsErrosSemTratamentoAnotados(corpo) {
  const anotados = [];
  const ouvintes = process.listeners('uncaughtException');
  process.removeAllListeners('uncaughtException');
  process.on('uncaughtException', erro => anotados.push(erro.code || erro.message));
  try {
    await corpo();
    await esperar(200);
  } finally {
    process.removeAllListeners('uncaughtException');
    for (const ouvinte of ouvintes) process.on('uncaughtException', ouvinte);
  }
  return anotados;
}

for (const nome of Object.keys(COMPORTAMENTOS)) {
  test(`proxy de teste (${nome}): o navegador que derruba o túnel com RST não deixa erro de soquete sem tratamento`, async () => {
    const bancada = new Bancada(null);
    const portas = await bancada.subir(COMPORTAMENTOS);
    try {
      const anotados = await comOsErrosSemTratamentoAnotados(() => pedirOTunelEDerrubar(portas[nome]));
      assert.deepEqual(anotados, []);
    } finally {
      bancada.fechar();
    }
  });
}
