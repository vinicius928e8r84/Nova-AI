'use strict';

const fs = require('fs');
const http = require('http');
const Module = require('module');
const path = require('path');
const { app } = require('electron');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const SERVICO = argumento('servico');
const SAIDA = argumento('saida');
const CHROMIUM = argumento('chromium');
const DADOS = argumento('dados');
const PORTA = Number(argumento('porta'));
const RAIZ_DO_HEAD = argumento('head');
const SEM_JANELA = process.platform === 'linux' ? ['--headless=new', '--no-sandbox'] : ['--headless=new'];

app.setPath('userData', path.join(DADOS, 'userData'));
app.setPath('documents', path.join(DADOS, 'documentos'));
app.on('window-all-closed', () => {});

const CDP = require(path.join(RAIZ_DO_HEAD, 'app', 'node_modules', 'chrome-remote-interface'));
const { textoDaSonda } = require(path.join(RAIZ_DO_HEAD, 'app', 'electron', 'services', 'test', 'global-spoof-script-sonda.palco.js'));

function abrirSemJanelaESemLimparOrfaos() {
  const processosReais = require('child_process');
  const carregarOriginal = Module._load;
  const semJanela = (comando, args, opcoes) => processosReais.spawn(comando, comando === CHROMIUM ? [...SEM_JANELA, ...args] : args, opcoes);
  Module._load = function (pedido, ...resto) {
    if (pedido !== 'child_process') return carregarOriginal.call(this, pedido, ...resto);
    return { ...processosReais, execSync: () => '', spawnSync: () => ({ status: 0 }), spawn: semJanela };
  };
}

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

async function acharAba(url) {
  for (let vez = 0; vez < 100; vez++) {
    const aba = (await CDP.List({ port: PORTA }).catch(() => [])).find((alvo) => alvo.type === 'page' && alvo.url === url);
    if (aba) return aba;
    await esperar(200);
  }
  throw new Error('a página não abriu');
}

async function lerDaPagina(url) {
  const aba = await acharAba(url);
  const cliente = await CDP({ port: PORTA, target: aba.id });
  try {
    await cliente.Runtime.enable();
    const avaliar = async (expressao) => (await cliente.Runtime.evaluate({ expression: expressao, awaitPromise: true, returnByValue: true })).result.value;
    return { janela: await avaliar('Object.getOwnPropertyNames(window).sort()'), camera: await avaliar(PIXEL), sonda: await avaliar(textoDaSonda()) };
  } finally {
    await cliente.close();
  }
}

function gravarPerfil() {
  const perfil = { id: 'profile_01', name: 'Prova', timezone: 'America/Sao_Paulo', locale: 'pt-BR', cpuCores: '8', ramSize: '8', virtualCamLabel: 'FaceTime HD Camera', canvasNoiseSeed: 177, webglNoiseSeed: 142, audioNoiseSeed: 0.00008275, virtualCamId: 'a'.repeat(64), virtualMicId: 'b'.repeat(64), virtualSpeakerId: 'c'.repeat(64) };
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(path.join(app.getPath('userData'), 'farm_profiles.json'), JSON.stringify([perfil]));
}

async function abrirOSpoof(servico, url) {
  const sorteio = Math.random;
  Math.random = () => (PORTA - 9222) / 1000;
  try {
    return await servico.startHijack(Buffer.alloc(0), { device: { id: 'desktop' }, url, profile: 'profile_01', audioPath: path.join(DADOS, 'sem-audio.wav') });
  } finally {
    Math.random = sorteio;
  }
}

async function conduzir() {
  abrirSemJanelaESemLimparOrfaos();
  gravarPerfil();
  const servidor = http.createServer((_, resposta) => {
    resposta.setHeader('content-type', 'text/html');
    resposta.end('<!doctype html><title>prova</title><body>prova</body>');
  });
  await new Promise((pronto) => servidor.listen(0, '127.0.0.1', pronto));
  const url = `http://127.0.0.1:${servidor.address().port}/`;
  const Servico = require(SERVICO);
  const servico = new Servico(null, app, null);
  servico._findChrome = () => CHROMIUM;
  servico._generateY4M = async () => {};
  fs.mkdirSync(servico.tempDir, { recursive: true });
  gravarClipeVermelho(servico.y4mPath);
  const aberto = await abrirOSpoof(servico, url);
  const resultado = { aberto: aberto.success, erro: aberto.error || null };
  try {
    if (aberto.success) Object.assign(resultado, await lerDaPagina(url));
  } finally {
    await servico.stopHijack();
    servidor.close();
  }
  fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
}

app.whenReady()
  .then(conduzir)
  .then(() => esperar(1500))
  .then(() => app.exit(0), (erro) => {
    console.error(erro && erro.stack ? erro.stack : erro);
    app.exit(1);
  });
