'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RAIZ = path.join(__dirname, '..', '..');
const SCRIPT = path.join(RAIZ, 'interface', 'encenario', 'criar_video.py');
const BUNDLE = path.join(RAIZ, 'app', 'dist', 'assets', 'index-Dun7lr2S.js');
const SEM_PYTHON = 'precisa de Python 3';

const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});
const opcoes = { skip: !python && SEM_PYTHON };

const aba = chave => `b.jsx("button",{onClick:()=>a("${chave}"),children:"${chave}"})`;

const CORPO_DE_HOJE = [
  'const L2=({isOpen:I,onClose:l})=>{if(!I)return null;',
  'return b.jsxs("div",{className:"fixed inset-0 z-[9999] flex flex-col bg-[#080b12] text-white/90 animate-in fade-in duration-200",children:[',
  'b.jsxs("div",{className:"flex-none p-3 sm:p-4 flex items-center justify-between border-b border-cyan-500/10 bg-[#0a0f18]",children:[b.jsx("h2",{children:"Criar vídeo com IA"}),b.jsx("p",{children:"Suíte e Estúdio de Vídeo"}),b.jsx("button",{onClick:l,children:"x"})]}),',
  'b.jsxs("div",{className:"hidden md:grid flex-none px-6 py-3 grid-cols-3 gap-4 bg-[#080b12] border-b border-white/5",children:[nI.length,Ll,fl]}),',
  'b.jsxs("div",{className:"flex-none px-2 sm:px-4 py-2 border-b border-white/5 bg-[#0a0f18] flex items-center gap-1.5 overflow-x-auto no-scrollbar",children:[',
  ['ai_creator', 'kling', 'clipper', 'merger', 'library'].map(aba).join(','),
  ']}),',
  'W&&b.jsx("div",{className:`mx-3 sm:mx-6 mt-3 p-3 ${W.includes("Error")?"erro":"ok"}`,children:W}),',
  'b.jsxs("div",{className:"flex-1 flex flex-col lg:flex-row overflow-hidden bg-[#080b12] p-2 sm:p-4 gap-4",children:[',
  'b.jsxs("div",{className:`flex-1 flex flex-col min-w-0 bg-[#0d121c] border border-white/5 rounded-2xl overflow-hidden shadow-2xl ${e==="library"?"hidden lg:flex":"flex"}`,children:[',
  'b.jsxs("div",{className:"grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/5",children:[b.jsx("input",{type:"range"}),b.jsx("input",{type:"range"})]}),',
  'b.jsxs("div",{className:"pt-3 border-t border-white/5 space-y-2",children:[b.jsx("div",{className:"text-[10px] font-bold text-white/50 tracking-widest uppercase",children:"Tom de Idade da Voz"}),b.jsx("button",{children:"Adulto"})]}),',
  'b.jsxs("div",{className:"pt-2 border-t border-white/5",children:[b.jsxs("div",{className:"flex items-center justify-between mb-1.5",children:[',
  'b.jsx("label",{className:"text-[10px] font-bold text-white/50 tracking-widest uppercase",children:"Chave de API Kling AI (Opcional)"}),b.jsx("span",{children:P?"ativa":"grátis"})]}),',
  'b.jsx("input",{type:"password",value:P,onChange:x=>O(x.target.value)})]})]}),',
  'b.jsxs("div",{className:`w-full lg:w-[380px] flex-none flex-col bg-[#0d121c] border border-white/5 rounded-2xl shadow-2xl overflow-hidden ${e==="library"?"flex":"hidden lg:flex"}`,children:[',
  'b.jsx("div",{className:"p-3 sm:p-4 border-b border-white/5 flex-shrink-0",children:b.jsxs("div",{className:"relative",children:[b.jsx(WW,{size:14}),b.jsx("input",{})]})})]})]})]})};',
].join('');

