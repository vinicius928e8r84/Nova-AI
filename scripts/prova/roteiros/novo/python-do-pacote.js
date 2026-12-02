'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const RAIZ = process.env.NOVA_LOTE_RAIZ || path.resolve(__dirname, '..', '..', '..', '..');
const APP = path.join(RAIZ, 'app');
const ITEM = 'Python que o pacote do Mac gerado do head usa é encontrado e importa os módulos do assistente';
const NOME_DO_PACOTE = 'NovaAIProvaLote';
const APP_ID_DO_PACOTE = 'local.nova.ai.prova-lote';
const TEMPO_DO_BUILD = 20 * 60 * 1000;
const TEMPO_DO_PYTHON = 2 * 60 * 1000;
const IMPORTAR_OS_MODULOS = 'import sys, speech_recognition, sounddevice, edge_tts; print(sys.version.split()[0])';

function argumentosDoBuild(saida) {
  return [
    '--mac', 'dir', '--arm64', '--publish', 'never', '--config.npmRebuild=false',
    `--config.appId=${APP_ID_DO_PACOTE}`, `--config.productName=${NOME_DO_PACOTE}`, `--config.directories.output=${saida}`,
  ];
}

function recursosDoPacote(saida) {
  const recursos = path.join(saida, 'mac-arm64', `${NOME_DO_PACOTE}.app`, 'Contents', 'Resources');
  if (!fs.existsSync(path.join(recursos, 'app', 'package.json'))) throw new Error(`o electron-builder não deixou o ${NOME_DO_PACOTE}.app em ${path.join(saida, 'mac-arm64')}`);
  return recursos;
}

function origemDoPython(python, recursos) {
  const relativo = path.relative(recursos, python);
  if (!relativo.startsWith('..') && !path.isAbsolute(relativo)) return `${relativo}, embutido no pacote`;
  return `${python}, do sistema, porque o pacote do Mac não embute Python`;
}

function pythonDoPacote(recursos) {
  process.resourcesPath = recursos;
  const { python } = require(path.join(recursos, 'app', 'electron', 'services', 'python-runtime.js'));
  return python({ platform: 'darwin', roots: [recursos] });
}

const linha = (estado, detalhe) => console.log(`${estado} | ${ITEM} | ${String(detalhe).replace(/\s+/g, ' ').slice(0, 400)}`);

function gerarOPacote(pasta) {
  const saida = path.join(pasta, 'pacote');
  const cli = path.join(APP, 'node_modules', 'electron-builder', 'cli.js');
  execFileSync(process.execPath, [cli, ...argumentosDoBuild(saida)], { cwd: APP, timeout: TEMPO_DO_BUILD, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'ignore', 'pipe'] });
  return recursosDoPacote(saida);
}

function conferirOPython(recursos) {
  const python = pythonDoPacote(recursos);
  const origem = origemDoPython(python, recursos);
  try {
    const versao = execFileSync(python, ['-c', IMPORTAR_OS_MODULOS], { encoding: 'utf8', timeout: TEMPO_DO_PYTHON, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    linha('PASSOU', `Python ${versao} (${origem}) importa speech_recognition, sounddevice e edge_tts`);
    return 0;
  } catch (erro) {
    linha('FALHOU', `o Python (${origem}) não importa os módulos: ${erro.stderr || erro.message}`);
    return 1;
  }
}

function gerarEConferir(pasta) {
  let recursos;
  try {
    recursos = gerarOPacote(pasta);
  } catch (erro) {
    linha('NÃO DEU', `este Mac não gerou o pacote do head: ${erro.stderr || erro.message}`);
    return 1;
  }
  return conferirOPython(recursos);
}

function provar() {
  if (process.platform !== 'darwin') {
    linha('NÃO DEU', `roteiro do Mac, rodou em ${process.platform}`);
    return 1;
  }
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-python-do-pacote-'));
  try {
    return gerarEConferir(pasta);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

if (require.main === module) process.exitCode = provar();

module.exports = { argumentosDoBuild, origemDoPython, recursosDoPacote };
