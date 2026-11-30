'use strict';

const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { LADO, RAIZ, conferir, criarPasta, terminar } = require('./comum');

const BASE = '/tmp/lote1-python';
const PYTHON_DO_HOMEBREW = '/opt/homebrew/opt/python@3.15/bin/python3.15';
const LINHA_DOS_RECURSOS = /^RECURSOS = Path\(.*\)$/m;
const IMPORTACOES = 'import sys, ssl, sqlite3, lzma, decimal, sounddevice; print(sys.version.split()[0])';

const rodar = (programa, args, opcoes = {}) => spawnSync(programa, args, { encoding: 'utf8', timeout: 600000, ...opcoes });

function prepararOAmbienteDePacotes() {
  const base = path.join(BASE, 'venv-base');
  if (fs.existsSync(path.join(base, 'bin', 'pip'))) return base;
  rodar(PYTHON_DO_HOMEBREW, ['-m', 'venv', base]);
  const instalacao = rodar(path.join(base, 'bin', 'pip'), ['install', '--disable-pip-version-check', 'sounddevice']);
  if (instalacao.status !== 0) throw new Error(`pip install sounddevice saiu com ${instalacao.status}`);
  return base;
}

function copiarOsScripts(pasta, recursos) {
  const scripts = path.join(pasta, 'scripts');
  fs.cpSync(path.join(RAIZ, 'distribuicao'), scripts, { recursive: true });
  const layout = path.join(scripts, 'python_portatil', 'layout_do_runtime.py');
  fs.writeFileSync(layout, fs.readFileSync(layout, 'utf8').replace(LINHA_DOS_RECURSOS, `RECURSOS = Path('${recursos}')`));
  return scripts;
}

function sha256DeCadaArquivo(raiz) {
  const linhas = [];
  const andar = pasta => {
    for (const entrada of fs.readdirSync(pasta, { withFileTypes: true })) {
      const caminho = path.join(pasta, entrada.name);
      if (entrada.isSymbolicLink()) linhas.push(`${path.relative(raiz, caminho)} -> ${fs.readlinkSync(caminho)}`);
      else if (entrada.isDirectory()) andar(caminho);
      else if (entrada.name !== 'manifest.json') linhas.push(`${path.relative(raiz, caminho)} ${crypto.createHash('sha256').update(fs.readFileSync(caminho)).digest('hex')}`);
    }
  };
  andar(raiz);
  return linhas.sort();
}

async function provarOPythonPortatil() {
  fs.rmSync(path.join(BASE, LADO), { recursive: true, force: true });
  const base = prepararOAmbienteDePacotes();
  const pasta = criarPasta(BASE, LADO);
  const recursos = criarPasta(pasta, 'Resources');
  fs.cpSync(base, path.join(recursos, 'python-env'), { recursive: true, verbatimSymlinks: true });
  const scripts = copiarOsScripts(pasta, recursos);
  const montagem = rodar('python3', ['empacotar-python.py'], { cwd: scripts });
  conferir('o empacotar-python monta o runtime com o Python 3.15 e o portaudio do Homebrew', montagem.status === 0 && /Python portátil criado: \d+ arquivos Mach-O/.test(montagem.stdout), montagem.stdout.trim() || montagem.stderr.slice(-300));
  const runtime = path.join(recursos, 'python-runtime-portable');
  const usado = rodar(path.join(runtime, 'run-python'), ['-c', IMPORTACOES]);
  conferir('o run-python abre e importa ssl, sqlite3, lzma, decimal e sounddevice', usado.status === 0 && usado.stdout.trim() === '3.15.2', `Python ${usado.stdout.trim()}${usado.status === 0 ? '' : usado.stderr.slice(-300)}`);
  const segunda = rodar('python3', ['empacotar-python.py'], { cwd: scripts });
  conferir('uma segunda rodada recusa: o runtime já existe', segunda.status !== 0 && segunda.stderr.includes('Runtime já existe'), 'recusou');
  const outro = path.join(BASE, LADO === 'main' ? 'head' : 'main', 'Resources', 'python-runtime-portable');
  if (!fs.existsSync(outro)) return;
  const meu = sha256DeCadaArquivo(runtime);
  conferir('a árvore da main e a do head têm os mesmos arquivos, sha256 e links', JSON.stringify(meu) === JSON.stringify(sha256DeCadaArquivo(outro)), `${meu.length} entradas`);
}

terminar(provarOPythonPortatil);
