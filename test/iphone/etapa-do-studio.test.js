'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '..', 'interface', 'encenario', 'studio.py');
const SEM_PYTHON = 'precisa de Python 3';

const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});
const opcoes = { skip: !python && SEM_PYTHON };

const ANTES = 'const Jr=1,';
const DEPOIS = '};function S$(I){return I}';
const INICIO = 'n$=({onClose:I,isVisible:l})=>{';
const MAXIMIZAR_DE_HOJE = 'W=()=>{G(),c?(e==null||e.updateSize({width:1200,height:800}),e==null||e.updatePosition({x:50,y:50}),d(!1)):(e==null||e.updateSize({width:window.innerWidth,height:window.innerHeight}),e==null||e.updatePosition({x:0,y:0}),d(!0))}';
const ESTADO_DE_HOJE = 'children:["Núcleo Pro",b.jsx("span",{className:"text-[9px] md:text-[10px] text-j-cyan/50 ml-2 font-mono uppercase tracking-widest",children:"Ativo"})]';
const DESENHO_DE_HOJE = `const m=typeof window<"u"&&window.innerWidth<768,Y=b.jsxs("span",{${ESTADO_DE_HOJE}});return b.jsx(Ue,{default:{x:50,y:50,width:1200,height:800},children:Y})`;
const studioDeHoje = (corpo) => `${INICIO}${corpo}`;
const CORPO_DE_HOJE = `var s;const{playClick:G}=Gd(),[c,d]=Ol.useState(!1),[e,a]=Ol.useState(null),${MAXIMIZAR_DE_HOJE},N=Ol.useRef(null);if(!l)return null;${DESENHO_DE_HOJE}`;

function rodarSobre(texto, ...extras) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'etapa-do-studio-'));
  try {
    const bundle = path.join(pasta, 'bundle.js');
    fs.writeFileSync(bundle, texto);
    const resposta = spawnSync(python, [SCRIPT, bundle, ...extras], { encoding: 'utf8' });
    return { ...resposta, bundle: fs.readFileSync(bundle, 'utf8') };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

test('o script troca o desenho e o maximizar do Studio de hoje e mantém o que vem antes e depois', opcoes, () => {
  const resposta = rodarSobre(ANTES + studioDeHoje(CORPO_DE_HOJE) + DEPOIS);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.ok(resposta.bundle.startsWith(`const Jr=1,${INICIO}var s;const janelaDoStudio=()=>({x:Math.round(window.innerWidth*.06),`));
  assert.ok(resposta.bundle.includes('N=Ol.useRef(null);if(!l)return null;const m=typeof window<"u"&&window.innerWidth<768,Y=b.jsxs("div",{className:"encenario palco-video studio-palco"'));
  assert.ok(resposta.bundle.includes('W=()=>{G();const j=c?janelaDoStudio():{x:0,y:0,width:window.innerWidth,height:window.innerHeight};'));
  assert.ok(resposta.bundle.includes('b.jsxs("span",{className:"studio-estado",children:["Núcleo Pro"," ativo"]})'));
  assert.ok(resposta.bundle.includes('children:"← Painel"'));
  assert.ok(resposta.bundle.endsWith('disableDragging:c,className:"studio-moldura",children:Y})};function S$(I){return I}'));
  assert.ok(!resposta.bundle.includes('"Ativo"'));
  assert.ok(!resposta.bundle.includes('width:1200,height:800'));
});

const RECUSADOS = {
  'sem o componente do Studio': [ANTES + DEPOIS, /esperava 1 componente do Studio e achei 0/],
  'com dois componentes do Studio': [studioDeHoje(CORPO_DE_HOJE) + DEPOIS + studioDeHoje(CORPO_DE_HOJE) + DEPOIS, /esperava 1 componente do Studio e achei 2/],
  'com o Studio sem o fim de sempre': [ANTES + studioDeHoje(CORPO_DE_HOJE) + '};function Xz(', /não termina em/],
  'com o Studio já no visual novo ou outro no lugar': [ANTES + studioDeHoje('var s;return null') + DEPOIS, /não é o de hoje/],
  'com o Studio sem o maximizar de hoje': [ANTES + studioDeHoje(CORPO_DE_HOJE.replace(MAXIMIZAR_DE_HOJE, 'W=()=>{}')) + DEPOIS, /esperava 1 trecho do Studio de hoje e achei 0/],
  'com o Studio sem o var s; do começo': [ANTES + studioDeHoje(CORPO_DE_HOJE.replace('var s;', '')) + DEPOIS, /não começa com/],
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
  assert.match(resposta.stderr, /uso: studio\.py <bundle\.js>/);
});
