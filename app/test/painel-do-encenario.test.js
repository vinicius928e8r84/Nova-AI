'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIST = path.join(__dirname, '..', 'dist');
const BUNDLE = path.join(DIST, 'assets', 'index-Dun7lr2S.js');
const INICIO_DO_COMPONENTE = 'const PainelDoEncenario=';
const FIM_DO_COMPONENTE = ';function ZII(){';
const INICIO_DA_CHAMADA = 'b.jsx(PainelDoEncenario,';
const BARRA_DE_BAIXO = ',b.jsxs("nav",{className:"md:hidden h-14';
const pausa = () => new Promise((resolver) => setImmediate(resolver));
const NADA_DESENHADO = [null, undefined, false, ''];
const texto = () => fs.readFileSync(BUNDLE, 'utf8');

function trecho(inicio, fim) {
  const bundle = texto();
  const comeco = bundle.indexOf(inicio);
  assert.ok(comeco > 0, `o bundle não tem ${inicio}`);
  return bundle.slice(comeco, bundle.indexOf(fim, comeco));
}

const fonteDoComponente = () => `(${trecho(INICIO_DO_COMPONENTE, FIM_DO_COMPONENTE).slice(INICIO_DO_COMPONENTE.length)})`;
const fonteDaChamada = () => trecho(INICIO_DA_CHAMADA, BARRA_DE_BAIXO);

function criarReact() {
  const valores = [];
  const efeitos = [];
  let indice = 0;
  const React = {
    useState(inicial) {
      const posicao = indice++;
      if (!(posicao in valores)) valores[posicao] = inicial;
      return [valores[posicao], (valor) => { valores[posicao] = valor; }];
    },
    useEffect(efeito) { efeitos.push(efeito); },
  };
  const desenhar = (componente, props) => { indice = 0; return componente(props); };
  return { React, efeitos, desenhar };
}

const elemento = (tipo, props) => ({ tipo, props });
const Engrenagem = () => null;

function chamadasDoPainel(cameraLigada) {
  const feitas = [];
  const registrar = (nome) => (valor) => feitas.push(valor === undefined ? nome : `${nome}(${valor})`);
  const setters = Object.fromEntries(['B', 'Kl', 'TI', 'J', 'C', 'Q', 'vl'].map((nome) => [nome, registrar(nome)]));
  const contexto = { ...setters, Ll: cameraLigada, oG: registrar('som'), iI: (_nome, abrir) => abrir(), PainelDoEncenario: 'painel', b: { jsx: elemento, jsxs: elemento } };
  vm.createContext(contexto);
  return { props: vm.runInContext(fonteDaChamada(), contexto).props, feitas };
}

function montar(electronAPI, cameraLigada = 0) {
  const { React, efeitos, desenhar } = criarReact();
  const contexto = { F: React, b: { jsx: elemento, jsxs: elemento }, ea: Engrenagem, window: { electronAPI }, Promise };
  vm.createContext(contexto);
  const componente = vm.runInContext(fonteDoComponente(), contexto);
  const chamadas = chamadasDoPainel(cameraLigada);
  desenhar(componente, chamadas.props);
  const limpezas = efeitos.splice(0).map((efeito) => efeito());
  return { chamadas, tela: () => desenhar(componente, chamadas.props), desmontar: () => limpezas.forEach((limpeza) => limpeza && limpeza()) };
}

function textoDe(no) {
  if (NADA_DESENHADO.includes(no)) return '';
  if (Array.isArray(no)) return no.map(textoDe).filter(Boolean).join(' ');
  if (typeof no !== 'object') return String(no);
  return textoDe(no.props.children);
}

function elementosDe(no) {
  if (Array.isArray(no)) return no.flatMap(elementosDe);
  if (!no || typeof no !== 'object') return [];
  return [no, ...elementosDe(no.props.children)];
}

const comClasse = (tela, classe) => elementosDe(tela).filter(({ props }) => (props.className || '').split(' ').includes(classe));
const nomesDasLinhas = (palco) => comClasse(palco, 'e-nome').map(textoDe);
const botoes = (tela) => elementosDe(tela).filter(({ tipo }) => tipo === 'button');
const botaoComTexto = (tela, nome) => botoes(tela).find((botao) => comClasse(botao, 'e-nome').map(textoDe).concat(textoDe(botao)).includes(nome));
const canalQueResponde = (versao, pedidos = []) => ({ invoke: (...argumentos) => { pedidos.push(argumentos); return Promise.resolve(versao); } });

