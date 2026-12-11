'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { recursosDoAppNoMac } = require('../../app-instalado-no-mac');

const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const COMANDO = path.join(raiz, 'interface', 'aplicar-patches.py');
const BUNDLE_INSTALADO_NO_MAC = path.join(recursosDoAppNoMac(), 'app', 'dist', 'assets', 'index-Dun7lr2S.js');

const bundles = [
  path.join(raiz, 'app', 'dist', 'assets', 'index-Dun7lr2S.js'),
  path.join(raiz, 'interface', 'dist', 'index-Dun7lr2S.patched.js'),
  BUNDLE_INSTALADO_NO_MAC,
];

function acharPython() {
  const python = ['python3', 'python'].find(nome => spawnSync(nome, ['--version']).status === 0);
  if (!python) throw new Error('precisa de Python 3');
  return python;
}

function comandoDevolveIgual(python, entrada, saida) {
  const resposta = spawnSync(python, [COMANDO, entrada, saida], { encoding: 'utf8' });
  const igual = resposta.status === 0 && fs.readFileSync(saida).equals(fs.readFileSync(entrada));
  console.log(`${igual ? 'igual' : 'DIFERENTE'}: ${entrada} (código ${resposta.status})`);
  return igual ? null : `${entrada}\n${resposta.stderr}`;
}

function bundlesQueOComandoMudou(python, pasta) {
  const presentes = bundles.filter(entrada => fs.existsSync(entrada));
  for (const ausente of bundles.filter(entrada => !presentes.includes(entrada))) console.log(`não existe nesta máquina: ${ausente}`);
  return presentes
    .map((entrada, indice) => comandoDevolveIgual(python, entrada, path.join(pasta, `saida-${indice}.js`)))
    .filter(Boolean);
}

const python = acharPython();
const pasta = fs.mkdtempSync(path.join(process.env.NOVA_LOTE_DADOS || os.tmpdir(), 'prova-413-'));
let falhas;
try {
  falhas = bundlesQueOComandoMudou(python, pasta);
} finally {
  fs.rmSync(pasta, { recursive: true, force: true });
}
if (falhas.length) throw new Error(`o comando mudou ou recusou o bundle:\n${falhas.join('\n')}`);
