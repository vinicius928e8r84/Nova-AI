'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const Module = require('module');

const [raizDoCodigo, arquivoDeSaida, portaInicial] = process.argv.slice(2);
const RAIZ_DOS_TESTES = path.join(process.env.NOVA_LOTE_RAIZ || process.cwd(), 'app', 'electron', 'services', 'test');
const processosReais = require('child_process');
const carregarOriginal = Module._load;
Module._load = function (pedido, ...resto) {
  if (pedido !== 'child_process') return carregarOriginal.call(this, pedido, ...resto);
  const eOChrome = (args) => args.some((argumento) => argumento.startsWith('--remote-debugging-port='));
  const semJanela = (comando, args, opcoes) => processosReais.spawn(comando, eOChrome(args) ? [...args, '--headless=new'] : args, opcoes);
  return { ...processosReais, execSync: () => '', spawnSync: () => ({ status: 0 }), spawn: semJanela };
};

const temporaria = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-g6-'));
process.env.APPDATA = path.join(temporaria, 'appdata');
process.env.LOCALAPPDATA = path.join(temporaria, 'localappdata');
const GlobalSpoofService = require(path.join(raizDoCodigo, 'app', 'electron', 'services', 'global-spoof-service.js'));
const CDP = require('chrome-remote-interface');
const { textoDaSonda } = require(path.join(RAIZ_DOS_TESTES, 'global-spoof-script-sonda.palco.js'));

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

function gravarClipeVermelho(arquivo) {
  const [largura, altura, quadros] = [160, 120, 60];
  const tamanho = largura * altura;
  const partes = [Buffer.from(`YUV4MPEG2 W${largura} H${altura} F30:1 Ip A1:1 C420jpeg\n`)];
  for (let n = 0; n < quadros; n++) {
    partes.push(Buffer.from('FRAME\n'), Buffer.alloc(tamanho, 81), Buffer.alloc(tamanho / 4, 90), Buffer.alloc(tamanho / 4, 240));
  }
  fs.writeFileSync(arquivo, Buffer.concat(partes));
}

const PIXEL = `(async () => {
  const fluxo = await navigator.mediaDevices.getUserMedia({ video: true });
  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = fluxo;
  await video.play();
  const tela = document.createElement('canvas');
  const contexto = tela.getContext('2d');
  let dados = [0, 0, 0, 255];
  for (let vez = 0; vez < 20 && dados[0] < 200; vez++) {
    await new Promise((resolver) => setTimeout(resolver, 250));
    tela.width = video.videoWidth;
    tela.height = video.videoHeight;
    contexto.drawImage(video, 0, 0);
    dados = contexto.getImageData(tela.width / 2, tela.height / 2, 1, 1).data;
  }
  const trilha = fluxo.getVideoTracks()[0];
  return { largura: video.videoWidth, altura: video.videoHeight, pixel: Array.from(dados), rotulo: trilha.label, estado: trilha.readyState };
})()`;

async function lerDaPagina(porta, url) {
  let aba;
  for (let vez = 0; vez < 100 && !aba; vez++) {
    aba = (await CDP.List({ port: porta }).catch(() => [])).find((alvo) => alvo.type === 'page' && alvo.url === url);
    if (!aba) await esperar(200);
  }
  if (!aba) throw new Error('a página não abriu');
  const cliente = await CDP({ port: porta, target: aba.id });
  try {
    await cliente.Runtime.enable();
    const avaliar = async (expressao) => (await cliente.Runtime.evaluate({ expression: expressao, awaitPromise: true, returnByValue: true })).result.value;
    return { janela: await avaliar(`Object.getOwnPropertyNames(window).sort()`), camera: await avaliar(PIXEL), sonda: await avaliar(textoDaSonda()) };
  } finally {
    await cliente.close();
  }
}

async function principal() {
  const userData = path.join(temporaria, 'userData');
  fs.mkdirSync(userData, { recursive: true });
  const perfil = { id: 'profile_01', name: 'Prova', timezone: 'America/Sao_Paulo', locale: 'pt-BR', cpuCores: '8', ramSize: '8', virtualCamLabel: 'FaceTime HD Camera', canvasNoiseSeed: 177, webglNoiseSeed: 142, audioNoiseSeed: 0.00008275, virtualCamId: 'a'.repeat(64), virtualMicId: 'b'.repeat(64), virtualSpeakerId: 'c'.repeat(64) };
  fs.writeFileSync(path.join(userData, 'farm_profiles.json'), JSON.stringify([perfil]));
  const servidor = http.createServer((_, resposta) => { resposta.setHeader('content-type', 'text/html'); resposta.end('<!doctype html><title>prova</title><body>prova</body>'); });
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const url = `http://127.0.0.1:${servidor.address().port}/`;
  const tmpdirOriginal = os.tmpdir;
  os.tmpdir = () => temporaria;
  const servico = new GlobalSpoofService(null, { getPath: () => userData }, null);
  os.tmpdir = tmpdirOriginal;
  fs.mkdirSync(servico.tempDir, { recursive: true });
  gravarClipeVermelho(servico.y4mPath);
  servico._generateY4M = async () => {};
  const porta = Number(portaInicial);
  const sorteio = Math.random;
  Math.random = () => (porta - 9222) / 1000;
  let aberto;
  try {
    aberto = await servico.startHijack(Buffer.alloc(0), { device: { id: 'desktop' }, url, profile: 'profile_01', audioPath: path.join(temporaria, 'sem-audio.wav') });
  } finally {
    Math.random = sorteio;
  }
  const resultado = { aberto: aberto.success, erro: aberto.error || null };
  try {
    if (aberto.success) Object.assign(resultado, await lerDaPagina(porta, url));
  } finally {
    await servico.stopHijack();
    servidor.close();
  }
  fs.writeFileSync(arquivoDeSaida, JSON.stringify(resultado, null, 2));
}

principal().then(() => esperar(1500)).then(() => {
  try { fs.rmSync(temporaria, { recursive: true, force: true }); } catch {}
  process.exit(0);
}).catch((erro) => { console.error(erro); process.exit(1); });
