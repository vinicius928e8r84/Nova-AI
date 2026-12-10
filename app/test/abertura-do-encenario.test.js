'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIST = path.join(__dirname, '..', 'dist');
const BUNDLE = path.join(DIST, 'assets', 'index-Dun7lr2S.js');
const COMPONENTE = 'EQ=';
const INICIO = 'EQ=({onFinished:I})=>{';
const FIM = '};var Rm=';
const PRAZO_EM_MS = 2000;
const TELA_DE_CARGA = /CARGA\.SISTEMA|INICIALIZANDO|REDES NEURAIS|SISTEMA PRONTO|HOST|PORTA|ID:|VER:|Nova/;
const pausa = () => new Promise((resolver) => setImmediate(resolver));
const NADA_DESENHADO = [null, undefined, false, ''];

function fonteDaAbertura() {
  const texto = fs.readFileSync(BUNDLE, 'utf8');
  const inicio = texto.indexOf(INICIO);
  assert.ok(inicio > 0, 'o bundle não tem o componente da abertura');
  return `(${texto.slice(inicio + COMPONENTE.length, texto.indexOf(FIM, inicio) + 1)})`;
}

function criarRelogio() {
  const pendentes = new Map();
  let agora = 0;
  let proximo = 1;
  return {
    setTimeout: (funcao, espera) => { pendentes.set(proximo, { quando: agora + espera, funcao }); return proximo++; },
    clearTimeout: (id) => { pendentes.delete(id); },
    avancarAte(instante) {
      agora = instante;
      for (const [id, { quando, funcao }] of [...pendentes]) {
        if (quando <= agora) { pendentes.delete(id); funcao(); }
      }
    },
    pendentes: () => pendentes.size,
  };
}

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
  return { React, efeitos, valores, desenhar };
}

const elemento = (tipo, props) => ({ tipo, props });

function montar(electronAPI) {
  const relogio = criarRelogio();
  const { React, efeitos, valores, desenhar } = criarReact();
  const sons = [];
  const fins = [];
  const contexto = { F: React, b: { jsx: elemento, jsxs: elemento }, window: { electronAPI }, Audio: class { constructor(...argumentos) { sons.push(argumentos); } }, setTimeout: relogio.setTimeout, clearTimeout: relogio.clearTimeout };
  vm.createContext(contexto);
  const componente = vm.runInContext(fonteDaAbertura(), contexto);
  const props = { onFinished: () => fins.push(relogio) };
  desenhar(componente, props);
  const limpezas = efeitos.splice(0).map((efeito) => efeito());
  return {
    relogio,
    sons,
    fins,
    valores,
    tela: () => desenhar(componente, props),
    desmontar: () => limpezas.forEach((limpeza) => limpeza && limpeza()),
  };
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

const canalQueResponde = (versao, pedidos = []) => ({ invoke: (...argumentos) => { pedidos.push(argumentos); return Promise.resolve(versao); } });

test('a abertura pede a versão pelo canal get-app-version e avisa o fim uma vez, depois de 1 s e até 2 s', async () => {
  const pedidos = [];
  const abertura = montar(canalQueResponde('7.8.9', pedidos));
  await pausa();
  abertura.relogio.avancarAte(1000);
  assert.strictEqual(abertura.fins.length, 0);
  abertura.relogio.avancarAte(PRAZO_EM_MS);
  assert.strictEqual(abertura.fins.length, 1);
  abertura.relogio.avancarAte(10000);
  assert.strictEqual(abertura.fins.length, 1);
  assert.deepStrictEqual(pedidos, [['get-app-version']]);
});

for (const versao of ['7.8.9', '1.1.15']) {
  test(`com o canal respondendo ${versao}, a abertura mostra "versão ${versao}"`, async () => {
    const abertura = montar(canalQueResponde(versao));
    assert.doesNotMatch(textoDe(abertura.tela()), /versão/);
    await pausa();
    assert.match(textoDe(abertura.tela()), new RegExp(`versão ${versao.replace(/\./g, '\\.')}$`));
  });
}

const CANAIS_QUE_NAO_RESPONDEM = {
  'um canal que nunca responde': { invoke: () => new Promise(() => {}) },
  'um canal que falha': { invoke: () => Promise.reject(new Error('No handler registered for get-app-version')) },
  'um canal que quebra na chamada': { invoke: () => { throw new Error('ponte fechada'); } },
  'uma resposta que não é texto': { invoke: () => Promise.resolve({ success: true }) },
  'nenhuma ponte': undefined,
};

for (const [caso, electronAPI] of Object.entries(CANAIS_QUE_NAO_RESPONDEM)) {
  test(`com ${caso}, a abertura termina até 2 s e não mostra versão`, async () => {
    const abertura = montar(electronAPI);
    await pausa();
    abertura.relogio.avancarAte(PRAZO_EM_MS);
    assert.strictEqual(abertura.fins.length, 1);
    assert.doesNotMatch(textoDe(abertura.tela()), /versão/);
  });
}

test('a abertura mostra a marca, o nome e os dois pilares, sem nada da tela de carga, sem link e sem som', async () => {
  const abertura = montar(canalQueResponde('1.1.15'));
  await pausa();
  abertura.relogio.avancarAte(PRAZO_EM_MS);
  const tela = abertura.tela();
  assert.strictEqual(textoDe(tela), 'Encenario vídeo por IA câmera do iPhone versão 1.1.15');
  assert.doesNotMatch(textoDe(tela), TELA_DE_CARGA);
  const elementos = elementosDe(tela);
  assert.deepStrictEqual(elementos.map(({ tipo }) => tipo), ['div', 'i', 'div', 'div', 'img', 'span', 'div', 'span', 'span', 'span']);
  assert.deepStrictEqual(elementos.filter(({ tipo }) => tipo === 'img').map(({ props }) => props.src), ['marca.svg']);
  assert.deepStrictEqual(abertura.sons, []);
});

test('desmontada antes do fim, a abertura não avisa o fim nem grava a versão que chega depois', async () => {
  let responder;
  const abertura = montar({ invoke: () => new Promise((resolver) => { responder = resolver; }) });
  await pausa();
  abertura.relogio.avancarAte(500);
  abertura.desmontar();
  responder('7.8.9');
  await pausa();
  abertura.relogio.avancarAte(10000);
  assert.strictEqual(abertura.fins.length, 0);
  assert.strictEqual(abertura.relogio.pendentes(), 0);
  assert.deepStrictEqual(abertura.valores, ['']);
});

test('a marca é o arquivo do dist e cada classe da abertura tem estilo na folha do Encenario, que a página carrega', () => {
  const abertura = montar(canalQueResponde('1.1.15'));
  const folha = fs.readFileSync(path.join(DIST, 'encenario.css'), 'utf8');
  const classes = elementosDe(abertura.tela()).flatMap(({ props }) => (props.className || '').split(' ').filter(Boolean));
  assert.deepStrictEqual(classes, ['encenario', 'ab-linha', 'ab-centro', 'ab-nome', 'glifo', 'ab-lados', 'lado-video', 'lado-camera', 'ab-versao']);
  assert.deepStrictEqual(classes.filter((classe) => !folha.includes(`.${classe} `)), []);
  assert.ok(fs.statSync(path.join(DIST, 'marca.svg')).size > 0);
  assert.match(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8'), /<link rel="stylesheet" href="\.\/encenario\.css">/);
});
