'use strict';

const net = require('net');
const path = require('path');

const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const { CamLiveService } = require(path.join(raiz, 'app/electron/services/cam-live-service.js'));
const configuracao = { key: 'k', bitrate: 2500, dropMs: 700, pframeDropMs: 900, maxRetries: 0, retryDelaySec: 1 };
const ESPERA_MS = 3500;
const ESPERADAS = 3;

const estatisticas = [];
const servico = new CamLiveService({
  send: (canal) => { if (canal === 'camlive:stats') estatisticas.push(Date.now()); },
  studioFile: null,
  logFile: null,
});

const mudo = net.createServer(() => {});
mudo.listen(0, '127.0.0.1', async () => {
  await servico.start({ ...configuracao, url: 'http://endereco-invalido' });
  const intervaloLigado = Boolean(servico.statsTimer);
  console.log(`depois da partida inválida: output = ${servico.output} | statsTimer ligado = ${intervaloLigado}`);
  await servico.start({ ...configuracao, url: `rtmp://127.0.0.1:${mudo.address().port}/live` });
  const inicio = estatisticas.length;
  setTimeout(async () => {
    const recebidas = estatisticas.length - inicio;
    console.log(`camlive:stats em 3,5 s: ${recebidas} (o esperado é ${ESPERADAS})`);
    await servico.stop();
    mudo.close();
    process.exit(!intervaloLigado && recebidas === ESPERADAS ? 0 : 1);
  }, ESPERA_MS);
});
