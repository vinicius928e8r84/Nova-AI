'use strict';

const test = require('node:test');
const assert = require('node:assert');
const net = require('net');
const { CamLiveService } = require('../cam-live-service');

const configuracao = { key: 'k', bitrate: 2500, dropMs: 700, pframeDropMs: 900, maxRetries: 0, retryDelaySec: 1 };

function servicoQueContaEstatisticas() {
  const estatisticas = [];
  const servico = new CamLiveService({
    send: (canal) => { if (canal === 'camlive:stats') estatisticas.push(Date.now()); },
    studioFile: null,
    logFile: null,
  });
  return { servico, estatisticas };
}

test('depois de uma partida com endereço inválido não sobra intervalo de estatísticas ligado', async () => {
  const { servico } = servicoQueContaEstatisticas();
  await servico.start({ ...configuracao, url: 'http://endereco-invalido' });
  assert.strictEqual(servico.output, null);
  assert.strictEqual(servico.statsTimer, null);
});

test('a partida válida depois de uma inválida manda uma estatística por segundo, não em dobro', async (t) => {
  const conexoes = [];
  const mudo = net.createServer((conexao) => conexoes.push(conexao));
  await new Promise((resolve) => mudo.listen(0, '127.0.0.1', resolve));
  const { servico, estatisticas } = servicoQueContaEstatisticas();
  t.after(async () => { conexoes.forEach((conexao) => conexao.destroy()); await servico.stop(); mudo.close(); });
  await servico.start({ ...configuracao, url: 'http://endereco-invalido' });
  await servico.start({ ...configuracao, url: `rtmp://127.0.0.1:${mudo.address().port}/live` });
  const inicio = estatisticas.length;
  await new Promise((resolve) => setTimeout(resolve, 3500));
  assert.strictEqual(estatisticas.length - inicio, 3);
});
