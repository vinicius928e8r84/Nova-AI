'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const pastaDoApp = path.join(raiz, 'app');
const pacoteDoApp = JSON.parse(fs.readFileSync(path.join(pastaDoApp, 'package.json'), 'utf8'));
const NOME = 'Encenario';
const BUNDLE_ID_DO_MAC = 'local.nova.ai.mac';
const TEMPO_DO_EMPACOTAMENTO = 900000;

const opcoesDoDistMac = () => pacoteDoApp.scripts['dist:mac'].split(' ').filter((parte) => parte.startsWith('--config.'));

function lerDoPlist(plist, chave) {
  return spawnSync('/usr/libexec/PlistBuddy', ['-c', `Print :${chave}`, plist], { encoding: 'utf8' }).stdout.trim();
}

function conferirOPacoteDoApp(recursos) {
  const arquivo = path.join(recursos, 'app', 'package.json');
  const empacotado = fs.existsSync(arquivo) ? JSON.parse(fs.readFileSync(arquivo, 'utf8')) : {};
  return [
    ['o package.json empacotado continua com o name nova_dsktp, que dá a pasta de dados', empacotado.name === 'nova_dsktp', empacotado.name],
    ['o package.json empacotado não tem productName no topo', !Object.hasOwn(empacotado, 'productName'), empacotado.productName],
  ];
}

function conferirNoMac(saida) {
  const app = path.join(saida, 'mac-arm64', `${NOME}.app`);
  const plist = path.join(app, 'Contents', 'Info.plist');
  if (!fs.existsSync(plist)) return [[`o empacotador gerou ${NOME}.app`, false, fs.readdirSync(saida).join(', ')]];
  return [
    [`o empacotador gerou ${NOME}.app`, true, app],
    ['CFBundleName é Encenario', lerDoPlist(plist, 'CFBundleName') === NOME, lerDoPlist(plist, 'CFBundleName')],
    ['CFBundleExecutable é Encenario', lerDoPlist(plist, 'CFBundleExecutable') === NOME, lerDoPlist(plist, 'CFBundleExecutable')],
    ['CFBundleIdentifier continua local.nova.ai.mac', lerDoPlist(plist, 'CFBundleIdentifier') === BUNDLE_ID_DO_MAC, lerDoPlist(plist, 'CFBundleIdentifier')],
    ...conferirOPacoteDoApp(path.join(app, 'Contents', 'Resources')),
  ];
}

function conferirNoWindows(saida) {
  const pasta = path.join(saida, 'win-unpacked');
  const executavel = path.join(pasta, `${NOME}.exe`);
  return [
    [`o empacotador gerou ${NOME}.exe`, fs.existsSync(executavel), fs.existsSync(pasta) ? fs.readdirSync(pasta).join(', ') : 'sem win-unpacked'],
    ...conferirOPacoteDoApp(path.join(pasta, 'resources')),
  ];
}

const ALVOS = {
  darwin: { argumentos: () => ['--mac', 'dir', '--arm64', ...opcoesDoDistMac()], conferir: conferirNoMac },
  win32: { argumentos: () => ['--win', 'dir', '--x64'], conferir: conferirNoWindows },
};

function ambienteDoEmpacotador() {
  const ambiente = { ...process.env, HOME: os.userInfo().homedir };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  return ambiente;
}

function empacotar(alvo, saida) {
  const registro = path.join(saida, 'empacotar.log');
  const descritor = fs.openSync(registro, 'w');
  const cli = path.join(pastaDoApp, 'node_modules', 'electron-builder', 'cli.js');
  const argumentos = [cli, ...alvo.argumentos(), '--publish', 'never', '--config.npmRebuild=false', `--config.directories.output=${saida}`];
  const resultado = spawnSync(process.execPath, argumentos, { cwd: pastaDoApp, env: ambienteDoEmpacotador(), stdio: ['ignore', descritor, descritor], timeout: TEMPO_DO_EMPACOTAMENTO });
  fs.closeSync(descritor);
  if (resultado.status !== 0) throw new Error(`electron-builder saiu com ${resultado.status}: ${fs.readFileSync(registro, 'utf8').slice(-2000)}`);
}

function principal() {
  const alvo = ALVOS[process.platform];
  if (!alvo) throw new Error(`plataforma sem empacotador nesta prova: ${process.platform}`);
  const saida = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-558-'));
  try {
    empacotar(alvo, saida);
    const conferencias = alvo.conferir(saida);
    conferencias.forEach(([oQue, passou, visto]) => console.log(`${passou ? 'ok' : 'NÃO DEU'} | ${oQue} | ${visto}`));
    return conferencias.every(([, passou]) => passou);
  } finally {
    fs.rmSync(saida, { recursive: true, force: true });
  }
}

try {
  process.exit(principal() ? 0 : 1);
} catch (erro) {
  console.log(`NÃO DEU | empacotar o head | ${erro.message}`);
  process.exit(1);
}
