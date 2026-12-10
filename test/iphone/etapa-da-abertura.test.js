'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '..', 'interface', 'encenario', 'abertura.py');
const SEM_PYTHON = 'precisa de Python 3';

const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});
const opcoes = { skip: !python && SEM_PYTHON };

const ANTES = 'const Jr=1;';
const DEPOIS = '};var Rm={exports:{}},lu={};';
const ABERTURA_DE_HOJE = 'EQ=({onFinished:I})=>{const[l,G]=F.useState(0);return b.jsx("span",{children:"CARGA.SISTEMA"})';

function rodarSobre(texto, ...extras) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'etapa-da-abertura-'));
  try {
    const bundle = path.join(pasta, 'bundle.js');
    fs.writeFileSync(bundle, texto);
    const resposta = spawnSync(python, [SCRIPT, bundle, ...extras], { encoding: 'utf8' });
    return { ...resposta, bundle: fs.readFileSync(bundle, 'utf8') };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

test('o script troca só o corpo da abertura de hoje e mantém o onFinished e o que vem antes e depois', opcoes, () => {
  const resposta = rodarSobre(ANTES + ABERTURA_DE_HOJE + DEPOIS);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.ok(resposta.bundle.startsWith('const Jr=1;EQ=({onFinished:I})=>{const[l,G]=F.useState("");F.useEffect('));
  assert.ok(resposta.bundle.endsWith('children:l&&`versão ${l}`})]})};var Rm={exports:{}},lu={};'));
  assert.ok(!resposta.bundle.includes('CARGA.SISTEMA'));
  assert.ok(resposta.bundle.includes('b.jsx("span",{children:"Encenario"})'));
});

const RECUSADOS = {
  'sem o componente da abertura': ['const Jr=1;' + DEPOIS, /esperava 1 componente da abertura e achei 0/],
  'com dois componentes da abertura': [ABERTURA_DE_HOJE + DEPOIS + ABERTURA_DE_HOJE + DEPOIS, /esperava 1 componente da abertura e achei 2/],
  'com a abertura sem o fim de sempre': [ANTES + ABERTURA_DE_HOJE + '};var Xm={};', /não termina em/],
  'com outra abertura no lugar da de hoje': [ANTES + 'EQ=({onFinished:I})=>{return null' + DEPOIS, /não é o de hoje: esperava 1 children:"CARGA.SISTEMA" e achei 0/],
};

for (const [caso, [texto, mensagem]] of Object.entries(RECUSADOS)) {
  test(`o script recusa o bundle ${caso}, diz o motivo e não grava nada`, opcoes, () => {
    const resposta = rodarSobre(texto);
    assert.equal(resposta.status, 1);
    assert.match(resposta.stderr, mensagem);
    assert.equal(resposta.bundle, texto);
  });
}

test('sem o caminho do bundle o script mostra o uso e sai com 2', opcoes, () => {
  const resposta = spawnSync(python, [SCRIPT], { encoding: 'utf8' });
  assert.equal(resposta.status, 2);
  assert.match(resposta.stderr, /uso: abertura\.py <bundle\.js>/);
});
