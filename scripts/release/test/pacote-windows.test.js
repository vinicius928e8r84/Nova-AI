'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { itensQueFaltamNoPacote, conferirPacoteWindows } = require('../pacote-windows');
const { montarPythonEmbutido, prepararPythonEmbutido, ENDERECO_DO_PYTHON, ENDERECO_DO_GET_PIP } = require('../python-embutido-windows');
const { criarPassos } = require('../passos');

const CHROMIUM = ['browsers', 'chromium-1248', 'chrome-win64', 'chrome.exe'];
const PYTHON = ['python', 'python.exe'];

function comPasta(corpo) {
  return async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-pacote-teste-'));
    try {
      await corpo(pasta);
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  };
}

function escrever(raiz, partes, conteudo = 'x') {
  const arquivo = path.join(raiz, ...partes);
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, conteudo);
}

test('o pacote do Windows sem o Python embutido ou sem o Chromium é recusado, dizendo o que falta', comPasta(async (pasta) => {
  assert.deepStrictEqual(itensQueFaltamNoPacote(pasta), ['python/python.exe', 'browsers/chromium-<revisão>/chrome-win64/chrome.exe']);
  assert.throws(() => conferirPacoteWindows(pasta), /saiu sem: python\/python\.exe, browsers\/chromium/);
  escrever(pasta, PYTHON);
  assert.deepStrictEqual(itensQueFaltamNoPacote(pasta), ['browsers/chromium-<revisão>/chrome-win64/chrome.exe']);
  escrever(pasta, ['browsers', 'chromium-abc', 'chrome-win64', 'chrome.exe']);
  escrever(pasta, ['browsers', 'chromium_headless_shell-1248', 'chrome-win64', 'chrome.exe']);
  assert.throws(() => conferirPacoteWindows(pasta), /saiu sem: browsers\/chromium/);
  fs.rmSync(path.join(pasta, ...PYTHON));
  escrever(pasta, CHROMIUM);
  assert.throws(() => conferirPacoteWindows(pasta), /saiu sem: python\/python\.exe$/);
  escrever(pasta, PYTHON);
  conferirPacoteWindows(pasta);
}));

function rodarFalso(chamadas) {
  return async (comando, args) => {
    chamadas.push([path.basename(comando), ...args.map((arg) => (path.isAbsolute(arg) ? path.basename(arg) : arg))]);
    if (comando !== 'powershell.exe') return;
    const destino = /-DestinationPath '([^']+)'/.exec(args[3])[1];
    fs.writeFileSync(path.join(destino, 'python.exe'), 'exe');
    fs.writeFileSync(path.join(destino, 'python312._pth'), 'python312.zip\n.\n\n# Uncomment to run site.main() automatically\n#import site\n');
  };
}

