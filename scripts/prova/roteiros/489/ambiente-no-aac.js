'use strict';

const path = require('path');
const { spawn, spawnSync } = require('child_process');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const doApp = (nome) => require(path.join(RAIZ, 'app', 'electron', 'services', nome));
const { UsbMedia } = doApp('cam-live-iphone-midia');
const { iniciarCodificador } = doApp('cam-live-iphone-codificador');
const { enviarPcm } = doApp('cam-live-iphone-pcm');
const { AmbienteDaFonte } = doApp('cam-live-iphone-ambiente');

const TAXA_DA_FONTE = 48000;
const BLOCO_EM_AMOSTRAS = 1024;
const SEGUNDOS = 3;
const ESPERA_DO_CODIFICADOR_EM_MS = 1500;
const NIVEL_MINIMO = 0.001;
const NIVEL_MAXIMO = 0.02;
const NIVEL_DO_SILENCIO = 0.0002;
const CABECALHO_ADTS = 7;
const PERFIL_LC = 1;
const INDICE_DE_44100 = 4;

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

function cabecalhoAdts(tamanhoDaCarga) {
  const n = tamanhoDaCarga + CABECALHO_ADTS;
  return Buffer.from([255, 241, (PERFIL_LC << 6) | (INDICE_DE_44100 << 2), (1 << 6) | (n >> 11), (n >> 3) & 255, ((n & 7) << 5) | 31, 252]);
}

function criarServicoDeTeste(media, ambiente) {
  return {
    media, ambiente, running: true, generation: 0, sampleRate: TAXA_DA_FONTE, pcmBlocked: false, pcmWaiting: false, droppedPcm: 0, encoder: null, encoderError: '',
    spawnProcess: spawn, _updateSource() {}, _fail(erro) { throw erro; },
  };
}

async function codificarSilencio(ambiente) {
  const media = new UsbMedia();
  const pacotes = [];
  const guardar = media.audioPacket.bind(media);
  media.audioPacket = (dados) => { pacotes.push(Buffer.from(dados)); return guardar(dados); };
  const servico = criarServicoDeTeste(media, ambiente);
  await iniciarCodificador(servico, 0);
  const blocos = Math.floor((SEGUNDOS * TAXA_DA_FONTE) / BLOCO_EM_AMOSTRAS);
  for (let bloco = 0; bloco < blocos; bloco++) await enviarPcm(servico, { data: Buffer.alloc(BLOCO_EM_AMOSTRAS * 2), sampleRate: TAXA_DA_FONTE });
  await esperar(ESPERA_DO_CODIFICADOR_EM_MS);
  servico.encoder.kill();
  return Buffer.concat(pacotes.flatMap((pacote) => [cabecalhoAdts(pacote.length), pacote]));
}

function decodificar(adts) {
  const resultado = spawnSync(require(path.join(RAIZ, 'app', 'electron', 'services', 'tool-paths')).ffmpeg(), ['-nostdin', '-v', 'error', '-f', 'aac', '-i', 'pipe:0', '-f', 's16le', '-ac', '1', '-ar', '44100', 'pipe:1'], { input: adts, maxBuffer: 64 * 1024 * 1024 });
  if (resultado.status !== 0) throw new Error(`ffmpeg não decodificou o AAC: ${String(resultado.stderr).slice(0, 200)}`);
  return resultado.stdout;
}

function nivelMedio(pcm) {
  const util = pcm.subarray(Math.floor(pcm.length / 3));
  let soma = 0;
  for (let i = 0; i + 1 < util.length; i += 2) soma += Math.abs(util.readInt16LE(i)) / 32768;
  return soma / (util.length / 2);
}

async function medir() {
  const comAmbiente = nivelMedio(decodificar(await codificarSilencio(new AmbienteDaFonte({ taxa: TAXA_DA_FONTE }))));
  const semAmbiente = nivelMedio(decodificar(await codificarSilencio(null)));
  console.log(`nível médio do AAC decodificado, fonte muda: com ambiente ${comAmbiente.toFixed(5)}, sem ambiente ${semAmbiente.toFixed(5)}`);
  const passou = comAmbiente >= NIVEL_MINIMO && comAmbiente <= NIVEL_MAXIMO && semAmbiente <= NIVEL_DO_SILENCIO;
  console.log(`${passou ? 'ok' : 'FALHOU'} | a fonte muda sai do codificador real como chiado de ${NIVEL_MINIMO} a ${NIVEL_MAXIMO}, e sem o ambiente seria silêncio (até ${NIVEL_DO_SILENCIO})`);
  return passou;
}

medir().then((passou) => process.exit(passou ? 0 : 1), (erro) => {
  console.log(`NÃO DEU | ambiente no AAC | ${erro.message}`);
  process.exit(1);
});
