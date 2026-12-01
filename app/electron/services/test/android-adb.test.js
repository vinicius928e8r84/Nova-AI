'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const chamadas = [];
const carregarOriginal = Module._load;
Module._load = function (pedido, ...resto) {
  if (pedido !== 'child_process') return carregarOriginal.call(this, pedido, ...resto);
  return {
    exec: (comando, ...argumentos) => {
      const retorno = argumentos.pop();
      chamadas.push([comando, argumentos[0]]);
      retorno(null, 'List of devices attached\nabc123\tdevice model:Pixel_7\n', '');
    },
  };
};
const adb = require('../android-adb');
Module._load = carregarOriginal;

test.beforeEach(() => { chamadas.length = 0; });

test('listar aparelhos roda o adb sem abrir janela no Windows e lê a saída', async () => {
  const aparelhos = await adb.listarAparelhosAdb(process.execPath);
  assert.deepEqual(chamadas, [[`"${process.execPath}" devices -l`, { windowsHide: true }]]);
  assert.deepEqual(aparelhos, [{ id: 'abc123', status: 'device', name: 'Pixel 7', type: 'usb' }]);
});

test('executar comando roda sem abrir janela no Windows', async () => {
  const resultado = await adb.executarComando('adb shell ls');
  assert.deepEqual(chamadas, [['adb shell ls', { windowsHide: true }]]);
  assert.equal(resultado.erro, null);
});

test('executar comando com limite mantém o limite e não abre janela no Windows', async () => {
  await adb.executarComandoComLimite('adb push a b', 1500);
  assert.deepEqual(chamadas, [['adb push a b', { timeout: 1500, windowsHide: true }]]);
});
