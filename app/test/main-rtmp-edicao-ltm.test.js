'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const { carregarMain } = require('./ajuda/carregar-main');

function rtmpFalso() {
  const rtmp = { chamadas: [], falhar: null };
  for (const metodo of ['startBroadcast', 'stopBroadcast']) {
    rtmp[metodo] = async () => {
      rtmp.chamadas.push(metodo);
      if (rtmp.falhar === metodo) throw new Error(`${metodo} quebrou`);
    };
  }
  rtmp.receiveVideoChunk = (pedaco) => rtmp.chamadas.push(['receiveVideoChunk', pedaco]);
  rtmp.startRtmpServer = () => rtmp.chamadas.push('startRtmpServer');
  return rtmp;
}

test('main.js registra 103 canais handle e 5 on, e os de rtmp e license', () => {
  const main = carregarMain();
  assert.strictEqual(main.canais.handle.size, 103);
  assert.strictEqual(main.canais.on.size, 5);
  for (const canal of ['rtmp:start-broadcast', 'rtmp:stop-broadcast', 'license:get-status', 'license:verify', 'license:save']) {
    assert.ok(main.canais.handle.has(canal), canal);
  }
  assert.ok(main.canais.on.has('rtmp:video-chunk'));
});

test('rtmp:start-broadcast e rtmp:stop-broadcast: sucesso e erro com a mensagem', async () => {
  const rtmp = rtmpFalso();
  const main = carregarMain({ modulos: { './services/rtmp-server': rtmp } });
  rtmp.chamadas.length = 0;
  assert.deepStrictEqual(await main.invocar('rtmp:start-broadcast'), { success: true });
  assert.deepStrictEqual(await main.invocar('rtmp:stop-broadcast'), { success: true });
  rtmp.falhar = 'startBroadcast';
  assert.deepStrictEqual(await main.invocar('rtmp:start-broadcast'), { success: false, error: 'startBroadcast quebrou' });
  rtmp.falhar = 'stopBroadcast';
  assert.deepStrictEqual(await main.invocar('rtmp:stop-broadcast'), { success: false, error: 'stopBroadcast quebrou' });
  assert.deepStrictEqual(rtmp.chamadas, ['startBroadcast', 'stopBroadcast', 'startBroadcast', 'stopBroadcast']);
});

test('rtmp:video-chunk repassa o mesmo buffer ao servidor RTMP e nao responde', () => {
  const rtmp = rtmpFalso();
  const main = carregarMain({ modulos: { './services/rtmp-server': rtmp } });
  rtmp.chamadas.length = 0;
  const pedaco = Buffer.from([1, 2, 3]);
  const evento = main.emitir('rtmp:video-chunk', pedaco);
  assert.strictEqual(rtmp.chamadas.length, 1);
  assert.strictEqual(rtmp.chamadas[0][0], 'receiveVideoChunk');
  assert.strictEqual(rtmp.chamadas[0][1], pedaco);
  assert.strictEqual(evento.returnValue, undefined);
});

test('license:*: edicao local pro ativa, sem chave, sem servico de licenca', async () => {
  const main = carregarMain();
  const status = { plan: 'pro', status: 'active', edition: 'mac-local', activationRequired: false };
  assert.deepStrictEqual(await main.invocar('license:get-status'), status);
  assert.deepStrictEqual(await main.invocar('license:verify', { key: 'qualquer' }), { success: true, ...status });
  assert.strictEqual(await main.invocar('license:save', { key: 'qualquer' }), true);
  assert.deepStrictEqual(fs.readdirSync(main.pasta('userData')), []);
});
