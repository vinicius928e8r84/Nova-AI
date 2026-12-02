'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { conferir, doApp, esperar, executar, naoDeu, prepararOAmbiente, terminar } = require('./comum');

const ENDERECO = 'rtmp://127.0.0.1:11935/live';
const CHAVE = 'cena';
const PEDIDO = { target: 'rtmp', url: ENDERECO, key: CHAVE, dropMs: 700, pframeDropMs: 900, dyn: false, bitrate: 2500, audio: 128, width: 320, height: 240, fps: 15, retryDelaySec: 1, maxRetries: 2 };
const TIPO_DO_AUDIO = 8;
const TIPO_DO_VIDEO = 9;

function gerarFlv(pasta) {
  const arquivo = path.join(pasta, 'cena.flv');
  const argumentos = ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-profile:v', 'baseline', '-g', '15', '-c:a', 'aac', '-b:a', '128k', '-f', 'flv', arquivo];
  return executar(doApp('tool-paths').ffmpeg(), argumentos, 60000).codigo === 0 ? arquivo : null;
}

function lerAsEtiquetas(bytes) {
  const etiquetas = [];
  let posicao = 13;
  while (posicao + 11 <= bytes.length) {
    const tamanho = bytes.readUIntBE(posicao + 1, 3);
    const instante = bytes.readUIntBE(posicao + 4, 3) + bytes[posicao + 7] * 16777216;
    etiquetas.push({ tipo: bytes[posicao], instante, corpo: bytes.subarray(posicao + 11, posicao + 11 + tamanho) });
    posicao += 11 + tamanho + 4;
  }
  return etiquetas;
}

function entregarOVideo(servico, etiqueta) {
  const [cabecalho, tipoDoPacote] = [etiqueta.corpo[0], etiqueta.corpo[1]];
  const dados = etiqueta.corpo.subarray(5);
  if (tipoDoPacote === 0) return servico.setAvcC(dados);
  const composicao = etiqueta.corpo.readIntBE(2, 3);
  return servico.packet({ data: dados, ptsUs: (etiqueta.instante + composicao) * 1000, key: cabecalho >> 4 === 1 });
}

function entregarOAudio(servico, etiqueta) {
  const dados = etiqueta.corpo.subarray(2);
  if (etiqueta.corpo[1] === 0) return servico.setAsc(dados);
  return servico.audioPacket({ data: dados, ptsUs: etiqueta.instante * 1000 });
}

async function reproduzir(servico, etiquetas) {
  const inicio = Date.now();
  for (const etiqueta of etiquetas) {
    const atraso = etiqueta.instante - (Date.now() - inicio);
    if (atraso > 0) await esperar(atraso);
    if (etiqueta.tipo === TIPO_DO_VIDEO) entregarOVideo(servico, etiqueta);
    if (etiqueta.tipo === TIPO_DO_AUDIO) entregarOAudio(servico, etiqueta);
  }
}

function lerDoServidor() {
  return new Promise(resolve => {
    const argumentos = ['-t', '3', '-i', `${ENDERECO}/${CHAVE}`, '-f', 'null', '-'];
    execFile(doApp('tool-paths').ffmpeg(), argumentos, { timeout: 10000, windowsHide: true }, (erro, saida, textoDeErro) => resolve(String(textoDeErro)));
  });
}

async function esperarOAoVivo(estados) {
  for (let tentativa = 0; tentativa < 30; tentativa++) {
    if (estados.includes('AO VIVO')) return true;
    await esperar(300);
  }
  return false;
}

async function transmitir(pasta, etiquetas) {
  const { CamLiveService } = doApp('cam-live-service');
  const estados = [];
  const servico = new CamLiveService({ send: (canal, carga) => estados.push(carga.status), studioFile: path.join(pasta, 'estudio.json'), logFile: path.join(pasta, 'camlive.log') });
  await servico.start(PEDIDO);
  const aoVivo = await esperarOAoVivo(estados);
  conferir('o CAM LIVE conecta no servidor RTMP local do app', aoVivo, `estados: ${[...new Set(estados)].join(' > ')}`);
  if (!aoVivo) return servico.stop();
  const leitura = esperar(500).then(lerDoServidor);
  await reproduzir(servico, etiquetas);
  const lido = await leitura;
  conferir('o servidor local entrega o vídeo H.264 da cena', /Video: h264/.test(lido), (lido.match(/Video: h264[^\n]{0,60}/) || [`sem vídeo: ${lido.replace(/\s+/g, ' ').slice(-160)}`])[0]);
  conferir('o servidor local entrega o áudio AAC da cena', /Audio: aac/.test(lido), (lido.match(/Audio: aac[^\n]{0,60}/) || ['sem áudio'])[0]);
  return servico.stop();
}

async function provarOAudio() {
  const pasta = path.dirname(prepararOAmbiente('audio-rtmp'));
  const flv = gerarFlv(pasta);
  if (!flv) return naoDeu('áudio por RTMP', 'o ffmpeg não gerou a cena de teste');
  const servidor = doApp('rtmp-server');
  servidor.startRtmpServer();
  try {
    await transmitir(pasta, lerAsEtiquetas(fs.readFileSync(flv)));
  } finally {
    servidor.stopRtmpServer();
  }
}

terminar(provarOAudio);
