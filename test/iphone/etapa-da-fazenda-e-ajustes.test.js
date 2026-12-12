'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RAIZ = path.join(__dirname, '..', '..');
const FAZENDA = path.join(RAIZ, 'interface', 'encenario', 'fazenda.py');
const AJUSTES = path.join(RAIZ, 'interface', 'encenario', 'ajustes.py');
const SEM_PYTHON = 'precisa de Python 3';

const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});
const opcoes = { skip: !python && SEM_PYTHON };

const FAZENDA_DE_HOJE = 'if(!I)return null;const kl=U.size>0?1:2,hG=b.jsxs("div",{className:`flex flex-col w-full h-full bg-[#060C13]/99 x`,children:[b.jsx("span",{children:"Fazenda de Navegadores"}),b.jsx("span",{className:"hidden sm:inline text-[9px] y",children:"Automação"})]});return rG?hG:null};function III({onClose:I}){}';
const AJUSTES_DE_HOJE = 'const uX=({isOpen:I,onClose:l,initialSection:G="general",license:c,onLicenseUpdated:d})=>{const e=1;return I?b.jsxs("div",{className:"fixed inset-0 z-[200] flex items-center justify-center bg-black/85 z",children:[b.jsx("span",{children:"Central de Controle"})]}):null};const Zz=2;';

