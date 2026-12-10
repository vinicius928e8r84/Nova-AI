'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RAIZ = path.join(__dirname, '..', '..');
const SCRIPT = path.join(RAIZ, 'interface', 'encenario', 'textos.py');
const BUNDLE = path.join(RAIZ, 'app', 'dist', 'assets', 'index-Dun7lr2S.js');
const BUNDLES = [BUNDLE, path.join(RAIZ, 'interface', 'dist', 'index-Dun7lr2S.patched.js')];
const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});
const opcoes = { skip: !python && 'precisa de Python 3' };

const TEXTOS_NOVOS = {
  'Ajustes, menu': 'children:"Configuração do Encenario"',
  'Ajustes, Núcleo Pro': 'children:"Encenario — macOS local"',
  'Ajustes, API': '(Yeh key Encenario ko video ka title aur description likhne mein madad karti hai).',
  'Ajustes, YouTube': 'Se definido, o Encenario fará upload deste vídeo específico na próxima vez.',
  'Ajustes, Sobre': 'uppercase",children:"Encenario"}',
  'Criar vídeo com IA, título': 'children:"Criar vídeo com IA"',
  'Criar vídeo com IA, Foto ➔ Vídeo': '"Encenario Motion Engine (Grátis e Instantâneo)"',
  'Criar vídeo com IA, chave da Kling': 'deixe vazio para usar o Encenario Motion Engine"',
  'aviso de atualização': 'Uma nova versão do Encenario está disponível.',
  'Encenario Studio, barra de cima': 'children:["Núcleo Pro",',
  'Encenario Studio, cartão do Gemini': '"Encenario Studio & Gemini AI"',
  'Encenario Studio, texto do Gemini': 'O Motor Neural do Encenario Studio está ativo. Toque abaixo para abrir o Gemini Pro no seu navegador, ou converse diretamente na tela principal do Encenario!',
  'Fazenda de Navegadores, título': '"Fazenda de Navegadores"}),b.jsx("span",{className:"hidden sm:inline',
  'Controle do Celular, perfil removido': 'Perfil do iPhone removido do Encenario.',
  'Controle do Celular, identidade salva': 'Identidade do iPhone salva no Encenario. Modelo: ',
  'Controle do Celular, idioma sem resposta': 'feche e reabra o Encenario"',
  'Controle do Celular, perfil do aparelho': '["Perfil","Encenario (salvo no app)"]',
};

const TEXTOS_QUE_SAIRAM = ['Nova Motion Engine', 'Nova Pro Core', 'Nova Automation', 'Fazenda de Navegadores Nova', 'Configuração do Nova', 'o Nova fará', '"Nova (salvo no app)"'];

const NOVA_QUE_FICA = {
  'registro de console': ['[Nova AI] Initializing Protected Universal Mobile & Web Bridge...', '[Nova AI] Protected Universal Mobile & Web Bridge Ready!'],
  'texto falado na prévia de voz': ['Welcome to Nova AI Studio. Everything is looking good!'],
  'desenhado no vídeo gerado': ['fillText("NOVA AI STUDIO"', '"Nova AI Generated Video Presentation"'],
  'comentário de uma etapa anterior': ['/* Nova AI - leitura de proxy do iPhone.'],
  'painel, que a #559 troca inteiro': ['alt:"Nova AI"', 'iI("Nova Studio",()=>Kl(!0))', '" NOVA STUDIO"', 'wider",children:"Nova Studio"}'],
};

const PALAVRA_COMUM = ['Uma nova versão do', 'Tentar Download Novamente', 'noValidate', 'Nova WiFi On / Nova WiFi Off'];

const contar = (texto, trecho) => texto.split(trecho).length - 1;
const semOQueFica = texto => Object.values(NOVA_QUE_FICA).flat().reduce((resto, trecho) => resto.split(trecho).join(''), texto);

for (const caminho of BUNDLES) {
  const bundle = fs.readFileSync(caminho, 'utf8');
  const rotulo = path.basename(caminho);

  test(`${rotulo}: cada tela fora da frente de câmera diz Encenario uma vez onde dizia Nova`, () => {
    for (const [tela, texto] of Object.entries(TEXTOS_NOVOS)) assert.equal(contar(bundle, texto), 1, tela);
    for (const texto of TEXTOS_QUE_SAIRAM) assert.equal(contar(bundle, texto), 0, texto);
  });

  test(`${rotulo}: nenhum "Nova AI" nem "Nova Studio" sobra fora do que fica de propósito`, () => {
    for (const [motivo, trechos] of Object.entries(NOVA_QUE_FICA)) {
      for (const trecho of trechos) assert.ok(bundle.includes(trecho), `${motivo}: ${trecho}`);
    }
    assert.deepEqual(semOQueFica(bundle).match(/.{0,40}nova (?:ai|studio).{0,40}/gi), null);
  });

  test(`${rotulo}: o "nova" de palavra comum e os atalhos do iPhone continuam`, () => {
    for (const texto of PALAVRA_COMUM) assert.ok(bundle.includes(texto), texto);
  });
}

function rodarSobre(texto) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'encenario-nos-textos-'));
  try {
    const alvo = path.join(pasta, 'bundle.js');
    fs.writeFileSync(alvo, texto);
    const resposta = spawnSync(python, [SCRIPT, alvo], { encoding: 'utf8' });
    return { ...resposta, texto: fs.readFileSync(alvo, 'utf8') };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

const VOLTA_AO_NOVA = [
  ['children:"Configuração do Encenario"', 'children:"Configuração do Nova"'],
  ['children:["Núcleo Pro",', 'children:["Nova Pro Core",'],
  ['"Fazenda de Navegadores"}),b.jsx("span",{className:"hidden sm:inline', '"Fazenda de Navegadores Nova"}),b.jsx("span",{className:"hidden sm:inline'],
  ['"Encenario (salvo no app)"', '"Nova (salvo no app)"'],
];

test('o script troca os literais do Nova e deixa o resto do bundle byte a byte igual', opcoes, () => {
  const original = fs.readFileSync(BUNDLE, 'utf8');
  const comNova = VOLTA_AO_NOVA.reduce((texto, [encenario, nova]) => texto.replace(encenario, nova), original);
  assert.notEqual(comNova, original);
  const resposta = rodarSobre(comNova);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.equal(resposta.texto, original);
});

test('no bundle que já diz Encenario o script não muda nada', opcoes, () => {
  const original = fs.readFileSync(BUNDLE, 'utf8');
  const resposta = rodarSobre(original);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.equal(resposta.texto, original);
});

test('literal que sumiu ou que aparece duas vezes faz o script falhar dizendo qual, sem gravar nada', opcoes, () => {
  const original = fs.readFileSync(BUNDLE, 'utf8');
  const estragos = {
    sumiu: original.replace('children:"Criar vídeo com IA"', 'children:"Outro título"'),
    duplicado: `${original};const x="Nova (salvo no app)";`,
  };
  for (const [caso, entrada] of Object.entries(estragos)) {
    const resposta = rodarSobre(entrada);
    assert.equal(resposta.status, 1, caso);
    assert.equal(resposta.texto, entrada, caso);
    assert.match(resposta.stderr, caso === 'sumiu' ? /Nova Automation/ : /Nova \(salvo no app\)/, caso);
  }
});

test('sem o caminho do bundle o script mostra o uso e sai com 2', opcoes, () => {
  const resposta = spawnSync(python, [SCRIPT], { encoding: 'utf8' });
  assert.equal(resposta.status, 2);
  assert.match(resposta.stderr, /uso: textos\.py/);
});
