'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const BUNDLE = path.join(__dirname, '..', 'dist', 'assets', 'index-Dun7lr2S.js');
const INICIO = 'n$=({onClose:I,isVisible:l})=>{';
const FIM = '};function S$(';

function fonteDoStudio() {
  const texto = fs.readFileSync(BUNDLE, 'utf8');
  const inicio = texto.indexOf(INICIO);
  assert.ok(inicio > 0, 'o bundle não tem o componente do Studio');
  return `(${texto.slice(inicio + 'n$='.length, texto.indexOf(FIM, inicio) + 1)})`;
}

const elemento = (tipo, props) => ({ tipo, props });
const icone = (nome) => function Icone() { return nome; };

function criarReact() {
  const valores = [];
  let indice = 0;
  const React = {
    useState(inicial) {
      const posicao = indice++;
      if (!(posicao in valores)) valores[posicao] = inicial;
      return [valores[posicao], (valor) => { valores[posicao] = valor; }];
    },
    useRef: (inicial) => ({ current: inicial }),
    useEffect() {},
  };
  return { React, recomecar: () => { indice = 0; } };
}

function criarJanelaArrastavel() {
  const chamadas = [];
  return { chamadas, updateSize: (tamanho) => chamadas.push(['tamanho', tamanho]), updatePosition: (ponto) => chamadas.push(['posicao', ponto]) };
}

function montar({ largura, altura, visivel = true }) {
  const { React, recomecar } = criarReact();
  const cliques = [];
  const fechamentos = [];
  const camLive = [];
  const Rnd = function Rnd() {};
  const janela = {
    innerWidth: largura,
    innerHeight: altura,
    electronAPI: { stealthPreloadPath: '/app/stealth-preload.js' },
    camLive: new Proxy({}, { get: (_, nome) => { camLive.push(nome); return () => {}; } }),
    addEventListener() {},
    removeEventListener() {},
  };
  const contexto = {
    Ol: React, b: { jsx: elemento, jsxs: elemento }, Gd: () => ({ playClick: () => cliques.push('clique') }), Ue: Rnd,
    $2: icone('minimizar'), Lt: icone('restaurar'), aa: icone('maximizar'), GG: icone('fechar'), Su: icone('abrir-fora'),
    window: janela, console, Math,
  };
  vm.createContext(contexto);
  const componente = vm.runInContext(fonteDoStudio(), contexto);
  const props = { isVisible: visivel, onClose: () => fechamentos.push('fechou') };
  const desenhar = () => { recomecar(); return componente(props); };
  return { desenhar, cliques, fechamentos, camLive, Rnd };
}

const ehElemento = (no) => Boolean(no) && typeof no === 'object' && 'props' in no;
const desenhado = (filho) => ![undefined, null, false].includes(filho);

function filhos(no) {
  if (!ehElemento(no)) return [];
  const lista = no.props.children;
  return (Array.isArray(lista) ? lista : [lista]).filter(desenhado);
}

function todos(no) {
  return [no, ...filhos(no).flatMap(todos)];
}

function texto(no) {
  if (typeof no === 'string') return no;
  if (!no || typeof no !== 'object') return '';
  return filhos(no).map(texto).join('');
}

const acharPor = (arvore, condicao) => todos(arvore).filter((no) => no && typeof no === 'object' && condicao(no));
const botaoDeTitulo = (arvore, titulo) => acharPor(arvore, (no) => no.tipo === 'button' && no.props.title === titulo)[0];
const textosSoltos = (arvore) => todos(arvore).filter((no) => typeof no === 'string');
const simples = (valor) => JSON.parse(JSON.stringify(valor));

test('a janela abre por cima do painel em 88% por 90% da tela, a 6% e 5% da borda, no palco de vídeo', () => {
  const studio = montar({ largura: 1280, altura: 800 });
  const moldura = studio.desenhar();
  assert.strictEqual(moldura.tipo, studio.Rnd);
  assert.deepStrictEqual(simples(moldura.props.default), { x: 77, y: 40, width: 1126, height: 720 });
  assert.strictEqual(moldura.props.className, 'studio-moldura');
  assert.strictEqual(moldura.props.children.props.className, 'encenario palco-video studio-palco');
  const grande = montar({ largura: 1920, altura: 1080 }).desenhar();
  assert.deepStrictEqual(simples(grande.props.default), { x: 115, y: 54, width: 1690, height: 972 });
});

test('"← Painel" volta ao painel com o clique de som, como o Voltar de antes', () => {
  const studio = montar({ largura: 1280, altura: 800 });
  const painel = acharPor(studio.desenhar(), (no) => no.tipo === 'button' && texto(no) === '← Painel');
  assert.strictEqual(painel.length, 1);
  painel[0].props.onClick();
  assert.deepStrictEqual(studio.cliques, ['clique']);
  assert.deepStrictEqual(studio.fechamentos, ['fechou']);
});

