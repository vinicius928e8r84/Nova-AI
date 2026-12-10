'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const COMANDO = path.join(raiz, 'interface', 'aplicar-patches.py');
const BUNDLE_LIMPO = '1b45c3f:MAC/controle-celular-plataformas/reservas/index-Dun7lr2S.antes-20261104.js';
const PAINEL_DA_IDENTIDADE = ['children:"Nome do modelo"', '"zh_TW"]],pPaisIdioma=', 'style:{display:"none"},children:[b.jsxs("div",{children:[b.jsx("label"'];

function acharPython() {
  const python = ['python3', 'python'].find(nome => spawnSync(nome, ['--version']).status === 0);
  if (!python) throw new Error('precisa de Python 3');
  return python;
}

function extrairBundleLimpo(destino) {
  const resposta = spawnSync('git', ['-C', raiz, 'show', BUNDLE_LIMPO], { maxBuffer: 64 * 1024 * 1024 });
  if (resposta.status !== 0) throw new Error(`não achei o bundle limpo no histórico: ${resposta.stderr}`);
  fs.writeFileSync(destino, resposta.stdout);
}

function montarDoLimpo(pasta) {
  const entrada = path.join(pasta, 'limpo.js');
  const saida = path.join(pasta, 'saida.js');
  extrairBundleLimpo(entrada);
  const resposta = spawnSync(acharPython(), [COMANDO, entrada, saida], { encoding: 'utf8' });
  console.log(resposta.stdout.trim());
  if (resposta.status !== 0) throw new Error(`o comando recusou o bundle limpo (código ${resposta.status}):\n${resposta.stderr}`);
  return fs.readFileSync(saida, 'utf8');
}

const pasta = fs.mkdtempSync(path.join(process.env.NOVA_LOTE_DADOS || os.tmpdir(), 'prova-538-'));
let montado;
try {
  montado = montarDoLimpo(pasta);
} finally {
  fs.rmSync(pasta, { recursive: true, force: true });
}
const faltam = PAINEL_DA_IDENTIDADE.filter(trecho => !montado.includes(trecho));
if (faltam.length) throw new Error(`o bundle montado do limpo está sem: ${faltam.join(' | ')}`);
console.log('ok: o bundle limpo passou por todas as etapas, passa no node --check e tem o painel da identidade');
