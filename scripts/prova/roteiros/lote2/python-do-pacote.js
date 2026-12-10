'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { RAIZ, conferir, criarPasta, doApp, naoDeu, terminar } = require('./comum');
const { prepararPythonEmbutido } = require('../../../release/python-embutido-windows');
const { rodarRegistrando } = require('../../../release/passos');

const ITEM = 'Python embutido do pacote gerado do head é encontrado e usado';
const NOME_DO_PACOTE = 'NovaAIProvaLote';
const APP_ID_DO_PACOTE = 'local.nova.ai.prova-lote';
const TEMPO_DE_CADA_COMANDO = 12 * 60 * 1000;
const TEMPO_DA_INSTALACAO = 5 * 60 * 1000;
const APP = path.join(RAIZ, 'app');
const RECURSOS_DO_APP = path.join(APP, 'resources');
const PYTHON_NO_APP = path.join(RECURSOS_DO_APP, 'python');
const IMPORTAR_OS_MODULOS = 'import sys, speech_recognition, sounddevice, edge_tts; print(sys.version.split()[0])';

function argumentosDoBuild(saida) {
  return [
    '--win', 'nsis', '--x64', '--publish', 'never', '--config.npmRebuild=false', '--config.compression=store',
    `--config.appId=${APP_ID_DO_PACOTE}`, `--config.productName=${NOME_DO_PACOTE}`, `--config.directories.output=${saida}`,
  ];
}

function argumentosDoInstalador(destino) {
  return ['/S', `/D=${destino}`];
}

function argumentosDoDesinstalador(destino) {
  return ['/S', `_?=${destino}`];
}

function instaladorEm(saida) {
  const nome = fs.readdirSync(saida).find(arquivo => arquivo.startsWith(`${NOME_DO_PACOTE}-Setup-`) && arquivo.endsWith('.exe'));
  if (!nome) throw new Error(`o electron-builder não deixou o ${NOME_DO_PACOTE}-Setup-<versão>.exe em ${saida}`);
  return path.join(saida, nome);
}

function rodarONsis(programa, argumentos) {
  execFileSync(programa, argumentos, { argv0: `"${programa}"`, windowsVerbatimArguments: true, windowsHide: true, timeout: TEMPO_DA_INSTALACAO, stdio: 'ignore' });
}

async function gerarOPacote(pasta) {
  const rodar = (comando, args, cwd) => rodarRegistrando({ comando, args, cwd, tempo: TEMPO_DE_CADA_COMANDO });
  const embutido = await prepararPythonEmbutido({ cache: pasta, requisitos: path.join(APP, 'requirements.txt'), rodar: (comando, args) => rodar(comando, args) });
  fs.cpSync(embutido, PYTHON_NO_APP, { recursive: true });
  const saida = path.join(pasta, 'pacote');
  await rodar(process.execPath, [path.join(APP, 'node_modules', 'electron-builder', 'cli.js'), ...argumentosDoBuild(saida)], APP);
  return instaladorEm(saida);
}

function conferirOPython(recursos) {
  const embutido = path.join(recursos, 'python', 'python.exe');
  const achado = doApp('python-runtime').python({ platform: 'win32', roots: [recursos] });
  if (achado !== embutido) return conferir(ITEM, false, `o app achou ${achado}, não o python/python.exe do pacote instalado`);
  const versao = execFileSync(embutido, ['-c', IMPORTAR_OS_MODULOS], { encoding: 'utf8', windowsHide: true, timeout: TEMPO_DA_INSTALACAO }).trim();
  return conferir(ITEM, true, `python/python.exe do pacote instalado numa pasta temporária, Python ${versao}, importa speech_recognition, sounddevice e edge_tts`);
}

function desinstalar(destino) {
  const desinstalador = path.join(destino, `Uninstall ${NOME_DO_PACOTE}.exe`);
  if (fs.existsSync(desinstalador)) rodarONsis(desinstalador, argumentosDoDesinstalador(destino));
}

async function instalarEConferir(pasta) {
  const instalador = await gerarOPacote(pasta).catch(erro => naoDeu(ITEM, `este PC não gerou o pacote do head: ${erro.message.slice(0, 300)}`));
  if (!instalador) return;
  const destino = path.join(pasta, 'instalado');
  try {
    rodarONsis(instalador, argumentosDoInstalador(destino));
    conferirOPython(path.join(destino, 'resources'));
  } finally {
    desinstalar(destino);
  }
}

async function provarOPythonDoPacote() {
  if (fs.existsSync(PYTHON_NO_APP)) return naoDeu(ITEM, `o checkout já tem ${PYTHON_NO_APP}; a prova monta essa pasta e não apaga a que já existe`);
  const criouOsRecursos = !fs.existsSync(RECURSOS_DO_APP);
  const pasta = fs.mkdtempSync(path.join(criarPasta(os.tmpdir(), 'nova-lote2'), 'python-do-pacote-'));
  try {
    await instalarEConferir(pasta);
  } finally {
    fs.rmSync(criouOsRecursos ? RECURSOS_DO_APP : PYTHON_NO_APP, { recursive: true, force: true });
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

if (require.main === module) terminar(provarOPythonDoPacote);

module.exports = { argumentosDoBuild, argumentosDoDesinstalador, argumentosDoInstalador, instaladorEm };
