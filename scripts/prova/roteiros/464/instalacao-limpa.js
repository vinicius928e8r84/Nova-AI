'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const raiz = process.cwd();
const noWindows = process.platform === 'win32';
const SEM_USO = ['better-sqlite3', 'nodemailer', path.join('@supabase', 'supabase-js')];
const BINARIO_DO_ELECTRON_NO_MAC = 'Electron.app/Contents/MacOS/Electron';

function rodar(programa, args, cwd) {
  const r = spawnSync(programa, args, { cwd, stdio: 'inherit', shell: noWindows });
  if (r.status !== 0) throw new Error(`${programa} ${args.join(' ')} saiu com ${r.status ?? r.error}`);
}

function clonarLimpo(destino) {
  const commit = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: raiz, encoding: 'utf8' }).stdout.trim();
  rodar('git', ['clone', '--no-checkout', '--no-hardlinks', raiz, destino], raiz);
  rodar('git', ['checkout', '--detach', commit], destino);
}

function acharOZipBaixado(cacheDoElectron, nomeDoZip) {
  if (!fs.existsSync(cacheDoElectron)) return null;
  const achados = fs.readdirSync(cacheDoElectron)
    .map(pasta => path.join(cacheDoElectron, pasta, nomeDoZip))
    .filter(zip => fs.existsSync(zip));
  return achados[0] ?? null;
}

function terminarAExtracaoNoMac(pastaDoElectron, cacheDoElectron = path.join(os.homedir(), 'Library', 'Caches', 'electron')) {
  const { version } = JSON.parse(fs.readFileSync(path.join(pastaDoElectron, 'package.json'), 'utf8'));
  const nomeDoZip = `electron-v${version}-darwin-${process.arch}.zip`;
  const zip = acharOZipBaixado(cacheDoElectron, nomeDoZip);
  if (!zip) throw new Error(`o postinstall do electron não baixou ${nomeDoZip} em ${cacheDoElectron}`);
  const dist = path.join(pastaDoElectron, 'dist');
  fs.rmSync(dist, { recursive: true, force: true });
  rodar('/usr/bin/ditto', ['-x', '-k', zip, dist], pastaDoElectron);
  fs.writeFileSync(path.join(pastaDoElectron, 'path.txt'), BINARIO_DO_ELECTRON_NO_MAC);
}

function garantirOElectronExtraido(modulos, plataforma = process.platform) {
  const pastaDoElectron = path.resolve(modulos, 'electron');
  if (fs.existsSync(path.join(pastaDoElectron, 'path.txt'))) return;
  if (plataforma !== 'darwin') throw new Error('o electron não foi extraído');
  terminarAExtracaoNoMac(pastaDoElectron);
  if (!fs.existsSync(path.join(pastaDoElectron, 'dist', BINARIO_DO_ELECTRON_NO_MAC))) throw new Error('o electron não foi extraído nem do zip baixado');
}

function conferirInstalacao(app) {
  const modulos = path.join(app, 'node_modules');
  garantirOElectronExtraido(modulos);
  const sobrou = SEM_USO.filter(nome => fs.existsSync(path.join(modulos, nome)));
  if (sobrou.length) throw new Error(`instalou o que saiu: ${sobrou.join(', ')}`);
}

function main() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-464-'));
  try {
    const clone = path.join(pasta, 'clone');
    clonarLimpo(clone);
    const app = path.join(clone, 'app');
    rodar('npm', ['ci'], app);
    conferirInstalacao(app);
    console.log('npm ci num clone limpo terminou e o electron foi extraído, sem better-sqlite3, nodemailer nem supabase');
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 5 });
  }
}

if (require.main === module) main();

module.exports = { acharOZipBaixado, garantirOElectronExtraido };
