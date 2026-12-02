'use strict';

const fs = require('fs');
const path = require('path');
const { conferir, doApp, executar } = require('./comum');
const { abrirAbaNova, avaliar, esperarPor } = require('./chrome-celular');

const PROCEDER_NO_AVISO = 'document.getElementById("details-button").click(); document.getElementById("proceed-link").click(); "aceito"';
const LER_O_QUADRO = 'document.getElementById("streamImg").naturalWidth';
const LER_O_VIDEO = 'JSON.stringify({ pronto: document.getElementById("spoofVideo").readyState, tempo: document.getElementById("spoofVideo").currentTime })';

const ffmpeg = () => doApp('tool-paths').ffmpeg();

async function abrirNaPonte(contexto, { caminho, elemento }) {
  const { adb, ip, porta, depurador } = contexto;
  const aba = await abrirAbaNova(adb, depurador, { endereco: `https://${ip}:${porta}${caminho}`, trecho: caminho });
  if (!aba) return null;
  const aviso = await avaliar(aba, 'Boolean(document.getElementById("details-button"))');
  if (aviso.value === true) await avaliar(aba, PROCEDER_NO_AVISO);
  const pronta = await esperarPor(async () => (await avaliar(aba, `Boolean(document.getElementById("${elemento}"))`)).value === true, 15000);
  return pronta ? aba : null;
}

function gerarQuadroJpeg(pasta) {
  const arquivo = path.join(pasta, 'quadro.jpg');
  executar(ffmpeg(), ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240', '-frames:v', '1', arquivo]);
  return `data:image/jpeg;base64,${fs.readFileSync(arquivo).toString('base64')}`;
}

async function provarOPcCam(contexto, pasta) {
  const { ponte } = contexto;
  const aba = await abrirNaPonte(contexto, { caminho: '/pc-cam', elemento: 'streamImg' });
  if (!aba) return conferir('a página /pc-cam abre no celular e mostra o quadro empurrado pelo Nova', false, 'a página /pc-cam não abriu no Chrome do celular');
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
  const aba = await abrirNaPonte(contexto, { caminho: '/spoof-cam', elemento: 'spoofVideo' });
  if (!aba) return conferir('a página /spoof-cam toca o vídeo falso no celular', false, 'a página /spoof-cam não abriu no Chrome do celular');
  const tocando = await esperarPor(async () => {
    const lido = JSON.parse((await avaliar(aba, LER_O_VIDEO)).value || '{}');
    return lido.pronto >= 2 && lido.tempo > 0;
  }, 15000);
  conferir('a página /spoof-cam toca o vídeo falso no celular', Boolean(tocando), `clientes de spoof ${(await ponte.getStatus()).spoofClientsCount}`);
}

module.exports = { provarOPcCam, provarOSpoofCam };
