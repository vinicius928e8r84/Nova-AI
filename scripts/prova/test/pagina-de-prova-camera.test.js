'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'camera', 'pagina-de-prova.html'), 'utf8');
const SCRIPT = HTML.match(/<script>([\s\S]*)<\/script>/)[1];

function rodarAPagina({ consulta, quadrosAntesDeCair, semCamera = false }) {
  const eventos = [];
  const ouvintes = {};
  const enviados = [];
  const faixas = [];
  let quadrosDoCiclo = 0;
  const elemento = { textContent: '', style: {} };
  const video = {
    srcObject: null,
    style: {},
    videoWidth: 720,
    videoHeight: 1280,
    play: () => Promise.resolve(),
    requestVideoFrameCallback(chamada) {
      quadrosDoCiclo++;
      if (quadrosDoCiclo <= quadrosAntesDeCair) setTimeout(chamada, 5);
    },
  };
  const nova = () => {
    const faixa = {
      readyState: 'live',
      muted: false,
      parou: false,
      getSettings: () => ({ width: 640, height: 480 }),
      addEventListener() {},
      stop() {
        this.parou = true;
        this.readyState = 'ended';
      },
    };
    faixas.push(faixa);
    quadrosDoCiclo = 0;
    return { getVideoTracks: () => [faixa], getTracks: () => [faixa] };
  };
  const contexto = {
    URLSearchParams,
    Math,
    JSON,
    Date,
    Number,
    Promise,
    Error,
    setTimeout,
    clearTimeout,
    performance,
    location: { search: consulta },
    addEventListener: (tipo, ouvinte) => { (ouvintes[tipo] ||= []).push(ouvinte); },
    document: {
      getElementById: id => (id === 'v' ? video : elemento),
      addEventListener() {},
      body: { style: {} },
      createElement: () => ({ getContext: () => ({}) }),
    },
    navigator: {
      mediaDevices: { getUserMedia: async () => { if (semCamera) throw Object.assign(new Error('negado'), { name: 'NotAllowedError' }); return nova(); } },
      sendBeacon: (_, corpo) => enviados.push(JSON.parse(corpo)),
    },
  };
  vm.runInNewContext(SCRIPT, contexto);
  const tocar = (tipo, evento) => (ouvintes[tipo] || []).forEach(ouvinte => ouvinte(evento));
  return { enviados, faixas, eventos, tocar };
}

async function esperarAte(condicao, ms) {
  const limite = Date.now() + ms;
  while (Date.now() < limite && !condicao()) await new Promise(r => setTimeout(r, 10));
}

test('pagina de prova: camera que cai no meio do ciclo nao trava a pagina e o resultado sai', async () => {
  const pagina = rodarAPagina({ consulta: '?modo=ciclos&vezes=2&aberta=300&fechada=10&limite=60', quadrosAntesDeCair: 3 });
  await esperarAte(() => pagina.enviados.length > 0, 3000);
  assert.equal(pagina.enviados.length, 1);
  const tipos = pagina.enviados[0].eventos.map(e => e.tipo);
  assert.equal(tipos.filter(t => t === 'sem-quadro').length, 2);
  assert.equal(tipos.filter(t => t === 'ciclo').length, 2);
  assert.equal(tipos.at(-1), 'fim');
  assert.ok(pagina.faixas.every(f => f.parou));
});

test('pagina de prova: ciclo sem queda conta os quadros e para a faixa', async () => {
  const pagina = rodarAPagina({ consulta: '?modo=ciclos&vezes=1&aberta=100&fechada=10&limite=60', quadrosAntesDeCair: 1e9 });
  await esperarAte(() => pagina.enviados.length > 0, 3000);
  const eventos = pagina.enviados[0].eventos;
  assert.equal(eventos.filter(e => e.tipo === 'sem-quadro').length, 0);
  const ciclo = eventos.find(e => e.tipo === 'ciclo');
  assert.ok(ciclo.fps > 0);
  assert.ok(pagina.faixas.every(f => f.parou));
});

