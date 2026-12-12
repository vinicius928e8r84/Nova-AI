'use strict';

const { spawnSync } = require('child_process');
const path = require('path');

const RAIZ = path.resolve(process.env.NOVA_LOTE_RAIZ || path.join(__dirname, '..', '..', '..', '..'));
const TEMPO_DA_PROVA = 180000;

const eletron = require(path.join(RAIZ, 'app', 'node_modules', 'electron'));
const env = { ...process.env, NOVA_LOTE_RAIZ: RAIZ };
delete env.ELECTRON_RUN_AS_NODE;
const feito = spawnSync(eletron, [path.join(__dirname, 'condutor.js'), '--use-mock-keychain'], { env, encoding: 'utf8', timeout: TEMPO_DA_PROVA });
process.stdout.write(feito.stdout || '');
process.stderr.write(feito.stderr || '');
if (feito.status !== 0) {
  console.error(`o Electron saiu com ${feito.status} ${feito.error || ''}`);
  process.exit(1);
}
