'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { execFileSync } = require('child_process');

const RAIZ_DO_REPO = path.join(__dirname, '..', '..', '..', '..');
const ELETRON_DO_REPO = path.join(RAIZ_DO_REPO, 'app', 'electron');
const ATUALIZADOR = path.join(ELETRON_DO_REPO, 'services', 'atualizador-mac-troca.sh');
const ARQUIVOS_COPIADOS = ['main.youtube.js', 'main.caminhos.js', 'services/python-runtime.js', 'services/tool-paths.js'];
const VIDEO = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');

const falhas = [];

const conferir = (nome, ok, detalhe) => {
  console.log(`${ok ? 'OK' : 'FALHOU'} | ${nome} | ${detalhe}`);
  if (!ok) falhas.push(nome);
};

function copiarOAppPara(pastaDoApp) {
  const servicos = fs.readdirSync(path.join(ELETRON_DO_REPO, 'services')).filter((nome) => /^kling-.*\.js$/.test(nome)).map((nome) => `services/${nome}`);
  for (const relativo of [...ARQUIVOS_COPIADOS, ...servicos]) {
    const destino = path.join(pastaDoApp, 'electron', relativo);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.copyFileSync(path.join(ELETRON_DO_REPO, relativo), destino);
  }
}

function carregarOsCanais(pastaDoApp, dadosDoUsuario) {
  const canais = new Map();
  const app = { getPath: (nome) => (nome === 'userData' ? dadosDoUsuario : path.join(dadosDoUsuario, '..', nome)) };
  const electron = { app, ipcMain: { handle: (canal, funcao) => canais.set(canal, funcao) }, shell: {} };
  const carregarOriginal = Module._load;
  Module._load = function carregar(pedido, ...resto) {
    return pedido === 'electron' ? electron : carregarOriginal.call(this, pedido, ...resto);
  };
  try {
    require(path.join(pastaDoApp, 'electron', 'main.youtube.js')).registrarYoutube();
    const KlingVideoService = require(path.join(pastaDoApp, 'electron', 'services', 'kling-video-service.js'));
    return { canais, servico: new KlingVideoService(app) };
  } finally {
    Module._load = carregarOriginal;
  }
}

function programasDeMentira(pasta) {
  fs.mkdirSync(pasta);
  for (const nome of ['open', 'xattr', 'launchctl']) fs.writeFileSync(path.join(pasta, nome), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  return pasta;
}

function trocarOApp(raiz, appAtual) {
  const appNovo = path.join(raiz, 'novo', 'Nova AI Mac.app');
  fs.mkdirSync(path.join(appNovo, 'Contents', 'Resources', 'app'), { recursive: true });
  const trabalho = path.join(raiz, 'trabalho');
  fs.mkdirSync(trabalho);
  const PATH = `${programasDeMentira(path.join(raiz, 'bin'))}${path.delimiter}${process.env.PATH}`;
  execFileSync('sh', [ATUALIZADOR, '999999', appAtual, appNovo, trabalho, path.join(raiz, 'falha.txt'), 'prova-543'], { env: { ...process.env, PATH }, stdio: 'inherit' });
  return trabalho;
}

function videosEm(raiz) {
  const achados = [];
  const visitar = (pasta) => {
    for (const entrada of fs.readdirSync(pasta, { withFileTypes: true })) {
      const caminho = path.join(pasta, entrada.name);
      if (entrada.isDirectory()) visitar(caminho);
      else if (entrada.name.endsWith('.mp4')) achados.push(path.relative(raiz, caminho));
    }
  };
  visitar(raiz);
  return achados.sort();
}

async function provar(raiz) {
  const appAtual = path.join(raiz, 'Nova AI Mac.app');
  const pastaDoApp = path.join(appAtual, 'Contents', 'Resources', 'app');
  const dadosDoUsuario = path.join(raiz, 'Library', 'Application Support', 'nova_dsktp');
  const pastaNova = path.join(dadosDoUsuario, 'exports');
  copiarOAppPara(pastaDoApp);
  fs.mkdirSync(dadosDoUsuario, { recursive: true });
  const pastaAntiga = path.join(pastaDoApp, 'youtube_auto', 'exports');
  fs.mkdirSync(pastaAntiga, { recursive: true });
  fs.writeFileSync(path.join(pastaAntiga, 'kling_video_1.mp4'), VIDEO);
  conferir('antes: o vídeo está dentro do app', JSON.stringify(videosEm(raiz)) === JSON.stringify([path.relative(raiz, path.join(pastaAntiga, 'kling_video_1.mp4'))]), videosEm(raiz).join(', '));

  const { canais, servico } = carregarOsCanais(pastaDoApp, dadosDoUsuario);
  conferir('o serviço do Kling grava nos dados do usuário', servico._getExportDir() === pastaNova, servico._getExportDir());
  const lista = await canais.get('get-exported-files')({});
  const caminhos = lista.map((video) => video.path);
  conferir('get-exported-files lista o vídeo trazido da pasta antiga', JSON.stringify(caminhos) === JSON.stringify([path.join(pastaNova, 'kling_video_1.mp4')]), JSON.stringify(caminhos));
  conferir('a pasta antiga ficou sem o vídeo', fs.readdirSync(pastaAntiga).length === 0, fs.readdirSync(pastaAntiga).join(', '));

  const trabalho = trocarOApp(raiz, appAtual);
  conferir('o atualizador trocou o app e apagou a pasta de trabalho', !fs.existsSync(trabalho) && !fs.existsSync(pastaAntiga), `trabalho existe: ${fs.existsSync(trabalho)}`);
  const depois = videosEm(raiz);
  const videoDepois = path.join(pastaNova, 'kling_video_1.mp4');
  conferir('depois da troca o vídeo continua nos dados do usuário', JSON.stringify(depois) === JSON.stringify([path.relative(raiz, videoDepois)]) && fs.readFileSync(videoDepois).equals(VIDEO), depois.join(', '));
}

async function main() {
  const raiz = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-543-')));
  try {
    await provar(raiz);
  } catch (erro) {
    conferir('a prova rodou até o fim', false, erro.stack);
  } finally {
    fs.rmSync(raiz, { recursive: true, force: true });
    conferir('a pasta temporária foi apagada', !fs.existsSync(raiz), raiz);
  }
  process.exit(falhas.length ? 1 : 0);
}

main();
