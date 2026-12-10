'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RAIZ = path.join(__dirname, '..', '..');
const SCRIPT = path.join(RAIZ, 'interface', 'ajustes-na-janela-larga', 'aplicar.py');
const BUNDLE = path.join(RAIZ, 'app', 'dist', 'assets', 'index-Dun7lr2S.js');
const SEM_PYTHON = 'precisa de Python 3';

const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});
const opcoes = { skip: !python && SEM_PYTHON };

const BOTAO_DA_JANELA_ESTREITA = 'b.jsx("button",{onClick:()=>{oG(),vl(!0)},className:"p-2 rounded-xl md:hidden",title:"Ajustes",children:b.jsx(ea,{size:15})})';
const COLUNA_DE_STATUS = 'b.jsxs("div",{children:[b.jsx(eII,{}),b.jsxs("div",{children:[b.jsxs("button",{children:[b.jsx(hW,{size:15})," NOVA STUDIO"]})';
const FIM_DA_COLUNA = ']})]}),b.jsxs("div",{className:`${j==="tools"?"flex":"hidden"} md:flex md:col-span-7 flex-1`})';
const BOTAO_NOVO = ',b.jsxs("button",{onClick:()=>{oG(),vl(!0)},className:"hidden md:flex py-3 px-4 items-center justify-center gap-2.5 rounded-xl border border-white/10 bg-[#0A1118] text-white/60 hover:text-white hover:bg-[#0c1a25] hover:border-j-cyan/40 transition-all tracking-widest uppercase text-[12.5px] shadow-md active:scale-95",style:{fontFamily:"\'Righteous\', cursive"},children:[b.jsx(ea,{size:15}),"Ajustes"]})';

function rodarSobre(texto) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'etapa-dos-ajustes-'));
  try {
    const bundle = path.join(pasta, 'bundle.js');
    fs.writeFileSync(bundle, texto);
    const resposta = spawnSync(python, [SCRIPT, bundle], { encoding: 'utf8' });
    return { ...resposta, bundle: fs.readFileSync(bundle, 'utf8') };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

test('o script põe o botão de Ajustes da janela larga por último na coluna de status e não mexe no da janela estreita', opcoes, () => {
  const resposta = rodarSobre(BOTAO_DA_JANELA_ESTREITA + COLUNA_DE_STATUS + FIM_DA_COLUNA);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.equal(resposta.bundle, BOTAO_DA_JANELA_ESTREITA + COLUNA_DE_STATUS + BOTAO_NOVO + FIM_DA_COLUNA);
});

const RECUSADOS = {
  'sem o botão da janela estreita que abre os Ajustes por vl': [BOTAO_DA_JANELA_ESTREITA.replace('vl(!0)', 'vI(!0)') + COLUNA_DE_STATUS + FIM_DA_COLUNA, /esperava 1 botão de Ajustes da janela estreita e achei 0/],
  'com o botão da janela estreita sem o ícone ea': [BOTAO_DA_JANELA_ESTREITA.replace('b.jsx(ea,', 'b.jsx(Ra,') + COLUNA_DE_STATUS + FIM_DA_COLUNA, /esperava 1 fim do botão de Ajustes da janela estreita e achei 0/],
  'sem o fim da coluna de status': [BOTAO_DA_JANELA_ESTREITA + COLUNA_DE_STATUS, /esperava 1 fim da coluna de status e achei 0/],
  'com dois fins da coluna de status': [BOTAO_DA_JANELA_ESTREITA + COLUNA_DE_STATUS + FIM_DA_COLUNA + FIM_DA_COLUNA, /esperava 1 fim da coluna de status e achei 2/],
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
  assert.match(resposta.stderr, /uso: aplicar\.py <bundle\.js>/);
});

test('o texto do bundle montado pelo comando tem um botão de Ajustes escondido só abaixo de md e outro só de md para cima, os dois no topo do painel, que os abre por vl(!0)', () => {
  const bundle = fs.readFileSync(BUNDLE, 'utf8');
  const botoes = [...bundle.matchAll(/b\.jsxs?\("button",\{type:"button",onClick:I\.abrirAjustes,className:"([^"]*)"/g)].map(([, classes]) => classes.split(' '));
  assert.equal(botoes.length, 2);
  assert.deepEqual(botoes.map(classes => classes.filter(classe => ['hidden', 'md:hidden', 'md:flex'].includes(classe))), [['hidden', 'md:flex'], ['md:hidden']]);
  assert.equal(bundle.split('abrirAjustes:()=>{oG(),vl(!0)}').length, 2);
});
