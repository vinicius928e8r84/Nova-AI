'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RAIZ = path.join(__dirname, '..', '..');
const SCRIPT = path.join(RAIZ, 'interface', 'encenario', 'controle-do-celular.py');
const BUNDLE = path.join(RAIZ, 'app', 'dist', 'assets', 'index-Dun7lr2S.js');
const DE_HOJE = fs.readFileSync(path.join(__dirname, 'fixtures', 'controle-do-celular-antes-do-encenario.txt'), 'utf8');
const SEM_PYTHON = 'precisa de Python 3';

const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});
const opcoes = { skip: !python && SEM_PYTHON };

const ANTES = 'const Jr=1;';
const DEPOIS = 'function iy({isVisible:I}){return null}';
const INICIO_DAS_ABAS_DO_APARELHO = 'c==="controls"&&';

function rodarSobre(texto) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'etapa-do-controle-do-celular-'));
  try {
    const bundle = path.join(pasta, 'bundle.js');
    fs.writeFileSync(bundle, texto);
    const resposta = spawnSync(python, [SCRIPT, bundle], { encoding: 'utf8' });
    return { ...resposta, bundle: fs.readFileSync(bundle, 'utf8') };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

const IP_DE_EXEMPLO = /\b192\.\d+\.\d+\.15\b/g;
const componenteDe = (texto) => texto.slice(texto.indexOf('function III({onClose:I})'), texto.indexOf('function iy({isVisible:I')).replace(IP_DE_EXEMPLO, '<ip>');
const contar = (texto, padrao) => (texto.match(padrao) || []).length;
const abasDoAparelho = (texto) => texto.slice(texto.indexOf(INICIO_DAS_ABAS_DO_APARELHO));

const novo = (() => {
  if (!python) return '';
  const resposta = rodarSobre(ANTES + DE_HOJE + DEPOIS);
  assert.equal(resposta.status, 0, resposta.stderr);
  return resposta.bundle;
})();

test('o script põe no Controle do Celular de hoje o mesmo componente que está no bundle do repositório', opcoes, () => {
  assert.ok(novo.startsWith(ANTES) && novo.endsWith(DEPOIS));
  assert.equal(componenteDe(novo), componenteDe(fs.readFileSync(BUNDLE, 'utf8')));
});

test('a moldura nova fica no palco anil, com ← Painel, a marca, o título, a Plataforma e as abas em linhas', opcoes, () => {
  for (const pedaco of [
    '{id:"controle-do-celular",className:"cc-moldura",children:[',
    'className:"pm-drag encenario palco-camera cc-topo"',
    'onClick:I,className:"pilula",title:"Voltar ao painel",children:"← Painel"',
    'className:"encenario palco-camera cc-lombada"',
    'b.jsxs("h1",{className:"cc-titulo",children:["Controle",b.jsx("br",{}),"do Celular"]})',
    'className:"pilula","aria-pressed":pIsIos',
    'className:"pilula","aria-pressed":!pIsIos',
    'className:"encenario palco-camera cc-abas"',
    'className:"cc-dispositivos space-y-6"',
  ]) assert.ok(novo.includes(pedaco), pedaco);
  for (const aba of ['devices', 'controls', 'apps', 'browser', 'spoofer', 'camspoof']) {
    assert.equal(contar(novo, new RegExp(`className:"linha-fio","aria-pressed":c==="${aba}"`, 'g')), 1, aba);
  }
});

function molduraAoAbrir(texto, largura, altura) {
  const inicio = texto.indexOf('[dl,Jl]=F.useState(') + '[dl,Jl]=F.useState('.length;
  const tamanhoInicial = texto.slice(inicio, texto.indexOf('),[pPlat,pSetPlat]', inicio));
  return new Function('window', `return (${tamanhoInicial})()`)({ innerWidth: largura, innerHeight: altura });
}

test('a moldura gerada abre centrada em até 1440×920, sem ficar menor que o mínimo da janela (800×540) nem sair pelo canto de cima', opcoes, () => {
  assert.deepEqual(molduraAoAbrir(novo, 1920, 1080), { width: 1440, height: 920, x: 240, y: 80 });
  assert.deepEqual(molduraAoAbrir(novo, 1280, 800), { width: 1120, height: 720, x: 80, y: 40 });
  assert.deepEqual(molduraAoAbrir(novo, 960, 620), { width: 800, height: 540, x: 80, y: 40 });
  assert.deepEqual(molduraAoAbrir(novo, 700, 400), { width: 800, height: 540, x: 0, y: 0 });
});

const ESC_DO_APP = 'const xG=Bb=>{Bb.key==="Escape"&&nl()}';
const CONTROLE_NO_APP = 'E&&b.jsx(III,{onClose:()=>C(!1)})';
const JANELAS_DO_ESC = { nI: 'TI', y: 'J', Al: 'Kl', w: 'Q', E: 'C', A: 'B', al: 'vl', N: 'm' };

function escDoApp(abertas) {
  const bundle = fs.readFileSync(BUNDLE, 'utf8');
  const inicio = bundle.indexOf('const nl=()=>{if(nI)');
  const corpo = bundle.slice(inicio, bundle.indexOf(',Hl=window.Capacitor', inicio));
  const fechadas = [];
  const estado = {};
  for (const [aberta, fechar] of Object.entries(JANELAS_DO_ESC)) {
    estado[aberta] = abertas.includes(aberta);
    estado[fechar] = (valor) => fechadas.push([fechar, valor]);
  }
  estado.j = 'tools';
  estado.Gl = () => fechadas.push(['Gl']);
  const nomes = Object.keys(estado);
  new Function(...nomes, `${corpo};nl()`)(...nomes.map((nome) => estado[nome]));
  return fechadas;
}

test('o Esc do app fecha o Controle do Celular quando ele é a janela de cima, e a etapa não põe outro Esc', opcoes, () => {
  const bundle = fs.readFileSync(BUNDLE, 'utf8');
  assert.equal(bundle.split(ESC_DO_APP).length, 2);
  assert.ok(bundle.includes('window.addEventListener("keydown",xG)'));
  assert.equal(bundle.split(CONTROLE_NO_APP).length, 2);
  assert.deepEqual(escDoApp(['E']), [['C', false]]);
  assert.deepEqual(escDoApp(['E', 'A']), [['C', false]]);
  for (const deCima of ['nI', 'y', 'Al', 'w']) {
    assert.deepEqual(escDoApp([deCima, 'E']), [[JANELAS_DO_ESC[deCima], false]], deCima);
  }
  assert.equal(contar(componenteDe(novo), /Escape/g), 0);
});

test('muda o visual e não a função: os mesmos cliques, campos e estados, nenhum canal novo e nada de window.camLive', opcoes, () => {
  const antes = componenteDe(DE_HOJE + DEPOIS);
  const depois = componenteDe(novo);
  for (const padrao of [/onClick:/g, /onChange:/g, /[,{]disabled:/g, /placeholder:/g, /value:/g, /invoke\(/g, /F\.useState\(/g]) {
    assert.equal(contar(depois, padrao), contar(antes, padrao), String(padrao));
  }
  assert.equal(contar(depois, /camLive/g), 0);
  assert.equal(contar(depois, /addEventListener\("keydown"/g), contar(antes, /addEventListener\("keydown"/g));
});

test('as abas que dependem do aparelho (Controles, Aplicativos, Navegador, Identidade simulada e Sequestro de câmera) ficam com o conteúdo de hoje', opcoes, () => {
  assert.equal(abasDoAparelho(componenteDe(novo)), abasDoAparelho(componenteDe(DE_HOJE + DEPOIS)));
});

test('rodar de novo sobre a saída não muda nada', opcoes, () => {
  const resposta = rodarSobre(novo);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.equal(resposta.bundle, novo);
});

const RECUSADOS = {
  'sem o Controle do Celular': [ANTES + DEPOIS, /esperava 1 ocorrência de '\[dl,Jl\]=F\.useState\(\{width:900/],
  'com o topo de outro jeito': [ANTES + DE_HOJE.replace('title:"Voltar aos Recursos"', 'title:"Voltar"') + DEPOIS, /esperava 1 ocorrência de 'b\.jsxs\("div",\{className:"pm-drag flex/],
  'com o Controle do Celular duas vezes': [ANTES + DE_HOJE + DE_HOJE + DEPOIS, /achei 2 e 0/],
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
  assert.match(resposta.stderr, /uso: controle-do-celular\.py <bundle\.js>/);
});
