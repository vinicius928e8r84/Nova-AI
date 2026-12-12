'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PONTE_PRONTA = JSON.stringify({ version: '0.1-46', hooksReady: true, enabled: false });

function emPastaDeDadosTemporaria(t) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'roteiro-452-'));
  const anteriores = { dados: process.env.NOVA_USER_DATA, fumaca: process.env.NOVA_SMOKE_TEST };
  process.env.NOVA_USER_DATA = pasta;
  process.env.NOVA_SMOKE_TEST = '1';
  t.after(() => {
    for (const [chave, valor] of [['NOVA_USER_DATA', anteriores.dados], ['NOVA_SMOKE_TEST', anteriores.fumaca]]) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
    fs.rmSync(pasta, { recursive: true, force: true });
  });
}

test('a câmera do roteiro vem com o CAM LIVE do app, e desligar a injeção grava observe sem recusar', async (t) => {
  emPastaDeDadosTemporaria(t);
  const { montarOServico } = require('../roteiros/452/aparelho');
  const { camLive, camera } = montarOServico();
  assert.strictEqual(camera.camLive(), camLive);
  const comandos = [];
  camera.ssh = async (comando) => {
    comandos.push(comando);
    return comando.startsWith('cat ') ? PONTE_PRONTA : '';
  };
  const desligada = await camera.setCameraInjection(false);
  assert.strictEqual(desligada.success, true, desligada.error);
  assert.match(comandos.at(-1), /"mode":"observe"/);
  assert.deepStrictEqual(await camLive.stop(), { ok: true });
});
