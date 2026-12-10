'use strict';

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { montarPythonEmbutidoMac, prepararPythonEmbutidoMac, embutirPythonNosRecursos, ENDERECO_DO_PYTHON, SHA256_DO_PYTHON, RUN_PYTHON } = require('../python-embutido-mac');

const CONTEUDO_DO_PACOTE = 'pacote do python';
const PYTHON_DE_TESTE = { endereco: 'https://example.com/python.tar.gz', sha256: crypto.createHash('sha256').update(CONTEUDO_DO_PACOTE).digest('hex') };

function comPasta(corpo) {
  return async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-python-mac-teste-'));
    try {
      await corpo(pasta);
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  };
}

const baixarConteudo = (conteudo, baixados = []) => async (endereco, arquivo) => {
  baixados.push(endereco);
  fs.writeFileSync(arquivo, conteudo);
};

function rodarFalso(chamadas) {
  return async (comando, args) => {
    chamadas.push([path.basename(comando), ...args.map((arg) => (path.isAbsolute(arg) ? path.basename(arg) : arg))]);
    if (comando !== 'tar') return;
    const binario = path.join(args[3], 'python', 'bin', 'python3.12');
    fs.mkdirSync(path.dirname(binario), { recursive: true });
    fs.writeFileSync(binario, 'mach-o');
  };
}

function requisitosEm(pasta, texto = 'edge-tts\n') {
  const arquivo = path.join(pasta, 'requirements.txt');
  fs.writeFileSync(arquivo, texto);
  return arquivo;
}

test('o Python do Mac vem do python-build-standalone arm64 com versão e SHA-256 fixos', () => {
  assert.strictEqual(ENDERECO_DO_PYTHON, 'https://github.com/astral-sh/python-build-standalone/releases/download/20261201/cpython-3.12.16%2B20261201-aarch64-apple-darwin-install_only.tar.gz');
  assert.strictEqual(SHA256_DO_PYTHON, '0e261d16dc690890b864c7e4895dd353b2b90d53177822ad3c16c5949e1417c2');
});

test('o Python do Mac é baixado, conferido, extraído, ganha o run-python e recebe os pacotes do assistente', comPasta(async (pasta) => {
  const chamadas = [];
  const baixados = [];
  const destino = path.join(pasta, 'runtime');
  await montarPythonEmbutidoMac({ destino, requisitos: requisitosEm(pasta), rodar: rodarFalso(chamadas), baixar: baixarConteudo(CONTEUDO_DO_PACOTE, baixados), python: PYTHON_DE_TESTE });
  assert.deepStrictEqual(baixados, ['https://example.com/python.tar.gz']);
  assert.deepStrictEqual(chamadas.map((chamada) => chamada.slice(0, 3)), [
    ['tar', '-xzf', chamadas[0][2]],
    ['run-python', '-m', 'pip'],
    ['run-python', '-c', 'import speech_recognition, sounddevice, edge_tts'],
  ]);
  assert.deepStrictEqual(chamadas[1].slice(-2), ['-r', 'requirements.txt']);
  assert.strictEqual(fs.readFileSync(path.join(destino, 'run-python'), 'utf8'), RUN_PYTHON);
  assert.strictEqual(fs.statSync(path.join(destino, 'run-python')).mode & 0o111, 0o111);
}));

test('o Python do Mac com SHA-256 diferente é recusado antes de extrair ou instalar', comPasta(async (pasta) => {
  const chamadas = [];
  const destino = path.join(pasta, 'runtime');
  await assert.rejects(
    montarPythonEmbutidoMac({ destino, requisitos: requisitosEm(pasta), rodar: rodarFalso(chamadas), baixar: baixarConteudo('pacote trocado'), python: PYTHON_DE_TESTE }),
    new RegExp(`baixado com SHA-256 [0-9a-f]{64}, esperado ${PYTHON_DE_TESTE.sha256}$`),
  );
  assert.deepStrictEqual(chamadas, []);
  assert.strictEqual(fs.existsSync(destino), false);
}));

test('o Python do Mac pronto é reaproveitado e só refeito quando os requisitos mudam', comPasta(async (pasta) => {
  const cache = path.join(pasta, 'cache');
  const chamadas = [];
  const opcoes = () => ({ cache, requisitos: path.join(pasta, 'requirements.txt'), rodar: rodarFalso(chamadas), baixar: baixarConteudo(CONTEUDO_DO_PACOTE), python: PYTHON_DE_TESTE });
  requisitosEm(pasta);
  const primeiro = await prepararPythonEmbutidoMac(opcoes());
  assert.ok(fs.existsSync(path.join(primeiro, 'run-python')));
  assert.strictEqual(chamadas.length, 3);
  assert.strictEqual(await prepararPythonEmbutidoMac(opcoes()), primeiro);
  assert.strictEqual(chamadas.length, 3);
  requisitosEm(pasta, 'edge-tts\nrequests\n');
  assert.notStrictEqual(await prepararPythonEmbutidoMac(opcoes()), primeiro);
  assert.strictEqual(chamadas.length, 6);
}));

test('o Python do Mac entra nos recursos em python-runtime-portable, o caminho que o app procura', comPasta(async (pasta) => {
  const recursos = path.join(pasta, 'resources');
  fs.mkdirSync(path.join(recursos, 'python-runtime-portable', 'velho'), { recursive: true });
  const destino = await embutirPythonNosRecursos({ recursos, cache: path.join(pasta, 'cache'), requisitos: requisitosEm(pasta), rodar: rodarFalso([]), baixar: baixarConteudo(CONTEUDO_DO_PACOTE), python: PYTHON_DE_TESTE });
  assert.strictEqual(destino, path.join(recursos, 'python-runtime-portable'));
  assert.deepStrictEqual(fs.readdirSync(destino).sort(), ['python', 'run-python']);
  const { python } = require('../../../app/electron/services/python-runtime');
  assert.strictEqual(python({ platform: 'darwin', roots: [recursos] }), path.join(destino, 'run-python'));
}));

test('o run-python roda o python3.12 da própria pasta, sem o ambiente do usuário e com os certificados do certifi', comPasta(async (pasta) => {
  const runPython = path.join(pasta, 'run-python');
  const binario = path.join(pasta, 'python', 'bin', 'python3.12');
  const certificados = path.join(pasta, 'python', 'lib', 'python3.12', 'site-packages', 'certifi', 'cacert.pem');
  fs.mkdirSync(path.dirname(binario), { recursive: true });
  fs.mkdirSync(path.dirname(certificados), { recursive: true });
  fs.writeFileSync(certificados, 'pem');
  fs.writeFileSync(binario, '#!/bin/sh\necho "$0|$*|$PYTHONHOME|$PYTHONPATH|$PYTHONNOUSERSITE|$SSL_CERT_FILE"\n', { mode: 0o755 });
  fs.writeFileSync(runPython, RUN_PYTHON, { mode: 0o755 });
  const saida = execFileSync(runPython, ['-m', 'edge_tts'], { env: { ...process.env, PYTHONHOME: '/outro', PYTHONPATH: '/outro' }, encoding: 'utf8' }).trim();
  assert.strictEqual(saida, `${binario}|-m edge_tts|||1|${certificados}`);
}));
