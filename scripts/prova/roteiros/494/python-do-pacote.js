'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { embutirPythonNosRecursos } = require('../../../release/python-embutido-mac');

const RAIZ = process.env.NOVA_LOTE_RAIZ || path.resolve(__dirname, '..', '..', '..', '..');
const APP = path.join(RAIZ, 'app');
const RECURSOS_DO_APP = path.join(APP, 'resources');
const RUNTIME = 'python-runtime-portable';
const RUNTIME_NO_APP = path.join(RECURSOS_DO_APP, RUNTIME);
const ITEM = 'Python embutido no pacote do Mac gerado do head é o que o app usa e importa os módulos do assistente';
const NOME_DO_PACOTE = 'NovaAIProvaLote';
const APP_ID_DO_PACOTE = 'local.nova.ai.prova-lote';
const TEMPO_DO_BUILD = 20 * 60 * 1000;
const TEMPO_DO_PYTHON = 2 * 60 * 1000;
const AMBIENTE_SEM_ASSINAR = { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' };
const IMPORTAR_OS_MODULOS = 'import sys, speech_recognition, sounddevice, edge_tts; print(sys.version.split()[0])';

function argumentosDoBuild(saida) {
  return [
    '--mac', 'dir', '--arm64', '--publish', 'never', '--config.npmRebuild=false', '--config.mac.identity=null',
    `--config.appId=${APP_ID_DO_PACOTE}`, `--config.productName=${NOME_DO_PACOTE}`, `--config.directories.output=${saida}`,
  ];
}

function recursosDoPacote(saida) {
  const recursos = path.join(saida, 'mac-arm64', `${NOME_DO_PACOTE}.app`, 'Contents', 'Resources');
  if (!fs.existsSync(path.join(recursos, 'app', 'package.json'))) throw new Error(`o electron-builder não deixou o ${NOME_DO_PACOTE}.app em ${path.join(saida, 'mac-arm64')}`);
  return recursos;
}

function pythonDoPacote(recursos) {
  process.resourcesPath = recursos;
  const { python } = require(path.join(recursos, 'app', 'electron', 'services', 'python-runtime.js'));
  return python({ platform: 'darwin', roots: [recursos] });
}

const linha = (estado, detalhe) => console.log(`${estado} | ${ITEM} | ${String(detalhe).replace(/\s+/g, ' ').trim().slice(0, 400)}`);

function conferirOPython(recursos) {
  const embutido = path.join(recursos, RUNTIME, 'run-python');
  const achado = pythonDoPacote(recursos);
  if (achado !== embutido) {
    linha('FALHOU', `o app do pacote achou ${achado}, não o ${RUNTIME}/run-python embutido no Contents/Resources`);
    return 1;
  }
  try {
    const versao = execFileSync(embutido, ['-c', IMPORTAR_OS_MODULOS], { encoding: 'utf8', timeout: TEMPO_DO_PYTHON, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    linha('PASSOU', `Python ${versao} (${embutido}, embutido no pacote) importa speech_recognition, sounddevice e edge_tts`);
    return 0;
  } catch (erro) {
    linha('FALHOU', `o Python embutido no pacote (${embutido}) não importa os módulos: ${erro.stderr || erro.message}`);
    return 1;
  }
}

async function gerarOPacote(pasta) {
  await embutirPythonNosRecursos({ cache: pasta, requisitos: path.join(APP, 'requirements.txt'), recursos: RECURSOS_DO_APP });
  const saida = path.join(pasta, 'pacote');
  const cli = path.join(APP, 'node_modules', 'electron-builder', 'cli.js');
  execFileSync(process.execPath, [cli, ...argumentosDoBuild(saida)], { cwd: APP, env: AMBIENTE_SEM_ASSINAR, timeout: TEMPO_DO_BUILD, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'ignore', 'pipe'] });
  return recursosDoPacote(saida);
}

async function gerarEConferir(pasta) {
  let recursos;
  try {
    recursos = await gerarOPacote(pasta);
  } catch (erro) {
    linha('NÃO DEU', `este Mac não gerou o pacote do head com o Python embutido: ${erro.stderr || erro.message}`);
    return 1;
  }
  return conferirOPython(recursos);
}

async function provar() {
  if (process.platform !== 'darwin') {
    linha('NÃO DEU', `roteiro do Mac, rodou em ${process.platform}`);
    return 1;
  }
  if (fs.existsSync(RUNTIME_NO_APP)) {
    linha('NÃO DEU', `o checkout já tem ${RUNTIME_NO_APP}; a prova monta essa pasta e não apaga a que já existe`);
    return 1;
  }
  const criouOsRecursos = !fs.existsSync(RECURSOS_DO_APP);
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-python-do-pacote-'));
  try {
    return await gerarEConferir(pasta);
  } finally {
    fs.rmSync(criouOsRecursos ? RECURSOS_DO_APP : RUNTIME_NO_APP, { recursive: true, force: true });
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

if (require.main === module) provar().then((codigo) => { process.exitCode = codigo; });

module.exports = { argumentosDoBuild, conferirOPython, recursosDoPacote };
