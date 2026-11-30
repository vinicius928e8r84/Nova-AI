'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { acharOAndroid, conferir, doApp, esperar, executar, filhosDoProcesso, montarOServico, naoDeu, prepararOAmbiente, terminar } = require('./comum');

const REGRA_DO_REVERSE = 'tcp:1935 tcp:11935';
const ENDERECO_DO_SERVIDOR = 'rtmp://127.0.0.1:11935/live/nova';
const PEDACO_EM_BYTES = 16384;
const PAUSA_ENTRE_PEDACOS_EM_MS = 60;
const RODADAS = 2;

const rtmp = () => doApp('rtmp-server');
const ffmpegDoApp = () => doApp('tool-paths').ffmpeg();

function gerarVideo(pasta) {
  const arquivo = path.join(pasta, 'cena.mkv');
  const argumentos = ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '4', '-c:v', 'libx264', '-c:a', 'aac', '-f', 'matroska', arquivo];
  const feito = executar(ffmpegDoApp(), argumentos, 60000);
  return feito.codigo === 0 ? arquivo : null;
}

function lerDoServidor() {
  return new Promise(resolve => {
    const argumentos = ['-t', '2', '-i', ENDERECO_DO_SERVIDOR, '-f', 'null', '-'];
    execFile(ffmpegDoApp(), argumentos, { timeout: 8000, windowsHide: true }, (erro, saida, textoDeErro) => resolve(String(textoDeErro)));
  });
}

async function enviarEmPedacos(arquivo) {
  const bytes = fs.readFileSync(arquivo);
  for (let inicio = 0; inicio < bytes.length; inicio += PEDACO_EM_BYTES) {
    rtmp().receiveVideoChunk(bytes.subarray(inicio, inicio + PEDACO_EM_BYTES));
    await esperar(PAUSA_ENTRE_PEDACOS_EM_MS);
  }
}

const regrasDoReverse = (celular, id) => executar(celular.adbPath, ['-s', id, 'reverse', '--list']).saida;

async function rodada(contexto, numero) {
  const { celular, aparelho, video } = contexto;
  await rtmp().startBroadcast(celular.adbPath);
  await esperar(2500);
  const filhos = filhosDoProcesso(process.pid, 'ffmpeg.exe');
  conferir(`rodada ${numero}: ligar sobe um ffmpeg de verdade`, filhos.length === 1, `pids ${filhos.join(', ')}`);
  const leitura = lerDoServidor();
  await enviarEmPedacos(video);
  const lido = await leitura;
  conferir(`rodada ${numero}: o servidor local entrega o vídeo transmitido`, /Video: h264/.test(lido), (lido.match(/Stream #0:\d.*Video[^\n]*/) || ['sem vídeo'])[0].slice(0, 90));
  conferir(`rodada ${numero}: o adb reverse foi feito pelo adb do app`, regrasDoReverse(celular, aparelho.id).includes(REGRA_DO_REVERSE), regrasDoReverse(celular, aparelho.id).trim());
  const antes = Date.now();
  await rtmp().stopBroadcast();
  await esperar(500);
  const sobras = filhosDoProcesso(process.pid, 'ffmpeg.exe');
  conferir(`rodada ${numero}: desligar não deixa ffmpeg aberto`, sobras.length === 0, `${sobras.length} sobra(s), parou em ${Date.now() - antes} ms`);
}

async function provarORtmp() {
  prepararOAmbiente('rtmp');
  const celular = montarOServico();
  await celular.ensureTools(false);
  const aparelho = await acharOAndroid(celular);
  const video = gerarVideo(path.dirname(process.env.NOVA_USER_DATA));
  if (!aparelho || !video) return naoDeu('rtmp', aparelho ? 'o ffmpeg não gerou o vídeo de teste' : 'sem Android ligado');
  const haviaRegra = regrasDoReverse(celular, aparelho.id).includes(REGRA_DO_REVERSE);
  rtmp().startRtmpServer();
  try {
    for (let numero = 1; numero <= RODADAS; numero++) await rodada({ celular, aparelho, video }, numero);
  } finally {
    rtmp().stopRtmpServer();
    if (!haviaRegra) executar(celular.adbPath, ['-s', aparelho.id, 'reverse', '--remove', 'tcp:1935']);
  }
}

terminar(provarORtmp);
