'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const raiz = process.cwd();
const noWindows = process.platform === 'win32';
const SEM_USO = ['better-sqlite3', 'nodemailer', path.join('@supabase', 'supabase-js')];

function rodar(programa, args, cwd) {
  const r = spawnSync(programa, args, { cwd, stdio: 'inherit', shell: noWindows });
  if (r.status !== 0) throw new Error(`${programa} ${args.join(' ')} saiu com ${r.status ?? r.error}`);
}

function clonarLimpo(destino) {
  const commit = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: raiz, encoding: 'utf8' }).stdout.trim();
  rodar('git', ['clone', '--no-checkout', '--no-hardlinks', raiz, destino], raiz);
  rodar('git', ['checkout', '--detach', commit], destino);
}

function conferirInstalacao(app) {
  const modulos = path.join(app, 'node_modules');
  if (!fs.existsSync(path.join(modulos, 'electron', 'path.txt'))) throw new Error('o electron não foi extraído');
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

main();
