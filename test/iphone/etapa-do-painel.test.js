'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '..', 'interface', 'encenario', 'painel.py');
const SEM_PYTHON = 'precisa de Python 3';

const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});
const opcoes = { skip: !python && SEM_PYTHON };

const ANTES = 'const Jr=1;function ZII(){return b.jsxs("div",{children:[b.jsx("div",{}),';
const CABECALHO = 'b.jsxs("header",{className:"h-14 flex items-center justify-between px-3 sm:px-8 shrink-0"}),';
const PAINEL_DE_HOJE = 'b.jsxs("main",{children:[b.jsx("span",{children:"TODOS OS RECURSOS DESBLOQUEADOS"})]}),';
const DEPOIS = 'b.jsxs("nav",{className:"md:hidden h-14 bg-[#060C13]/98"}),al&&b.jsx(uX,{})]})}';

function rodarSobre(texto, ...extras) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'etapa-do-painel-'));
  try {
    const bundle = path.join(pasta, 'bundle.js');
    fs.writeFileSync(bundle, texto);
    const resposta = spawnSync(python, [SCRIPT, bundle, ...extras], { encoding: 'utf8' });
    return { ...resposta, bundle: fs.readFileSync(bundle, 'utf8') };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

test('o script troca o bloco do cabeçalho até a barra de baixo pela chamada do painel e põe o componente antes da janela principal', opcoes, () => {
  const resposta = rodarSobre(ANTES + CABECALHO + PAINEL_DE_HOJE + DEPOIS);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.ok(resposta.bundle.startsWith('const Jr=1;const PainelDoEncenario=I=>{'));
  assert.ok(resposta.bundle.includes('};function ZII(){return b.jsxs("div",{children:[b.jsx("div",{}),b.jsx(PainelDoEncenario,{criarVideo:'));
  assert.ok(resposta.bundle.endsWith(`abrirAjustes:()=>{oG(),vl(!0)},cameraLigada:Ll}),${DEPOIS}`));
  assert.ok(!resposta.bundle.includes('TODOS OS RECURSOS DESBLOQUEADOS'));
  assert.ok(!resposta.bundle.includes('b.jsxs("header",{className:"h-14'));
});

const RECUSADOS = {
  'sem a janela principal': [CABECALHO + PAINEL_DE_HOJE + DEPOIS, /esperava 1 componente da janela principal e achei 0/],
  'sem o cabeçalho do painel': [ANTES + PAINEL_DE_HOJE + DEPOIS, /esperava 1 cabeçalho do painel e achei 0/],
  'sem a barra de baixo do celular': [ANTES + CABECALHO + PAINEL_DE_HOJE + 'al&&b.jsx(uX,{})]})}', /esperava 1 barra de baixo do celular e achei 0/],
  'com a barra de baixo antes do cabeçalho': [ANTES + DEPOIS + CABECALHO + PAINEL_DE_HOJE, /a barra de baixo do celular vem antes do cabeçalho/],
  'com outro painel no lugar do de hoje': [ANTES + CABECALHO + 'b.jsxs("main",{}),' + DEPOIS, /não é o painel de hoje/],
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
  assert.match(resposta.stderr, /uso: painel\.py <bundle\.js>/);
});
