'use strict';

const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawnSync } = require('child_process');

const configuracao = { key: 'k', bitrate: 2500, dropMs: 700, pframeDropMs: 900, maxRetries: 0, retryDelaySec: 1 };
const ESPERA_MS = 3500;
const SERVICO = 'app/electron/services/cam-live-service.js';

function rodarACena(raiz) {
  const { CamLiveService } = require(path.join(raiz, SERVICO));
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
    await servico.start({ ...configuracao, url: `rtmp://127.0.0.1:${mudo.address().port}/live` });
    const inicio = estatisticas.length;
    setTimeout(() => {
      process.stdout.write(JSON.stringify({ intervaloLigado, recebidas: estatisticas.length - inicio }), () => process.exit(0));
    }, ESPERA_MS);
  });
}

function cenaNoCheckout(raiz) {
  const filho = spawnSync(process.execPath, [__filename, '--cena', raiz], { encoding: 'utf8', timeout: 30000 });
  if (filho.status !== 0) throw new Error(`a cena em ${raiz} saiu com ${filho.status}: ${filho.stderr}`);
  return JSON.parse(filho.stdout);
}

function descrever(lado, raiz, cena) {
  console.log(`${lado} (${raiz}): depois da partida inválida statsTimer ligado = ${cena.intervaloLigado} | camlive:stats em 3,5 s: ${cena.recebidas}`);
}

function comparar() {
  const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
  const raizDaMain = path.join(path.dirname(raizDoHead), 'main');
  const head = cenaNoCheckout(raizDoHead);
  descrever('head', raizDoHead, head);
  const headConsertado = !head.intervaloLigado && head.recebidas === 3;
  if (!fs.existsSync(path.join(raizDaMain, SERVICO))) {
    console.log(`main: sem checkout em ${raizDaMain}; só o head foi conferido`);
    return headConsertado;
  }
  const main = cenaNoCheckout(raizDaMain);
  descrever('main', raizDaMain, main);
  return headConsertado && main.intervaloLigado && main.recebidas === 6;
}

if (process.argv[2] === '--cena') rodarACena(process.argv[3]);
else process.exit(comparar() ? 0 : 1);
