'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { montarPythonEmbutido } = require('../../../release/python-embutido-windows');
const { rodarRegistrando } = require('../../../release/passos');

const TEMPO_DE_CADA_COMANDO = 10 * 60 * 1000;
const REQUISITOS = path.join(__dirname, '..', '..', '..', '..', 'app', 'requirements.txt');

async function provar() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-469-'));
  try {
    const destino = path.join(pasta, 'python');
    const rodar = (comando, args) => rodarRegistrando({ comando, args, tempo: TEMPO_DE_CADA_COMANDO });
    await montarPythonEmbutido({ destino, requisitos: REQUISITOS, rodar });
    const python = path.join(destino, 'python.exe');
    const versao = execFileSync(python, ['-c', 'import sys, speech_recognition, sounddevice, edge_tts; print(sys.version.split()[0])'], { encoding: 'utf8', windowsHide: true }).trim();
    console.log(`OK | Python embutido monta e importa os três módulos | ${versao}`);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

provar().catch((erro) => {
  console.log(`NÃO DEU | Python embutido monta e importa os três módulos | ${erro.message.slice(0, 300)}`);
  process.exit(1);
});
