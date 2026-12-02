'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const doApp = (nome) => require(path.join(RAIZ, 'app', 'electron', 'services', nome));
const { UsbMedia } = doApp('cam-live-iphone-midia');
const { iniciarCodificador } = doApp('cam-live-iphone-codificador');
const { enviarPcm } = doApp('cam-live-iphone-pcm');

const TAXA_DA_FONTE = 48000;
const BLOCO_EM_MS = 20;
const DURACAO_EM_MS = 6000;
const GRAVACAO_COMECA_EM_MS = 2500;
const AQUECIMENTO_EM_MS = 500;
const AMOSTRAS_POR_PACOTE = 1024;
const TAXA_DO_PACOTE = 44100;
const PACOTE_EM_MS = (AMOSTRAS_POR_PACOTE / TAXA_DO_PACOTE) * 1000;
const LIMITE_DO_P95_EM_MS = 250;
const MAIOR_NUMERO_DE_SILENCIOS = 5;
const LINHA_DE_BASE_EM_MS = 480;
const BLOCO_DE_SILENCIO = Buffer.alloc((TAXA_DA_FONTE * BLOCO_EM_MS / 1000) * 2);

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

function numeroDoFonte(arquivo, expressao) {
  const texto = fs.readFileSync(path.join(RAIZ, 'iphone', 'camera', arquivo), 'utf8');
  const achado = expressao.exec(texto);
  if (!achado) throw new Error(`constante não achada em ${arquivo}: ${expressao}`);
  return Number(achado[1]);
}

function limitesDaPonte() {
  return {
    buscaAbaixoDe: numeroDoFonte('Audio.m', /buscaDeAudioAbaixoDe\s*=\s*(\d+)/),
    maiorFila: numeroDoFonte('Audio.m', /maiorFilaDeAudio\s*=\s*(\d+)/),
    buscaACadaMs: numeroDoFonte('Ganchos.m', /g_audioTimer,\s*DISPATCH_TIME_NOW,\s*NSEC_PER_MSEC\s*\*\s*(\d+)/),
  };
}

function pedirAudio(porta, caminho) {
  return new Promise((resolver) => {
    const pedido = http.get({ host: '127.0.0.1', port: porta, path: caminho, timeout: 700 }, (resposta) => {
      const partes = [];
      resposta.on('data', (parte) => partes.push(parte));
      resposta.on('end', () => resolver(resposta.statusCode === 200 ? Buffer.concat(partes) : null));
    });
    pedido.on('error', () => resolver(null));
    pedido.on('timeout', () => { pedido.destroy(); resolver(null); });
  });
}

function sequenciasDoCorpo(corpo) {
  const sequencias = [];
  for (let i = 4; i + 10 <= corpo.length; i += 10 + corpo.readUInt16BE(i + 8)) sequencias.push(Number(corpo.readBigUInt64BE(i)));
  return sequencias;
}

function guardarNaFila(ponte, limites, corpo) {
  for (const sequencia of sequenciasDoCorpo(corpo)) {
    if (sequencia <= ponte.ultima) continue;
    ponte.fila.push(sequencia);
    ponte.ultima = sequencia;
  }
  while (ponte.fila.length > limites.maiorFila) ponte.fila.shift();
}

function filaPedeMais(ponte, limites) {
  return !ponte.pendente && ponte.fila.length < limites.buscaAbaixoDe;
}

async function buscarPacotes(ponte, limites, porta, media) {
  if (!filaPedeMais(ponte, limites)) return;
  ponte.pendente = true;
  const corpo = await pedirAudio(porta, `${media.audioPath}?after=${ponte.ultima}`);
  ponte.pendente = false;
  if (corpo) guardarNaFila(ponte, limites, corpo);
}

function consumirPacote(ponte, agora, inicio) {
  const sequencia = ponte.fila.shift();
  if (!sequencia) { ponte.silencios++; return; }
  const nascimento = inicio + ((sequencia - 1) * AMOSTRAS_POR_PACOTE / TAXA_DO_PACOTE) * 1000;
  if (agora - inicio > GRAVACAO_COMECA_EM_MS + AQUECIMENTO_EM_MS) ponte.atrasos.push(agora - nascimento);
}

function criarPonte(limites, porta, media) {
  const ponte = { fila: [], ultima: 0, pendente: false, atrasos: [], silencios: 0 };
  ponte.buscar = () => buscarPacotes(ponte, limites, porta, media);
  ponte.consumir = (agora, inicio) => consumirPacote(ponte, agora, inicio);
  return ponte;
}

function criarServicoDeTeste(media) {
  return {
    media, running: true, generation: 0, sampleRate: TAXA_DA_FONTE, pcmBlocked: false, pcmWaiting: false, droppedPcm: 0, encoder: null, encoderError: '',
    spawnProcess: spawn, _updateSource() {}, _fail(erro) { throw erro; },
  };
}

async function alimentar(servico, inicio) {
  for (let bloco = 1; bloco * BLOCO_EM_MS <= DURACAO_EM_MS; bloco++) {
    await esperar(Math.max(0, inicio + bloco * BLOCO_EM_MS - Date.now()));
    await enviarPcm(servico, { data: BLOCO_DE_SILENCIO, sampleRate: TAXA_DA_FONTE });
  }
}

function percentil(valores, fracao) {
  const ordenados = [...valores].sort((a, b) => a - b);
  return ordenados[Math.min(ordenados.length - 1, Math.floor(ordenados.length * fracao))];
}

function relatar(limites, ponte) {
  const p95 = percentil(ponte.atrasos, 0.95);
  const mediana = percentil(ponte.atrasos, 0.5);
  const passou = ponte.atrasos.length > 0 && p95 <= LIMITE_DO_P95_EM_MS && ponte.silencios <= MAIOR_NUMERO_DE_SILENCIOS;
  console.log(`limites da ponte: busca a cada ${limites.buscaACadaMs} ms com menos de ${limites.buscaAbaixoDe} pacotes, fila de até ${limites.maiorFila}`);
  console.log(`idade do som ao sair da fila, com a gravação começando depois de a ponte já ter enchido a fila (${ponte.atrasos.length} pacotes): mediana ${mediana.toFixed(0)} ms, p95 ${p95.toFixed(0)} ms, silêncios ${ponte.silencios}; linha de base do aparelho ${LINHA_DE_BASE_EM_MS} ms`);
  console.log(`${passou ? 'ok' : 'FALHOU'} | o som sai da fila com até ${LIMITE_DO_P95_EM_MS} ms de idade (p95) e com no máximo ${MAIOR_NUMERO_DE_SILENCIOS} silêncios de fila vazia`);
  return passou;
}

async function medir() {
  const limites = limitesDaPonte();
  const media = new UsbMedia();
  const porta = await media.listen();
  const servico = criarServicoDeTeste(media);
  await iniciarCodificador(servico, 0);
  const ponte = criarPonte(limites, porta, media);
  const inicio = Date.now();
  const busca = setInterval(ponte.buscar, limites.buscaACadaMs);
  let consumo = null;
  const gravacao = setTimeout(() => { consumo = setInterval(() => ponte.consumir(Date.now(), inicio), PACOTE_EM_MS); }, GRAVACAO_COMECA_EM_MS);
  await alimentar(servico, inicio);
  clearTimeout(gravacao); clearInterval(busca); clearInterval(consumo);
  servico.encoder.kill();
  await media.close();
  return relatar(limites, ponte);
}

medir().then((passou) => process.exit(passou ? 0 : 1), (erro) => {
  console.log(`NÃO DEU | atraso do som | ${erro.message}`);
  process.exit(1);
});