function rodarSobre(texto, ...extras) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'etapa-do-criar-video-'));
  try {
    const bundle = path.join(pasta, 'bundle.js');
    fs.writeFileSync(bundle, texto);
    const resposta = spawnSync(python, [SCRIPT, bundle, ...extras], { encoding: 'utf8' });
    return { ...resposta, bundle: fs.readFileSync(bundle, 'utf8') };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

const ehJavascript = texto => {
  new Function('b', 'a', 'e', 'G', 'W', 'nI', 'Ll', 'fl', 'P', 'O', 'WW', `${texto};return L2;`);
};

test('o corpo de hoje do Criar vídeo é JavaScript e o script o veste com topo, lombada, ficha, rodapé e os dois "mais"', opcoes, () => {
  ehJavascript(CORPO_DE_HOJE);
  const resposta = rodarSobre(CORPO_DE_HOJE);
  assert.equal(resposta.status, 0, resposta.stderr);
  ehJavascript(resposta.bundle);
  const ordem = ['className:"encenario palco-video criar-video"', 'b.jsxs("header",{className:"topo"', 'title:"Voltar ao painel",children:"← Painel"', 'b.jsxs("section",{className:"lombada"', 'b.jsx("ul",{className:"linhas abas"', 'b.jsxs("section",{className:"ficha"', 'b.jsxs("details",{className:"mais ajuste-fino"', 'b.jsxs("details",{className:"mais chave-kling"', 'className:`ficha-exportados', 'b.jsx("dl",{className:"dados"', 'b.jsxs("footer",{className:"rodape"'];
  const posicoes = ordem.map(trecho => resposta.bundle.indexOf(trecho));
  assert.ok(posicoes.every(posicao => posicao >= 0), JSON.stringify(ordem.filter((_, indice) => posicoes[indice] < 0)));
  assert.deepEqual([...posicoes].sort((x, y) => x - y), posicoes);
  for (const chave of ['ai_creator', 'kling', 'clipper', 'merger']) assert.ok(resposta.bundle.includes(`"aria-pressed":e==="${chave}",onClick:()=>{G(),a("${chave}")}`), chave);
  assert.ok(resposta.bundle.includes('onClick:()=>{G(),a(e==="library"?"ai_creator":"library")}'));
  assert.ok(!resposta.bundle.includes('grid-cols-3'));
  assert.ok(!resposta.bundle.includes('mx-3 sm:mx-6 mt-3'));
  assert.ok(!resposta.bundle.includes('camLive'));
  for (const contador of ['b.jsx("dd",{children:nI.length})', 'b.jsx("dd",{children:Ll})', 'b.jsx("dd",{children:fl})']) assert.ok(resposta.bundle.includes(contador), contador);
  assert.ok(resposta.bundle.includes('b.jsx("input",{type:"password",value:P,onChange:x=>O(x.target.value)})'));
});

const RECUSADOS = {
  'já vestido': [null, /esperava 1 vez e achei 0/],
  'sem os contadores': [CORPO_DE_HOJE.replace('grid-cols-3', 'grid-cols-4'), /esperava 1 vez e achei 0: b\.jsxs\("div",\{className:"hidden md:grid/],
  'com a barra de abas sem uma das abas': [CORPO_DE_HOJE.replace('a("clipper")', 'a("outra")'), /o elemento não é o de hoje: falta a\("clipper"\)/],
  'com o tom de idade longe da velocidade': [CORPO_DE_HOJE.replace(']}),b.jsxs("div",{className:"pt-3 border-t', ']}),b.jsx("hr",{}),b.jsxs("div",{className:"pt-3 border-t'), /o tom de idade da voz não vem logo depois/],
  'com dois Criar vídeo': [CORPO_DE_HOJE + CORPO_DE_HOJE, /esperava 1 vez e achei 2/],
};

for (const [caso, [texto, mensagem]] of Object.entries(RECUSADOS)) {
  test(`o script recusa o bundle ${caso}, diz o motivo e não grava nada`, opcoes, () => {
    const entrada = texto === null ? rodarSobre(CORPO_DE_HOJE).bundle : texto;
    const resposta = rodarSobre(entrada);
    assert.equal(resposta.status, 1);
    assert.match(resposta.stderr, mensagem);
    assert.equal(resposta.bundle, entrada);
  });
}

test('sem o caminho do bundle o script mostra o uso e sai com 2', opcoes, () => {
  const resposta = spawnSync(python, [SCRIPT], { encoding: 'utf8' });
  assert.equal(resposta.status, 2);
  assert.match(resposta.stderr, /uso: criar_video\.py <bundle\.js>/);
});

test('no bundle do repositório o Criar vídeo vestido não chama window.camLive e o painel abre o mesmo componente', () => {
  const bundle = fs.readFileSync(BUNDLE, 'utf8');
  const inicio = bundle.indexOf('L2=({isOpen:I,onClose:l})=>');
  const fim = bundle.indexOf('b.jsxs("footer",{className:"rodape"', inicio);
  assert.ok(inicio >= 0 && fim > inicio);
  assert.ok(!bundle.slice(inicio, fim).includes('camLive'));
  assert.equal(bundle.split('b.jsx(L2,{isOpen:A,onClose:()=>B(!1)})').length - 1, 2);
});

test('no bundle do repositório o aviso de estado do rodapé leva a mensagem inteira no title', () => {
  const bundle = fs.readFileSync(BUNDLE, 'utf8');
  assert.equal(bundle.split('W&&b.jsx("span",{title:W,className:`aviso empurra').length - 1, 1);
});
