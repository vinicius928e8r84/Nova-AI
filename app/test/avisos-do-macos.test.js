'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const pacoteDoApp = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
const AVISOS_DE_PERMISSAO = ['NSCameraUsageDescription', 'NSMicrophoneUsageDescription', 'NSAppleEventsUsageDescription'];
const TOM_DE_ASSISTENTE = /\bNova\b|assistente|assistant|\bvoz\b|voice|grava[çc][ãa]o de tela/i;

for (const chave of AVISOS_DE_PERMISSAO) {
  test(`o aviso ${chave} do macOS diz Encenario e não fala de voz, assistente nem gravação de tela`, () => {
    const aviso = pacoteDoApp.build.mac.extendInfo[chave];
    assert.match(aviso, /^O Encenario /);
    assert.doesNotMatch(aviso, TOM_DE_ASSISTENTE);
  });
}

test('a description do pacote diz Encenario, sem o tom de assistente', () => {
  assert.match(pacoteDoApp.description, /^Encenario\b/);
  assert.doesNotMatch(pacoteDoApp.description, TOM_DE_ASSISTENTE);
});
