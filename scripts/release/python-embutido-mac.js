'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { MODULOS_DO_PYTHON_EMBUTIDO } = require('./python-embutido-windows');

const VERSAO_DO_PYTHON = '3.12.16';
const LANCAMENTO_DO_PYTHON = '20261201';
const ARQUIVO_DO_PYTHON = `cpython-${VERSAO_DO_PYTHON}+${LANCAMENTO_DO_PYTHON}-aarch64-apple-darwin-install_only.tar.gz`;
const ENDERECO_DO_PYTHON = `https://github.com/astral-sh/python-build-standalone/releases/download/${LANCAMENTO_DO_PYTHON}/${encodeURIComponent(ARQUIVO_DO_PYTHON)}`;
const SHA256_DO_PYTHON = '0e261d16dc690890b864c7e4895dd353b2b90d53177822ad3c16c5949e1417c2';
const PYTHON_DO_MAC = { endereco: ENDERECO_DO_PYTHON, sha256: SHA256_DO_PYTHON };
const PASTA_DO_RUNTIME = 'python-runtime-portable';

const RUN_PYTHON = `#!/bin/sh
nova_runtime=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
certificados="$nova_runtime/python/lib/python3.12/site-packages/certifi/cacert.pem"
export PYTHONNOUSERSITE=1
export PYTHONDONTWRITEBYTECODE=1
if [ -f "$certificados" ]; then export SSL_CERT_FILE="$certificados"; fi
unset PYTHONHOME PYTHONPATH
exec "$nova_runtime/python/bin/python3.12" "$@"
`;

async function baixarArquivo(endereco, arquivo) {
  const resposta = await fetch(endereco);
  if (!resposta.ok) throw new Error(`${endereco} respondeu ${resposta.status}`);
  fs.writeFileSync(arquivo, Buffer.from(await resposta.arrayBuffer()));
}

function rodarComando(comando, args) {
  return new Promise((resolve, reject) => {
    const filho = spawn(comando, args, { stdio: ['ignore', 'inherit', 'inherit'] });
    filho.on('error', reject);
    filho.on('close', (codigo) => (codigo === 0 ? resolve() : reject(new Error(`${path.basename(comando)} ${args.join(' ').slice(0, 120)} saiu com ${codigo}`))));
  });
}

function conferirSha256(arquivo, esperado) {
  const real = crypto.createHash('sha256').update(fs.readFileSync(arquivo)).digest('hex');
  if (real !== esperado) throw new Error(`${path.basename(arquivo)} baixado com SHA-256 ${real}, esperado ${esperado}`);
}

async function montarPythonEmbutidoMac({ destino, requisitos, rodar = rodarComando, baixar = baixarArquivo, python = PYTHON_DO_MAC }) {
  const trabalho = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-python-embutido-mac-'));
  try {
    const pacote = path.join(trabalho, ARQUIVO_DO_PYTHON);
    await baixar(python.endereco, pacote);
    conferirSha256(pacote, python.sha256);
    fs.rmSync(destino, { recursive: true, force: true });
    fs.mkdirSync(destino, { recursive: true });
    await rodar('tar', ['-xzf', pacote, '-C', destino]);
  } finally {
    fs.rmSync(trabalho, { recursive: true, force: true });
  }
  const runPython = path.join(destino, 'run-python');
  fs.writeFileSync(runPython, RUN_PYTHON, { mode: 0o755 });
  await rodar(runPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-warn-script-location', '-r', requisitos]);
  await rodar(runPython, ['-c', `import ${MODULOS_DO_PYTHON_EMBUTIDO.join(', ')}`]);
  return destino;
}

function pastaDoPythonPronto({ cache, requisitos, python = PYTHON_DO_MAC }) {
  const impressao = crypto.createHash('sha256').update(python.sha256).update(fs.readFileSync(requisitos)).digest('hex').slice(0, 12);
  return path.join(cache, `python-embutido-mac-${impressao}`);
}

async function prepararPythonEmbutidoMac({ cache, requisitos, rodar, baixar, python }) {
  const pronto = pastaDoPythonPronto({ cache, requisitos, python });
  if (fs.existsSync(path.join(pronto, 'run-python'))) return pronto;
  const andamento = `${pronto}.andamento`;
  await montarPythonEmbutidoMac({ destino: andamento, requisitos, rodar, baixar, python });
  fs.rmSync(pronto, { recursive: true, force: true });
  fs.renameSync(andamento, pronto);
  return pronto;
}

async function embutirPythonNosRecursos({ recursos, ...preparo }) {
  const pronto = await prepararPythonEmbutidoMac(preparo);
  const destino = path.join(recursos, PASTA_DO_RUNTIME);
  fs.rmSync(destino, { recursive: true, force: true });
  fs.cpSync(pronto, destino, { recursive: true, verbatimSymlinks: true });
  return destino;
}

if (require.main === module) {
  const [cache, requisitos, recursos] = process.argv.slice(2);
  embutirPythonNosRecursos({ cache, requisitos, recursos }).catch((erro) => {
    process.stderr.write(`${erro.message}\n`);
    process.exit(1);
  });
}

module.exports = { montarPythonEmbutidoMac, prepararPythonEmbutidoMac, embutirPythonNosRecursos, pastaDoPythonPronto, ENDERECO_DO_PYTHON, SHA256_DO_PYTHON, RUN_PYTHON };
