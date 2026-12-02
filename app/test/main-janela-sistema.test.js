'use strict';
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const { carregarMain } = require('./ajuda/carregar-main');

function nucleo(user, sys, idle) {
  return { times: { user, nice: 0, sys, idle, irq: 0 } };
}

function osFalso(leituras, memoria = { total: 1000, livre: 250 }) {
  const fila = leituras.slice();
  return {
    ...os,
    cpus: () => {
      const proxima = fila.length > 1 ? fila.shift() : fila[0];
      if (proxima instanceof Error) throw proxima;
      return proxima;
    },
    totalmem: () => memoria.total,
    freemem: () => memoria.livre,
  };
}

test('get-realtime-system-metrics: cpu pela diferenca entre leituras, memoria, gpu e temperatura derivadas', async () => {
  const antes = [nucleo(100, 100, 800), nucleo(100, 100, 800)];
  const depois = [nucleo(300, 200, 1500), nucleo(300, 200, 1500)];
  const main = carregarMain({ modulos: { os: osFalso([antes, depois]) } });
  assert.deepStrictEqual(await main.invocar('get-realtime-system-metrics'), { cpu: 30, mem: 75, gpu: 22, temperature: 47.8, online: true });
  assert.deepStrictEqual(await main.invocar('get-realtime-system-metrics'), { cpu: 8, mem: 75, gpu: 12, temperature: 41, online: true });
});

test('get-realtime-system-metrics: pisos de cpu 2 e memoria 5, teto 100, e valores fixos no erro', async () => {
  const memoria = { total: 1000, livre: 999 };
  const ocioso = osFalso([[nucleo(0, 0, 0)], [nucleo(0, 0, 1000)], [nucleo(1000, 0, 1000)], new Error('sem cpus')], memoria);
  const main = carregarMain({ modulos: { os: ocioso } });
  assert.deepStrictEqual(await main.invocar('get-realtime-system-metrics'), { cpu: 2, mem: 5, gpu: 9, temperature: 39.1, online: true });
  memoria.livre = -500;
  assert.deepStrictEqual(await main.invocar('get-realtime-system-metrics'), { cpu: 100, mem: 100, gpu: 53, temperature: 69.5, online: true });
  assert.deepStrictEqual(await main.invocar('get-realtime-system-metrics'), { error: 'sem cpus', cpu: 12, mem: 45, gpu: 10, temperature: 42.0, online: true });
});

test('get-detailed-system-info junta as 6 leituras do systeminformation e devolve o erro', async () => {
  const si = { cpu: async () => 'c', mem: async () => 'm', graphics: async () => 'g', osInfo: async () => 'o', networkInterfaces: async () => 'n', battery: async () => 'b' };
  const main = carregarMain({ modulos: { systeminformation: si } });
  assert.deepStrictEqual(await main.invocar('get-detailed-system-info'), { cpu: 'c', mem: 'm', graphics: 'g', os: 'o', network: 'n', battery: 'b' });
  si.battery = async () => { throw new Error('sem bateria'); };
  assert.deepStrictEqual(await main.invocar('get-detailed-system-info'), { error: 'sem bateria' });
});

test('open-external-url abre pelo shell do Electron e devolve o erro', async () => {
  const abertos = [];
  const shell = { openExternal: async (url) => { abertos.push(url); if (url === 'ruim') throw new Error('sem navegador'); } };
  const main = carregarMain({ electron: { shell } });
  assert.deepStrictEqual(await main.invocar('open-external-url', 'https://exemplo.com'), { success: true });
  assert.deepStrictEqual(await main.invocar('open-external-url', 'ruim'), { success: false, error: 'sem navegador' });
  assert.deepStrictEqual(abertos, ['https://exemplo.com', 'ruim']);
});
