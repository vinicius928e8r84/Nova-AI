'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { casaAlgum } = require('../regras/globs');
const { cortarOsArquivos } = require('./cortar-codigo');

const RAIZ_DO_APP = path.join(__dirname, '..', '..', 'app');
const RAIZ_DO_REPOSITORIO = path.join(__dirname, '..', '..');
const LISTA = require('./ferramentas-de-camera.json');
const CORTES = require('./cortes-da-release.json');

const CORTE_DO_BUNDLE = path.join(RAIZ_DO_REPOSITORIO, 'interface', 'sem-ferramentas-de-camera', 'cortes_da_release.py');
const BUNDLE = path.join('dist', 'assets', 'index-Dun7lr2S.js');
const PASTAS_QUE_NAO_VAO = new Set(['node_modules', 'release', 'resources', 'browsers']);
const EXTENSOES_COM_REQUIRE = new Set(['.js', '.cjs', '.mjs']);
const PEDIDO_RELATIVO = /require\(\s*(['"])(\.{1,2}\/[^'"]+)\1\s*\)/g;
const SUFIXOS_DE_MODULO = ['', '.js', '.json', '/index.js'];
const SO_DO_CELULAR = /iphone/i;

const normalizar = (caminho) => caminho.split(path.sep).join('/');
const ehExcluido = (relativo) => casaAlgum(LISTA.excluir, relativo);

function listarArquivos(raiz, atual = raiz) {
  return fs.readdirSync(atual, { withFileTypes: true }).flatMap((entrada) => {
    const caminho = path.join(atual, entrada.name);
    return entrada.isDirectory() ? listarArquivos(raiz, caminho) : [normalizar(path.relative(raiz, caminho))];
  });
}

function copiarSemAsPastasDeFora(origem, destino) {
  fs.cpSync(origem, destino, {
    recursive: true,
    filter: (arquivo) => !PASTAS_QUE_NAO_VAO.has(path.basename(arquivo)) || path.dirname(arquivo) !== origem,
  });
}

function podarPastasVazias(pasta) {
  fs.readdirSync(pasta, { withFileTypes: true }).filter((entrada) => entrada.isDirectory()).forEach((entrada) => {
    const caminho = path.join(pasta, entrada.name);
    podarPastasVazias(caminho);
    if (!fs.readdirSync(caminho).length) fs.rmdirSync(caminho);
  });
}

function pedidosRelativos(destino, relativo) {
  const texto = fs.readFileSync(path.join(destino, relativo), 'utf8');
  return [...texto.matchAll(PEDIDO_RELATIVO)].map((achado) => ({ de: relativo, alvo: path.posix.join(path.posix.dirname(relativo), achado[2]) }));
}

function pedidosQueApontamParaOQueSaiu(destino, removidos) {
  const lidos = listarArquivos(destino).filter((relativo) => EXTENSOES_COM_REQUIRE.has(path.extname(relativo)));
  const saiu = (alvo) => removidos.some((removido) => SUFIXOS_DE_MODULO.some((sufixo) => removido === alvo + sufixo));
  return lidos.flatMap((relativo) => pedidosRelativos(destino, relativo)).filter((pedido) => saiu(pedido.alvo));
}

function cortarOBundle(destino) {
  try {
    execFileSync('python3', ['-I', CORTE_DO_BUNDLE, path.join(destino, BUNDLE)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (erro) {
    throw new Error(`O corte do bundle falhou e a release não sai: ${String(erro.stderr || erro.stdout || erro.message).trim()}`);
  }
}

function tirarDoIndexHtml(destino) {
  const caminho = path.join(destino, 'dist', 'index.html');
  const html = fs.readFileSync(caminho, 'utf8');
  if (/cam-live|encenario-controle-do-celular|virtualCam/i.test(html)) throw new Error('O index.html da release ainda cita as ferramentas de câmera e a release não sai');
}

function ajustarOPacote(destino, versao) {
  const caminho = path.join(destino, 'package.json');
  const pacote = JSON.parse(fs.readFileSync(caminho, 'utf8'));
  delete pacote.scripts.postinstall;
  LISTA.dependenciasQueNaoPodemEntrar.forEach((nome) => { delete pacote.dependencies[nome]; });
  pacote.build.files = pacote.build.files.filter((entrada) => !SO_DO_CELULAR.test(entrada));
  const aviso = pacote.build.mac.extendInfo;
  aviso.NSCameraUsageDescription = 'O Encenario usa a câmera nas funções de vídeo.';
  aviso.NSMicrophoneUsageDescription = 'O Encenario usa o microfone quando uma página aberta nele pede o som.';
  const ajustado = { ...pacote, description: 'Encenario - vídeo por IA.', ...(versao ? { version: versao } : {}) };
  fs.writeFileSync(caminho, `${JSON.stringify(ajustado, null, 2)}\n`);
}

function refazerOLock(destino) {
  execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: destino, stdio: 'pipe', shell: process.platform === 'win32' });
}

function montarPacote({ destino, origem = RAIZ_DO_APP, versao }) {
  if (!destino) throw new Error('Uso: node scripts/release/montar-pacote.js --saida <pasta> [--versao X.Y.Z]');
  fs.rmSync(destino, { recursive: true, force: true });
  try {
    copiarSemAsPastasDeFora(origem, destino);
    const removidos = listarArquivos(destino).filter(ehExcluido);
    removidos.forEach((relativo) => fs.rmSync(path.join(destino, relativo)));
    podarPastasVazias(destino);
    cortarOsArquivos(destino, CORTES);
    cortarOBundle(destino);
    const sobras = pedidosQueApontamParaOQueSaiu(destino, removidos);
    if (sobras.length) throw new Error(`Sobrou chamada de módulo que a release não leva: ${sobras.map((pedido) => `${pedido.de} -> ${pedido.alvo}`).join(', ')}`);
    tirarDoIndexHtml(destino);
    ajustarOPacote(destino, versao);
    refazerOLock(destino);
    return { removidos };
  } catch (erro) {
    fs.rmSync(destino, { recursive: true, force: true });
    throw erro;
  }
}

function lerOpcoes(argumentos) {
  const opcoes = {};
  for (let i = 0; i < argumentos.length; i += 2) opcoes[argumentos[i].replace(/^--/, '')] = argumentos[i + 1];
  return opcoes;
}

if (require.main === module) {
  try {
    const { saida, versao } = lerOpcoes(process.argv.slice(2));
    const { removidos } = montarPacote({ destino: saida, versao });
    console.log(`Pacote em ${saida}: ${removidos.length} arquivos das ferramentas de câmera ficaram de fora e o código que os chamava foi cortado`);
  } catch (erro) {
    console.error(erro.message);
    process.exit(1);
  }
}

module.exports = { montarPacote, listarArquivos, ehExcluido, LISTA, RAIZ_DO_APP };
