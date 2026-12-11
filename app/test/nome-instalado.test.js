'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const pacoteDoApp = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
const VERSAO = '1.2.3';

const preencher = (modelo, valores) => modelo.replace(/\$\{(\w+)\}/g, (_, chave) => valores[chave]);

test('o build das duas plataformas dá o nome Encenario ao app, dentro de build e sem productName no topo', () => {
  assert.strictEqual(pacoteDoApp.build.productName, 'Encenario');
  assert.strictEqual(Object.hasOwn(pacoteDoApp, 'productName'), false);
});

test('o dist:mac não troca o nome do produto pela linha de comando, então o Mac gera Encenario.app', () => {
  assert.doesNotMatch(pacoteDoApp.scripts['dist:mac'], /productName/);
});

test('o instalador do Windows se chama Encenario-Setup-<versão>.exe', () => {
  const nome = preencher(pacoteDoApp.build.win.artifactName, { productName: pacoteDoApp.build.productName, version: VERSAO, ext: 'exe' });
  assert.strictEqual(nome, 'Encenario-Setup-1.2.3.exe');
});

test('o pacote do Mac se chama Encenario-AppleSilicon-<versão>', () => {
  const nome = preencher(pacoteDoApp.build.mac.artifactName, { version: VERSAO, ext: 'zip' });
  assert.strictEqual(nome, 'Encenario-AppleSilicon-1.2.3.zip');
});