test('o Python embutido é baixado, extraído, ganha o site-packages e recebe pip e os pacotes do assistente', comPasta(async (pasta) => {
  const chamadas = [];
  const baixados = [];
  const destino = path.join(pasta, 'python');
  const requisitos = path.join(pasta, 'requirements.txt');
  fs.writeFileSync(requisitos, 'sounddevice\n');
  await montarPythonEmbutido({ destino, requisitos, rodar: rodarFalso(chamadas), baixar: async (endereco) => baixados.push(endereco) });
  assert.deepStrictEqual(baixados, [ENDERECO_DO_PYTHON, ENDERECO_DO_GET_PIP]);
  assert.match(ENDERECO_DO_PYTHON, /python-3\.12\.\d+-embed-amd64\.zip$/);
  assert.deepStrictEqual(chamadas.map((chamada) => chamada.slice(0, 3)), [
    ['powershell.exe', '-NoProfile', '-NonInteractive'],
    ['python.exe', 'get-pip.py', '--no-warn-script-location'],
    ['python.exe', '-m', 'pip'],
    ['python.exe', '-c', 'import speech_recognition, sounddevice, edge_tts'],
  ]);
  assert.match(chamadas[0][4], /^Expand-Archive -LiteralPath '.*python\.zip' -DestinationPath '.*python' -Force$/);
  assert.deepStrictEqual(chamadas[2].slice(3), ['install', '--no-warn-script-location', '-r', 'requirements.txt']);
  assert.match(fs.readFileSync(path.join(destino, 'python312._pth'), 'utf8'), /^import site$/m);
  assert.doesNotMatch(fs.readFileSync(path.join(destino, 'python312._pth'), 'utf8'), /#import site/);
}));

test('o Python embutido pronto é reaproveitado e só refeito quando os requisitos mudam', comPasta(async (pasta) => {
  const chamadas = [];
  const requisitos = path.join(pasta, 'requirements.txt');
  const opcoes = () => ({ cache: path.join(pasta, 'cache'), requisitos, rodar: rodarFalso(chamadas), baixar: async () => null });
  fs.writeFileSync(requisitos, 'sounddevice\n');
  const primeiro = await prepararPythonEmbutido(opcoes());
  assert.ok(fs.existsSync(path.join(primeiro, 'python.exe')));
  const quantidade = chamadas.length;
  assert.strictEqual(await prepararPythonEmbutido(opcoes()), primeiro);
  assert.strictEqual(chamadas.length, quantidade);
  fs.writeFileSync(requisitos, 'sounddevice\nedge-tts\n');
  assert.notStrictEqual(await prepararPythonEmbutido(opcoes()), primeiro);
  assert.ok(chamadas.length > quantidade);
}));

function montarCenarioDoBuild(pasta, { navegador, extraResources }) {
  const cache = path.join(pasta, 'cache');
  const config = path.join(pasta, 'config');
  const app = path.join(cache, 'fonte', 'app');
  escrever(app, ['requirements.txt'], 'sounddevice\n');
  escrever(config, ['insumos', 'windows', 'cloudflared.exe']);
  const saidas = [];
  const rodarExtracao = rodarFalso([]);
  const executar = async ({ comando, args, cwd }) => {
    if (comando === 'powershell.exe') return rodarExtracao(comando, args);
    if (args[0] === 'scripts/baixar-navegador.js') return navegador && escrever(app, ['browsers', 'chromium-1248', 'chrome-win64', 'chrome.exe']);
    if (args[0] && args[0].endsWith('cli.js')) {
      const saida = args.find((arg) => arg.startsWith('--config.directories.output=')).split('=')[1];
      const versao = args.find((arg) => arg.startsWith('--config.extraMetadata.version=')).split('=')[1];
      saidas.push(saida);
      const recursos = path.join(saida, 'win-unpacked', 'resources');
      fs.cpSync(path.join(app, 'resources'), recursos, { recursive: true });
      if (fs.existsSync(path.join(app, 'browsers'))) fs.cpSync(path.join(app, 'browsers'), path.join(recursos, 'browsers'), { recursive: true });
      extraResources.forEach((partes) => fs.rmSync(path.join(recursos, ...partes), { recursive: true, force: true }));
      ['', '.blockmap'].forEach((fim) => fs.writeFileSync(path.join(saida, `Nova AI-Setup-${versao}.exe${fim}`), 'x'));
      return { saida: '' };
    }
    return { saida: '' };
  };
  const passos = criarPassos({ repositorio: 'o/r', pastas: { cache, config }, registrar: () => null, executar, baixar: async () => null });
  return { passos, saidas };
}

test('o build do Windows põe o Python embutido e o Chromium no pacote e entrega o instalador', comPasta(async (pasta) => {
  const { passos, saidas } = montarCenarioDoBuild(pasta, { navegador: true, extraResources: [] });
  const arquivos = await passos.construir('windows', { versao: '1.2.3', commit: 'c' });
  assert.deepStrictEqual(arquivos.map((arquivo) => path.basename(arquivo)), ['Nova-AI-Setup-1.2.3.exe', 'Nova-AI-Setup-1.2.3.exe.blockmap', 'latest.yml']);
  assert.ok(fs.existsSync(path.join(saidas[0], 'win-unpacked', 'resources', ...PYTHON)));
  assert.ok(fs.existsSync(path.join(saidas[0], 'win-unpacked', 'resources', ...CHROMIUM)));
}));

test('o build do Windows falha quando o Chromium não chega ao pacote', comPasta(async (pasta) => {
  const { passos } = montarCenarioDoBuild(pasta, { navegador: false, extraResources: [] });
  await assert.rejects(passos.construir('windows', { versao: '1.2.3', commit: 'c' }), /saiu sem: browsers\/chromium/);
}));

test('o build do Windows falha quando o Python embutido não chega ao pacote', comPasta(async (pasta) => {
  const { passos } = montarCenarioDoBuild(pasta, { navegador: true, extraResources: [PYTHON] });
  await assert.rejects(passos.construir('windows', { versao: '1.2.3', commit: 'c' }), /saiu sem: python\/python\.exe$/);
}));
