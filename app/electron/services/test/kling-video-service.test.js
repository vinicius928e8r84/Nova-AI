'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const { encenar } = require('./kling-video-service.palco');
const { cenas } = require('./kling-video-service.cenas');
const esperado = require('./kling-video-service.esperado.json');

const MODULO = path.resolve(__dirname, '../kling-video-service.js');

test('toda cena tem registro esperado', () => {
  assert.deepStrictEqual(Object.keys(cenas), Object.keys(esperado));
});

for (const [nome, cena] of Object.entries(cenas)) {
  test(`kling-video-service: ${nome}`, async () => {
    assert.deepStrictEqual(await encenar(MODULO, cena), esperado[nome]);
  });
}

test('o que chega à tela de Criar vídeo com IA (progresso, resultado e erro) diz Encenario e nunca o nome Nova', () => {
  const naTela = Object.values(esperado).flat().filter((linha) => /^(?:progresso|resultado|falha) /.test(linha));
  for (const trecho of ['Encenario Motion Engine', 'Preparando a IA do Encenario (Veo)', 'Veo do Encenario', 'Configure no Encenario Studio', 'A IA do Encenario não devolveu vídeo']) {
    assert.ok(naTela.some((linha) => linha.includes(trecho)), trecho);
  }
  assert.deepStrictEqual(naTela.filter((linha) => /\bNova\b/.test(linha)), []);
});