test('o painel tem o topo, os dois palcos com as cinco linhas na ordem do protótipo e o rodapé com a Fazenda de Navegadores', async () => {
  const painel = montar(canalQueResponde('1.1.15'));
  await pausa();
  const tela = painel.tela();
  assert.strictEqual(tela.props.id, 'painel');
  assert.strictEqual(textoDe(comClasse(tela, 'topo')), 'Encenario 1.1.15 Ajustes');
  assert.deepStrictEqual(comClasse(tela, 'olho').map(textoDe), ['01 · Vídeo por IA', '02 · Câmera do iPhone']);
  assert.deepStrictEqual(nomesDasLinhas(comClasse(tela, 'palco-video')), ['Criar vídeo com IA', 'Encenario Studio']);
  assert.deepStrictEqual(nomesDasLinhas(comClasse(tela, 'palco-camera')), ['Câmera Falsa', 'Ponte de Câmera ao Vivo', 'Controle do Celular']);
  assert.strictEqual(textoDe(comClasse(tela, 'outras')), 'Também no app Fazenda de Navegadores');
});

test('cada linha diz numa frase o que a ferramenta faz e o que tem dentro', () => {
  const tela = montar(canalQueResponde('1.1.15')).tela();
  const linhas = comClasse(tela, 'entrada');
  assert.strictEqual(linhas.length, 5);
  for (const linha of linhas) {
    assert.match(textoDe(comClasse(linha, 'e-faz')), /^\S.+\.$/);
    assert.match(textoDe(comClasse(linha, 'e-dentro')), /\S {2}· {2}\S|^Janela do gerador/);
  }
});

test('a linha do Encenario Studio chama a janela do gerador de Núcleo Pro, o nome que a janela ganha, e não de Nova Pro Core', () => {
  const studio = botaoComTexto(montar(canalQueResponde('1.1.15')).tela(), 'Encenario Studio');
  assert.strictEqual(textoDe(comClasse(studio, 'e-dentro')), 'Janela do gerador (Núcleo Pro)');
});

const DESTINOS = {
  'Criar vídeo com IA': ['som', 'B(true)'],
  'Encenario Studio': ['Kl(true)'],
  'Câmera Falsa': ['TI(true)'],
  'Ponte de Câmera ao Vivo': ['som', 'J(true)'],
  'Controle do Celular': ['som', 'C(true)'],
  'Fazenda de Navegadores': ['som', 'Q(true)'],
  Ajustes: ['som', 'vl(true)'],
};

for (const [nome, esperado] of Object.entries(DESTINOS)) {
  test(`o clique em ${nome} chama o mesmo que o botão de hoje: ${esperado.join(', ')}`, () => {
    const painel = montar(canalQueResponde('1.1.15'));
    botaoComTexto(painel.tela(), nome).props.onClick();
    assert.deepStrictEqual(painel.chamadas.feitas, esperado);
  });
}

test('cada setter que o painel chama abre a mesma tela do bundle que o botão de hoje abria', () => {
  const bundle = texto();
  for (const destino of ['b.jsx(L2,{isOpen:A,onClose:()=>B(!1)})', 'b.jsx(n$,{isVisible:Al,onClose:()=>Kl(!1)})', 'b.jsx(Vy,{isVisible:nI,onClose:()=>TI(!1)', 'b.jsx(iy,{isVisible:y,onClose:()=>J(!1)})', 'E&&b.jsx(III,{onClose:()=>C(!1)})', 'b.jsx($$,{isVisible:w,onClose:()=>Q(!1)})', 'al&&b.jsx(uX,{isOpen:al,onClose:()=>vl(!1)']) {
    assert.ok(bundle.includes(destino), destino);
  }
});

test('o botão de Ajustes é um só por largura: o de texto de 768 px para cima e o ícone abaixo, os dois para a mesma Central de Controle', () => {
  const painel = montar(canalQueResponde('1.1.15'));
  const ajustes = comClasse(painel.tela(), 'ajustes');
  assert.deepStrictEqual(ajustes.map(({ props }) => props.className.split(' ').filter((classe) => classe.includes('hidden') || classe.includes('flex'))), [['hidden', 'md:flex'], ['md:hidden']]);
  assert.strictEqual(ajustes[0].props.onClick, ajustes[1].props.onClick);
});