function doisToques(pagina) {
  pagina.tocar('pointerdown', { timeStamp: 1000.4, clientX: 207, clientY: 300 });
  pagina.tocar('pointerup', { timeStamp: 1091.6, clientX: 211, clientY: 297 });
  pagina.tocar('pointerdown', { timeStamp: 2340.2, clientX: 207, clientY: 650 });
  pagina.tocar('pointerup', { timeStamp: 2463.9, clientX: 205, clientY: 656 });
}

test('pagina de prova, modo toques: mede inicio, fim e deslocamento de cada toque e manda depois do segundo', async () => {
  const pagina = rodarAPagina({ consulta: '?modo=toques&limite=60', quadrosAntesDeCair: 1e9 });
  await esperarAte(() => pagina.faixas.length > 0, 1000);
  await new Promise(r => setTimeout(r, 50));
  doisToques(pagina);
  await esperarAte(() => pagina.enviados.length > 0, 3000);
  const eventos = pagina.enviados[0].eventos;
  assert.deepEqual(eventos.filter(e => e.tipo === 'toque').map(({ t, ...resto }) => resto), [
    { tipo: 'toque', inicio: 1000, fim: 1092, x: 207, y: 300, dx: 4, dy: -3 },
    { tipo: 'toque', inicio: 2340, fim: 2464, x: 207, y: 650, dx: -2, dy: 6 },
  ]);
  assert.deepEqual(eventos.map(e => e.tipo).filter(t => t !== 'toque'), ['camera-pronta', 'foto', 'fim']);
  const { largura, altura } = eventos.find(e => e.tipo === 'foto');
  assert.deepEqual([largura, altura], [720, 1280]);
  assert.ok(pagina.faixas.every(f => f.parou));
});

test('pagina de prova, modo toques: sem a camera os toques ainda sao medidos e o erro vai junto', async () => {
  const pagina = rodarAPagina({ consulta: '?modo=toques&limite=60', quadrosAntesDeCair: 1e9, semCamera: true });
  await new Promise(r => setTimeout(r, 20));
  doisToques(pagina);
  await esperarAte(() => pagina.enviados.length > 0, 3000);
  const tipos = pagina.enviados[0].eventos.map(e => e.tipo);
  assert.deepEqual(tipos, ['erro', 'toque', 'toque', 'fim']);
  assert.equal(pagina.enviados[0].eventos[0].nome, 'NotAllowedError');
});

test('pagina de prova, modo toques: subir o dedo sem ter descido nao vira toque', async () => {
  const pagina = rodarAPagina({ consulta: '?modo=toques&toques=1&limite=60', quadrosAntesDeCair: 1e9 });
  await new Promise(r => setTimeout(r, 20));
  pagina.tocar('pointerup', { timeStamp: 10, clientX: 1, clientY: 1 });
  pagina.tocar('pointerdown', { timeStamp: 20, clientX: 5, clientY: 5 });
  pagina.tocar('pointerup', { timeStamp: 100, clientX: 8, clientY: 5 });
  await esperarAte(() => pagina.enviados.length > 0, 3000);
  const toques = pagina.enviados[0].eventos.filter(e => e.tipo === 'toque');
  assert.deepEqual(toques.map(({ inicio, fim }) => [inicio, fim]), [[20, 100]]);
});

test('pagina de prova, modo toques: sem toque nenhum o resultado sai no fim do prazo', async () => {
  const pagina = rodarAPagina({ consulta: '?modo=toques&segundos=0.05&limite=60', quadrosAntesDeCair: 1e9 });
  await esperarAte(() => pagina.enviados.length > 0, 3000);
  assert.deepEqual(pagina.enviados[0].eventos.map(e => e.tipo), ['camera-pronta', 'foto', 'fim']);
});
