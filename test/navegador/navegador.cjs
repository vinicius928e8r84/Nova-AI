'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const servicos = path.join(__dirname, '../../app/electron/services');
const macNativePath = path.join(servicos, 'mac-native.js');

function criarExecutavel(raiz, ...partes) {
  const arquivo = path.join(raiz, ...partes);
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, '');
  return arquivo;
}

function restaurarVariavel(nome, valor) {
  if (valor === undefined) delete process.env[nome]; else process.env[nome] = valor;
}

function carregar({ resources, userData, home }) {
  const originalLoad = Module._load;
  const originalHome = process.env.HOME;
  const originalPerfil = process.env.USERPROFILE;
  const originalExists = fs.existsSync;
  const base = path.dirname(home);
  fs.existsSync = (p) => String(p).startsWith(base) && originalExists(p);
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  process.resourcesPath = resources;
  Module._load = function (pedido, ...resto) {
    if (pedido === 'playwright') throw new Error('sem playwright no teste');
    if (pedido === 'electron') return { app: { getPath: () => userData } };
    return originalLoad.call(this, pedido, ...resto);
  };
  delete require.cache[macNativePath];
  const modulo = require(macNativePath);
  return { modulo, restaurar() { fs.existsSync = originalExists; Module._load = originalLoad; restaurarVariavel('HOME', originalHome); restaurarVariavel('USERPROFILE', originalPerfil); delete process.resourcesPath; delete require.cache[macNativePath]; } };
}

test('navegador embutido em resources/browsers/<nome>/<App>.app', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-'));
  const esperado = criarExecutavel(base, 'res', 'browsers', 'brave', 'Brave Browser.app', 'Contents', 'MacOS', 'Brave Browser');
  const { modulo, restaurar } = carregar({ resources: path.join(base, 'res'), userData: path.join(base, 'ud'), home: path.join(base, 'home') });
  try { assert.strictEqual(modulo.browser('brave'), esperado); } finally { restaurar(); }
});

test('userData/browsers nao vale para fazenda nem CAM spoof, como no Windows', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-'));
  const esperado = criarExecutavel(base, 'ud', 'browsers', 'firefox', 'Firefox.app', 'Contents', 'MacOS', 'firefox');
  const { modulo, restaurar } = carregar({ resources: path.join(base, 'res'), userData: path.join(base, 'ud'), home: path.join(base, 'home') });
  try { assert.strictEqual(modulo.browser('firefox'), null); assert.ok(fs.existsSync(esperado)); } finally { restaurar(); }
});

test('edge embutido e sem nada devolve null', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-'));
  const { modulo, restaurar } = carregar({ resources: path.join(base, 'res'), userData: path.join(base, 'ud'), home: path.join(base, 'home') });
  try {
    assert.strictEqual(modulo.browser('vivaldi'), null);
    const esperado = criarExecutavel(base, 'res', 'browsers', 'edge', 'Microsoft Edge.app', 'Contents', 'MacOS', 'Microsoft Edge');
    assert.strictEqual(modulo.browser('edge'), esperado);
  } finally { restaurar(); }
});