test('"Núcleo Pro ativo" aparece uma vez só e o Studio leva o nome Encenario', () => {
  const arvore = montar({ largura: 1920, altura: 1080 }).desenhar();
  const estados = acharPor(arvore, (no) => /Núcleo Pro/.test(texto(no)) && !filhos(no).some((filho) => typeof filho === 'object' && /Núcleo Pro/.test(texto(filho))));
  assert.deepStrictEqual(estados.map(texto), ['Núcleo Pro ativo']);
  assert.strictEqual(textosSoltos(arvore).filter((trecho) => /ativo|Ativo/.test(trecho)).length, 1);
  assert.deepStrictEqual(acharPor(arvore, (no) => no.tipo === 'h1').map(texto), ['EncenarioStudio']);
  assert.ok(!textosSoltos(arvore).some((trecho) => /Nova/.test(trecho)));
});

test('Minimizar e Fechar continuam voltando ao painel', () => {
  for (const titulo of ['Minimizar', 'Fechar']) {
    const studio = montar({ largura: 1280, altura: 800 });
    botaoDeTitulo(studio.desenhar(), titulo).props.onClick();
    assert.deepStrictEqual(studio.fechamentos, ['fechou'], titulo);
  }
});

test('Maximizar ocupa a janela inteira e Restaurar volta para o tamanho em que a tela abre', () => {
  const studio = montar({ largura: 1280, altura: 800 });
  const moldura = studio.desenhar();
  const arrastavel = criarJanelaArrastavel();
  moldura.props.ref(arrastavel);
  botaoDeTitulo(studio.desenhar(), 'Maximizar').props.onClick();
  const maximizada = studio.desenhar();
  assert.strictEqual(maximizada.props.disableDragging, true);
  botaoDeTitulo(maximizada, 'Restaurar').props.onClick();
  assert.ok(botaoDeTitulo(studio.desenhar(), 'Maximizar'));
  assert.deepStrictEqual(simples(arrastavel.chamadas), [
    ['tamanho', { width: 1280, height: 800 }], ['posicao', { x: 0, y: 0 }],
    ['tamanho', { width: 1126, height: 720 }], ['posicao', { x: 77, y: 40 }],
  ]);
  assert.deepStrictEqual(studio.fechamentos, []);
});

test('o gerador continua o mesmo webview, com a mesma partição e o mesmo preload', () => {
  const arvore = montar({ largura: 1920, altura: 1080 }).desenhar();
  const [gerador] = acharPor(arvore, (no) => no.tipo === 'webview');
  assert.strictEqual(gerador.props.src, 'https://gemini.google.com');
  assert.strictEqual(gerador.props.partition, 'persist:nova_global_brain');
  assert.strictEqual(gerador.props.preload, 'file:///app/stealth-preload.js');
  assert.strictEqual(gerador.props.allowpopups, true);
});

test('abaixo de 768 px a tela ocupa tudo e mostra o botão que abre o Studio no navegador', () => {
  const arvore = montar({ largura: 600, altura: 800 }).desenhar();
  assert.strictEqual(arvore.tipo, 'div');
  assert.match(arvore.props.className, /studio-moldura/);
  const [link] = acharPor(arvore, (no) => no.tipo === 'a');
  assert.strictEqual(link.props.href, 'https://gemini.google.com');
  assert.strictEqual(texto(link), 'Abrir o Studio no Navegador');
  assert.strictEqual(acharPor(arvore, (no) => no.tipo === 'webview').length, 0);
});

test('escondido, o Studio não desenha nada e nenhuma tela chama o CAM LIVE', () => {
  const escondido = montar({ largura: 1280, altura: 800, visivel: false });
  assert.strictEqual(escondido.desenhar(), null);
  const aberto = montar({ largura: 1280, altura: 800 });
  for (const botao of acharPor(aberto.desenhar(), (no) => no.tipo === 'button')) botao.props.onClick();
  assert.deepStrictEqual([...escondido.camLive, ...aberto.camLive], []);
});

test('as classes do Studio moram na folha própria, carregada pelo index.html depois da base do Encenario', () => {
  const dist = path.join(__dirname, '..', 'dist');
  const folha = fs.readFileSync(path.join(dist, 'encenario-studio.css'), 'utf8');
  assert.match(folha, /\.studio-moldura \{/);
  assert.match(folha, /\.studio-palco \.studio-visor \{/);
  assert.doesNotMatch(fs.readFileSync(path.join(dist, 'encenario.css'), 'utf8'), /studio-/);
  const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  assert.ok(html.indexOf('./encenario-studio.css') > html.indexOf('./encenario.css'));
});

test('a folha do Criar vídeo existe e o index.html a carrega depois da folha do Studio', () => {
  const dist = path.join(__dirname, '..', 'dist');
  const folha = fs.readFileSync(path.join(dist, 'criar-video.css'), 'utf8');
  assert.match(folha, /\.criar-video \{/);
  const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  assert.ok(html.includes('<link rel="stylesheet" href="./criar-video.css">'), 'o index.html não carrega criar-video.css');
  assert.ok(html.indexOf('./criar-video.css') > html.indexOf('./encenario-studio.css'));
});
