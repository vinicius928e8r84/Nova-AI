'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'camera', 'pagina-de-prova.html'), 'utf8');
const SCRIPT = HTML.match(/<script>([\s\S]*)<\/script>/)[1];

function rodarAPagina({ consulta, quadrosAntesDeCair }) {
  const eventos = [];
  const enviados = [];
  const faixas = [];
  let quadrosDoCiclo = 0;
  const elemento = { textContent: '', style: {} };
  const video = {
    srcObject: null,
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
    document: {
      getElementById: id => (id === 'v' ? video : elemento),
      addEventListener() {},
      body: { style: {} },
      createElement: () => ({ getContext: () => ({}) }),
    },
    navigator: {
      mediaDevices: { getUserMedia: async () => nova() },
      sendBeacon: (_, corpo) => enviados.push(JSON.parse(corpo)),
    },
  };
  vm.runInNewContext(SCRIPT, contexto);
  return { enviados, faixas, eventos };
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
