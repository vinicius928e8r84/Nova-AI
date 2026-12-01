'use strict';

const fs = require('fs');
const path = require('path');
const { conferir, doApp, esperar, executar } = require('./comum');
const { abaDoEndereco, abrirNoChrome, avaliar, esperarPor } = require('./chrome-celular');

const PROCEDER_NO_AVISO = 'document.getElementById("details-button").click(); document.getElementById("proceed-link").click(); "aceito"';
const LER_O_QUADRO = 'document.getElementById("streamImg").naturalWidth';
const LER_O_VIDEO = 'JSON.stringify({ pronto: document.getElementById("spoofVideo").readyState, tempo: document.getElementById("spoofVideo").currentTime })';

const ffmpeg = () => doApp('tool-paths').ffmpeg();

async function abrirNaPonte(contexto, caminho) {
  const { adb, ip, porta, depurador } = contexto;
  abrirNoChrome(adb, `https://${ip}:${porta}${caminho}`);
  const aba = await abaDoEndereco(depurador, caminho);
  const aviso = await avaliar(aba, 'Boolean(document.getElementById("details-button"))');
  if (aviso.value === true) await avaliar(aba, PROCEDER_NO_AVISO);
  await esperar(2500);
  return aba;
}

function gerarQuadroJpeg(pasta) {
  const arquivo = path.join(pasta, 'quadro.jpg');
  executar(ffmpeg(), ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240', '-frames:v', '1', arquivo]);
  return `data:image/jpeg;base64,${fs.readFileSync(arquivo).toString('base64')}`;
}

async function provarOPcCam(contexto, pasta) {
  const { ponte } = contexto;
  const aba = await abrirNaPonte(contexto, '/pc-cam');
  const espectadores = await esperarPor(async () => (await ponte.getStatus()).viewersCount >= 1, 10000);
  const quadro = gerarQuadroJpeg(pasta);
  ponte.pushPcFrame(quadro);
  const largura = await esperarPor(async () => (await avaliar(aba, LER_O_QUADRO)).value > 0, 10000);
  conferir('a página /pc-cam abre no celular e mostra o quadro empurrado pelo Nova', Boolean(espectadores) && Boolean(largura), `espectadores ${(await ponte.getStatus()).viewersCount}, quadro desenhado: ${Boolean(largura)}`);
}

async function provarOSpoofCam(contexto, pasta) {
  const { ponte } = contexto;
  const video = path.join(pasta, 'spoof.mp4');
  executar(ffmpeg(), ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15', '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video], 60000);
  ponte.setSpoofVideo(video, { filename: 'spoof.mp4', size: fs.statSync(video).size, lastModified: Date.now() });
  const aba = await abrirNaPonte(contexto, '/spoof-cam');
  const tocando = await esperarPor(async () => {
    const lido = JSON.parse((await avaliar(aba, LER_O_VIDEO)).value || '{}');
    return lido.pronto >= 2 && lido.tempo > 0;
  }, 15000);
  conferir('a página /spoof-cam toca o vídeo falso no celular', Boolean(tocando), `clientes de spoof ${(await ponte.getStatus()).spoofClientsCount}`);
}

module.exports = { provarOPcCam, provarOSpoofCam };
