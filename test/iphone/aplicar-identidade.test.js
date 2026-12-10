'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '..', 'interface', 'controle-do-celular', 'iphone', 'aplicar-identidade.py');
const SEM_PYTHON = 'precisa de Python 3';

const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});
const opcoes = { skip: !python && SEM_PYTHON };

const ROTULO = 'b.jsx("label",{className:"text-[8px] font-bold text-white/30 uppercase tracking-widest mb-1 block",children:"Latitude"})';
const COORDENADAS = `b.jsxs("div",{className:"grid grid-cols-2 gap-2",children:[b.jsxs("div",{children:[${ROTULO}]})]})`;
const COORDENADAS_OCULTAS = `b.jsxs("div",{className:"grid grid-cols-2 gap-2",style:{display:"none"},children:[b.jsxs("div",{children:[${ROTULO}`;
const COLUNA_OCULTA = 'b.jsxs("div",{className:"space-y-3",style:{display:"none"},children:[';

const BUNDLE_SEM_IDENTIDADE = [
  'const F={useState:pV=>[pV,()=>{}]};',
  'const pProxyX={},pIdiomas=[["en-US","Inglês","en_US"],["zh-Hant","Chinês (tradicional)","zh_TW"]],',
  '[pLangConfirm,pSetLangConfirm]=F.useState(!1);',
  'const tela=()=>b.jsxs("div",{children:[b.jsxs("div",{className:"grid grid-cols-2 gap-5",children:[',
  `b.jsxs("div",{className:"space-y-3",children:[${COORDENADAS}]}),`,
  'b.jsxs("div",{className:"space-y-3",children:[]})]})]});',
].join('');

function aplicarSobre(texto) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aplicar-identidade-'));
  try {
    const alvo = path.join(pasta, 'bundle.mjs');
    fs.writeFileSync(alvo, texto);
    const resposta = spawnSync(python, [SCRIPT, alvo, '--aplicar'], { encoding: 'utf8' });
    return { ...resposta, bundle: fs.readFileSync(alvo, 'utf8') };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

const rodarNoNode = (codigo) => spawnSync(process.execPath, ['--input-type=module', '-e', codigo], { encoding: 'utf8' });

test('o bundle de partida da fixture é JavaScript válido', () => {
  const resposta = rodarNoNode(BUNDLE_SEM_IDENTIDADE);
  assert.equal(resposta.status, 0, resposta.stderr);
});

test('num bundle sem a identidade o script aplica as três partes e o bundle continua válido', opcoes, () => {
  const resposta = aplicarSobre(BUNDLE_SEM_IDENTIDADE);
  assert.equal(resposta.status, 0, resposta.stdout + resposta.stderr);
  assert.match(resposta.stdout, /ID2 ok/);
  assert.match(resposta.stdout, /ID3 ok/);
  const conferencia = rodarNoNode(resposta.bundle);
  assert.equal(conferencia.status, 0, conferencia.stderr);
});

test('o mapa de país para idioma fica declarado fora da lista de idiomas', opcoes, () => {
  const { bundle } = aplicarSobre(BUNDLE_SEM_IDENTIDADE);
  const resposta = rodarNoNode(`${bundle}\nprocess.stdout.write(JSON.stringify([pIdiomas.length,pPaisIdioma("BR")]));`);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.deepEqual(JSON.parse(resposta.stdout), [2, 'pt-BR']);
});

test('as coordenadas do painel novo ficam à vista e só as da coluna antiga se escondem', opcoes, () => {
  const { bundle } = aplicarSobre(BUNDLE_SEM_IDENTIDADE);
  const colunaAntiga = bundle.indexOf(COLUNA_OCULTA);
  assert.ok(colunaAntiga > 0);
  assert.equal(bundle.split(COORDENADAS_OCULTAS).length, 2);
  assert.ok(bundle.indexOf(COORDENADAS_OCULTAS) > colunaAntiga);
  assert.ok(bundle.indexOf(COORDENADAS.slice(0, 60)) < colunaAntiga);
});

test('rodar de novo sobre o bundle já remendado não muda nada', opcoes, () => {
  const primeira = aplicarSobre(BUNDLE_SEM_IDENTIDADE);
  const segunda = aplicarSobre(primeira.bundle);
  assert.equal(segunda.status, 0, segunda.stdout);
  assert.match(segunda.stdout, /nada a fazer/);
  assert.equal(segunda.bundle, primeira.bundle);
});
