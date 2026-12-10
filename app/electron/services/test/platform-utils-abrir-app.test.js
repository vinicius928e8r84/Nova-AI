'use strict';
const test = require('node:test');
const assert = require('node:assert');
const childProcess = require('child_process');
const path = require('path');

const caminhoDoMacNative = path.join(__dirname, '..', 'mac-native.js');

function comExecFileFalso(funcao) {
  const original = childProcess.execFile;
  const chamadas = [];
  childProcess.execFile = (arquivo, args, opcoes, retorno) => { chamadas.push([arquivo, args]); retorno(null, 'ok\n'); };
  delete require.cache[caminhoDoMacNative];
  return Promise.resolve().then(() => funcao(chamadas)).finally(() => {
    childProcess.execFile = original;
    delete require.cache[caminhoDoMacNative];
  });
}

test('macOpenApplication abre o app pelo /usr/bin/open com o mac-native de verdade', () => comExecFileFalso(async (chamadas) => {
  const { macOpenApplication } = require('../platform-utils');
  assert.strictEqual(await macOpenApplication('Calculadora'), 'open -a Calculadora');
  assert.strictEqual(await macOpenApplication('settings'), 'open x-apple.systempreferences:');
  assert.deepStrictEqual(chamadas, [
    ['/usr/bin/open', ['-a', 'Calculadora']],
    ['/usr/bin/open', ['x-apple.systempreferences:']],
  ]);
}));