test('o painel não tem o Status do Sistema, o relógio, o selo, o nome Nova nem nada do CAM LIVE', () => {
  const fonte = fonteDoComponente() + fonteDaChamada();
  const tela = montar(canalQueResponde('1.1.15')).tela();
  assert.doesNotMatch(textoDe(tela), /Status do Sistema|TODOS OS RECURSOS|CAM LIVE|Envio com IA|\bNova\b/i);
  assert.doesNotMatch(fonte, /camLive|cam-live|CAM LIVE|dII|eII/);
});

test('o bloco do painel fica entre o fundo da janela e a barra de baixo do celular, que segue como está', () => {
  const bundle = texto();
  assert.ok(bundle.includes(`bg-hex-grid opacity-[0.02] pointer-events-none z-0"}),${INICIO_DA_CHAMADA}`));
  assert.ok(bundle.includes(`${fonteDaChamada()}${BARRA_DE_BAIXO}`));
  assert.ok(!bundle.includes('b.jsxs("header",{className:"h-14 flex items-center justify-between'));
});

for (const [caso, electronAPI] of Object.entries({ 'um canal que falha': { invoke: () => Promise.reject(new Error('No handler registered')) }, 'nenhuma ponte': undefined, 'uma resposta que não é texto': { invoke: () => Promise.resolve({ success: true }) } })) {
  test(`com ${caso}, o painel abre sem versão no topo`, async () => {
    const painel = montar(electronAPI);
    await pausa();
    assert.strictEqual(textoDe(comClasse(painel.tela(), 'versao')), '');
  });
}

test('com a câmera virtual ligada a linha da Câmera Falsa diz Ligada, como o botão de hoje ficava vermelho, e com ela desligada não diz nada', () => {
  const ligada = montar(canalQueResponde('1.1.15'), true).tela();
  assert.deepStrictEqual(comClasse(ligada, 'no-ar').map(textoDe), ['Ligada']);
  assert.deepStrictEqual(nomesDasLinhas(comClasse(ligada, 'palco-camera')), ['Câmera Falsa Ligada', 'Ponte de Câmera ao Vivo', 'Controle do Celular']);
  assert.deepStrictEqual(comClasse(montar(canalQueResponde('1.1.15'), 0).tela(), 'no-ar'), []);
  assert.ok(fonteDaChamada().endsWith('cameraLigada:Ll})'));
  assert.ok(texto().includes('b.jsx(Vy,{isVisible:nI,onClose:()=>TI(!1),isActive:Ll,setIsActive:tl})'));
});

test('o painel pede a versão pelo canal get-app-version uma vez', async () => {
  const pedidos = [];
  montar(canalQueResponde('7.8.9', pedidos));
  await pausa();
  assert.deepStrictEqual(pedidos, [['get-app-version']]);
});

test('cada classe do painel tem estilo na folha do Encenario', () => {
  const folha = ['encenario.css', 'encenario-painel.css'].map((nome) => fs.readFileSync(path.join(DIST, nome), 'utf8')).join('\n');
  const tailwind = /^(hidden|md:flex|md:hidden|py-3|px-4|items-center)$/;
  const classes = [...new Set(elementosDe(montar(canalQueResponde('1.1.15'), true).tela()).flatMap(({ props }) => (props.className || '').split(' ').filter(Boolean)))];
  assert.deepStrictEqual(classes.filter((classe) => !tailwind.test(classe) && !folha.includes(`.${classe} `) && !folha.includes(`.${classe},`)), []);
});

test('as regras do painel moram na folha própria, carregada pelo index.html depois da base do Encenario', () => {
  const folha = fs.readFileSync(path.join(DIST, 'encenario-painel.css'), 'utf8');
  assert.match(folha, /^#painel \{/m);
  assert.match(folha, /^#painel \.topo \{/m);
  assert.doesNotMatch(fs.readFileSync(path.join(DIST, 'encenario.css'), 'utf8'), /#painel/);
  const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  const base = html.indexOf('<link rel="stylesheet" href="./encenario.css">');
  assert.ok(base > 0);
  assert.ok(html.indexOf('<link rel="stylesheet" href="./encenario-painel.css">') > base);
});