function rodarSobre(script, texto) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'etapa-da-fazenda-e-ajustes-'));
  try {
    const bundle = path.join(pasta, 'bundle.js');
    fs.writeFileSync(bundle, texto);
    const resposta = spawnSync(python, [script, bundle], { encoding: 'utf8' });
    return { ...resposta, bundle: fs.readFileSync(bundle, 'utf8') };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

test('a Fazenda vira o palco em tela cheia, sem a janela solta, com Esc e ← Painel no onClose', opcoes, () => {
  const resposta = rodarSobre(FAZENDA, FAZENDA_DE_HOJE);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.ok(resposta.bundle.includes('className:"encenario palco-aberto tela-da-fazenda"'));
  assert.ok(resposta.bundle.includes('pE.key==="Escape"&&(O?lI(null):l())'));
  assert.ok(resposta.bundle.includes('onClick:l,children:"← Painel"'));
  assert.ok(resposta.bundle.endsWith(']});return hG};function III({onClose:I}){}'));
  assert.ok(!resposta.bundle.includes('return rG?'));
  assert.ok(!resposta.bundle.includes('bg-[#060C13]'));
});

test('os Ajustes viram o palco solto com o véu que fecha, Esc, ← Painel e o guia do YouTube num details', opcoes, () => {
  const resposta = rodarSobre(AJUSTES, AJUSTES_DE_HOJE);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.ok(resposta.bundle.includes('b.jsx("div",{className:"encenario-veu",onClick:l})'));
  assert.ok(resposta.bundle.includes('pE.key==="Escape"&&l()'));
  assert.ok(resposta.bundle.includes('onClick:()=>{XG(),l()},title:"Voltar",children:"← Painel"'));
  assert.ok(resposta.bundle.includes('b.jsx("summary",{children:"Setup Guide / Tareeqa"})'));
  assert.ok(resposta.bundle.endsWith(':null};const Zz=2;'));
  assert.ok(!resposta.bundle.includes('bg-black/85'));
});

test('no Automação do YouTube os campos vêm antes do guia e o guia antes da escolha do vídeo', opcoes, () => {
  const { bundle } = rodarSobre(AJUSTES, AJUSTES_DE_HOJE);
  const posicao = trecho => bundle.indexOf(trecho);
  assert.ok(posicao('placeholder:"Digite sua Chave de API do Gemini..."') > 0);
  assert.ok(posicao('placeholder:"Digite sua Chave de API do Gemini..."') < posicao('placeholder:"Cole aqui o conteúdo JSON bruto do client_secret.json..."'));
  assert.ok(posicao('placeholder:"Cole aqui o conteúdo JSON bruto do client_secret.json..."') < posicao('"Setup Guide / Tareeqa"'));
  assert.ok(posicao('"Setup Guide / Tareeqa"') < posicao('children:"Escolher Vídeo"'));
});

const RECUSADOS = {
  'a Fazenda sem o retorno vazio': [FAZENDA, FAZENDA_DE_HOJE.replace('if(!I)return null;', ''), /esperava 1 retorno vazio da fazenda e achei 0/],
  'a Fazenda sem o fim de sempre': [FAZENDA, FAZENDA_DE_HOJE.replace('function III', 'function JJJ'), /não termina em/],
  'a Fazenda com outro cabeçalho': [FAZENDA, FAZENDA_DE_HOJE.replace('Fazenda de Navegadores', 'Outra tela'), /não é a de hoje/],
  'a Fazenda duas vezes': [FAZENDA, FAZENDA_DE_HOJE + FAZENDA_DE_HOJE, /esperava 1 início da tela da fazenda e achei 2/],
  'os Ajustes sem o componente': [AJUSTES, AJUSTES_DE_HOJE.replace('const uX=', 'const vX='), /esperava 1 componente dos Ajustes e achei 0/],
  'os Ajustes sem o fim de sempre': [AJUSTES, AJUSTES_DE_HOJE.replace('}):null}', '})}'), /não termina em/],
  'os Ajustes com outra barra lateral': [AJUSTES, AJUSTES_DE_HOJE.replace('Central de Controle', 'Outra central'), /não é a de hoje/],
};

for (const [caso, [script, texto, mensagem]] of Object.entries(RECUSADOS)) {
  test(`o script recusa ${caso}, diz o motivo e não grava nada`, opcoes, () => {
    const resposta = rodarSobre(script, texto);
    assert.equal(resposta.status, 1);
    assert.match(resposta.stderr, mensagem);
    assert.equal(resposta.bundle, texto);
  });
}

for (const [script, nome] of [[FAZENDA, 'fazenda.py'], [AJUSTES, 'ajustes.py']]) {
  test(`sem o caminho do bundle o ${nome} mostra o uso e sai com 2`, opcoes, () => {
    const resposta = spawnSync(python, [script], { encoding: 'utf8' });
    assert.equal(resposta.status, 2);
    assert.match(resposta.stderr, new RegExp(`uso: ${nome.replace('.', '\\.')} <bundle\\.js>`));
  });
}

test('o bundle do repositório mantém cada campo e botão das duas telas com o mesmo estado e o mesmo canal', opcoes, () => {
  const bundle = fs.readFileSync(path.join(RAIZ, 'app', 'dist', 'assets', 'index-Dun7lr2S.js'), 'utf8');
  const MESMOS = [
    'value:W,onChange:WI=>N(WI.target.value),placeholder:"PROVISIONED_ENDPOINT"',
    'onClick:fG,disabled:II',
    'value:Q,onChange:WI=>g(WI.target.value),placeholder:"Digite sua Chave de API do Gemini..."',
    'value:v,onChange:WI=>E(WI.target.value),placeholder:"Cole aqui o conteúdo JSON bruto do client_secret.json..."',
    'ol.invoke("save-youtube-settings",{geminiKey:Q,clientSecret:v,selectedVideoPath:C,selectedThumbnailPath:J})',
    'ol.invoke("run-youtube-pipeline",{videoPath:C,thumbnailPath:J})',
    'ol.invoke("select-media-file","video")',
    'ol.invoke("select-media-file","image")',
    'value:Y,onChange:NI=>s(NI.target.value)',
    'onClick:cl,children:[b.jsx("span",{children:"Parar fazenda"})',
    'onClick:II,children:[b.jsx("span",{children:"Iniciar fazenda"})',
    'onClick:ul,children:"Cópia de segurança"',
    'onClick:Rl,children:["Restaurar"]',
    'onClick:M,children:"Adicionar perfil"',
    'onClick:()=>LI([]),children:"Limpar"',
  ];
  const faltam = MESMOS.filter(trecho => bundle.split(trecho).length !== 2);
  assert.deepEqual(faltam, []);
  const fazenda = bundle.slice(bundle.indexOf(',$$=({isVisible:I'), bundle.indexOf('function III({onClose:I})'));
  const ajustes = bundle.slice(bundle.indexOf('const uX=({isOpen:I'), bundle.indexOf(':null}', bundle.indexOf('tela-dos-ajustes')));
  assert.ok(fazenda.length > 0 && ajustes.length > 0);
  assert.ok(!fazenda.includes('camLive') && !ajustes.includes('camLive'));
});
