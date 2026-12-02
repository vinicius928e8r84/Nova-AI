'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { acharOZipBaixado, garantirOElectronExtraido } = require('../roteiros/464/instalacao-limpa');

const comPastaTemporaria = (corpo) => () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-roteiro-464-'));
  try {
    corpo(pasta);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
};

test('acharOZipBaixado acha o zip da versão em qualquer subpasta do cache do electron', comPastaTemporaria((pasta) => {
  const zip = path.join(pasta, 'abc123', 'electron-v34.5.8-darwin-arm64.zip');
  fs.mkdirSync(path.dirname(zip));
  fs.writeFileSync(zip, '');
  fs.mkdirSync(path.join(pasta, 'outra'));
  assert.strictEqual(acharOZipBaixado(pasta, 'electron-v34.5.8-darwin-arm64.zip'), zip);
  assert.strictEqual(acharOZipBaixado(pasta, 'electron-v35.0.0-darwin-arm64.zip'), null);
}));

test('acharOZipBaixado devolve null quando o cache do electron não existe', comPastaTemporaria((pasta) => {
  assert.strictEqual(acharOZipBaixado(path.join(pasta, 'sem-cache'), 'electron-v34.5.8-darwin-arm64.zip'), null);
}));

test('garantirOElectronExtraido aceita o electron com path.txt em qualquer plataforma', comPastaTemporaria((pasta) => {
  fs.mkdirSync(path.join(pasta, 'electron'));
  fs.writeFileSync(path.join(pasta, 'electron', 'path.txt'), 'electron');
  assert.doesNotThrow(() => garantirOElectronExtraido(pasta, 'win32'));
  assert.doesNotThrow(() => garantirOElectronExtraido(pasta, 'darwin'));
}));

test('garantirOElectronExtraido falha fora do Mac quando o path.txt falta', comPastaTemporaria((pasta) => {
  fs.mkdirSync(path.join(pasta, 'electron'));
  assert.throws(() => garantirOElectronExtraido(pasta, 'win32'), /o electron não foi extraído/);
}));
