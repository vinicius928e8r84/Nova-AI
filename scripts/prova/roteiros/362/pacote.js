'use strict';

const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { CASA, HOMEBREW, RAIZ, criarPasta } = require('./comum');

const PASTA_DOS_PACOTES = path.join(CASA, 'nova-lote1-pacotes');
const NOME_DO_PACOTE = 'Nova AI Lote1';
const CACHE_DO_PLAYWRIGHT = path.join(CASA, 'Library', 'Caches', 'ms-playwright');
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const TEMPO_DA_MONTAGEM_EM_MS = 840000;

const arvoreDoApp = () => execFileSync('git', ['rev-parse', 'HEAD:app'], { cwd: RAIZ, encoding: 'utf8' }).trim();

function levarAsFerramentasUsb(app) {
  fs.rmSync(path.join(app, 'resources', 'ios-tools'), { recursive: true, force: true });
  const ferramentas = criarPasta(app, 'resources', 'ios-tools', 'bin');
  for (const nome of FERRAMENTAS_USB) fs.copyFileSync(path.join(HOMEBREW, nome), path.join(ferramentas, nome));
  fs.rmSync(path.join(app, 'browsers'), { recursive: true, force: true });
  criarPasta(app, 'browsers');
}

function levarOChromiumParaODentroDoPacote(recursos) {
  const chromium = fs.readdirSync(CACHE_DO_PLAYWRIGHT).filter(nome => /^chromium-\d+$/.test(nome)).sort().pop();
  execFileSync('ditto', [path.join(CACHE_DO_PLAYWRIGHT, chromium), path.join(recursos, 'browsers', chromium)]);
}

function abrirPeloCondutor(recursos) {
  const app = path.join(recursos, 'app');
  fs.writeFileSync(path.join(app, 'entrada-da-prova.js'), "'use strict';\nif (process.env.NOVA_LOTE1_CONDUTOR) require(process.env.NOVA_LOTE1_CONDUTOR);\nrequire('./electron/main.js');\n");
  const pacote = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ ...pacote, main: 'entrada-da-prova.js' }, null, 2));
}

function montarOPacote(destino) {
  const app = path.join(RAIZ, 'app');
  levarAsFerramentasUsb(app);
  const montagem = spawnSync('npx', ['electron-builder', '--mac', 'dir', '--arm64', '--config.appId=local.nova.ai.lote1', `--config.productName=${NOME_DO_PACOTE}`, `--config.directories.output=${destino}`], {
    cwd: app, env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false', ELECTRON_CACHE: path.join(CASA, 'Library', 'Caches', 'electron'), ELECTRON_BUILDER_CACHE: path.join(CASA, 'Library', 'Caches', 'electron-builder') }, encoding: 'utf8', timeout: TEMPO_DA_MONTAGEM_EM_MS,
  });
  if (montagem.status !== 0) throw new Error(`o electron-builder saiu com ${montagem.status}: ${`${montagem.stdout}${montagem.stderr}`.slice(-800)}`);
}

function garantirOPacote() {
  const destino = path.join(PASTA_DOS_PACOTES, arvoreDoApp());
  const bundle = path.join(destino, 'mac-arm64', `${NOME_DO_PACOTE}.app`);
  const recursos = path.join(bundle, 'Contents', 'Resources');
  if (!fs.existsSync(bundle)) {
    montarOPacote(destino);
    levarOChromiumParaODentroDoPacote(recursos);
    abrirPeloCondutor(recursos);
  }
  return { bundle, executavel: path.join(bundle, 'Contents', 'MacOS', NOME_DO_PACOTE), recursos };
}

module.exports = { garantirOPacote };
