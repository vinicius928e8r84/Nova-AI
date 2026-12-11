'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { JANELAS, DESTINOS, nomeDaJanela, problemasDaComparacao, resumoDaComparacao } = require('../roteiros/559/conferir');

const TEXTO_DO_DESTINO = {
  'criar-video': 'Voltar Nova Automation SUÍTE E ESTÚDIO DE VÍDEO',
  studio: 'Voltar Nova Pro CoreATIVO',
  'camera-falsa': 'Voltar FALSIFICADOR DE VÍDEO MÓVEL',
  ponte: 'Voltar PONTE DE CÂMERA AO VIVO',
  controle: 'Voltar CONTROLE DO CELULAR',
  fazenda: 'Voltar FAZENDA DE NAVEGADORES',
  ajustes: 'CENTRAL DE CONTROLE',
};
const COBERTURA = { 'tela cheia': 1, janela: 0.4, null: 1 };

function medida(destino, mudar = {}) {
  return { id: destino.id, clicado: { x: 500, y: 600, visivel: true }, cobertura: COBERTURA[destino.jeito], destino: TEXTO_DO_DESTINO[destino.id], erros: [], ...mudar };
}

function diario(lado, mudar = () => ({})) {
  return { lado, janelas: JANELAS.map((janela) => ({ ...janela, destinos: DESTINOS.map((destino) => medida(destino, mudar(janela, destino))) })) };
}

const MAIN = diario('main');
const HEAD = diario('head');
const so = (nome, id, mudanca) => (janela, destino) => (nomeDaJanela(janela) === nome && destino.id === id ? mudanca : {});

test('as janelas são 1920x1080 e 1280x800 e os destinos são as seis linhas e os Ajustes, com o jeito de abrir de cada um', () => {
  assert.deepEqual(JANELAS.map(nomeDaJanela), ['1920x1080', '1280x800']);
  assert.deepEqual(DESTINOS.map(({ id, jeito }) => [id, jeito]), [['criar-video', 'tela cheia'], ['studio', 'janela'], ['camera-falsa', 'janela'], ['ponte', 'janela'], ['controle', 'janela'], ['fazenda', 'tela cheia'], ['ajustes', null]]);
  assert.ok(DESTINOS.every(({ main, head }) => main === main.toUpperCase() && head === head.toUpperCase()));
});

test('o head que abre a mesma tela da main, do mesmo jeito, passa e o resumo diz onde clicou e o que abriu', () => {
  assert.deepEqual(problemasDaComparacao(MAIN, HEAD), []);
  const resumo = resumoDaComparacao(HEAD);
  assert.equal(resumo.length, JANELAS.length * DESTINOS.length);
  assert.match(resumo[0], /^1920x1080 "CRIAR VÍDEO COM IA" clicado com o mouse em 500,600: abriu "Voltar Nova Automation .*" em tela cheia \(100% da página\)$/);
});

const DESVIOS = {
  'o head sem o botão visível': [MAIN, diario('head', so('1280x800', 'studio', { clicado: null })), /^1280x800 studio: head: nenhum botão "ENCENARIO STUDIO" visível$/],
  'o clique do head que não abre nada': [MAIN, diario('head', so('1920x1080', 'ponte', { cobertura: 0 })), /^1920x1080 ponte: head: o clique do mouse não abriu nada/],
  'a linha de janela que abre em tela cheia': [diario('main', so('1920x1080', 'controle', { cobertura: 1 })), diario('head', so('1920x1080', 'controle', { cobertura: 1 })), /^1920x1080 controle: abriu em tela cheia e devia abrir em janela$/],
  'a linha de tela cheia que abre em janela': [MAIN, diario('head', so('1280x800', 'fazenda', { cobertura: 0.5 })), /^1280x800 fazenda: abriu em janela e devia abrir em tela cheia$/],
  'a cobertura diferente da main': [MAIN, diario('head', so('1280x800', 'camera-falsa', { cobertura: 0.6 })), /^1280x800 camera-falsa: cobre 60% da página e o botão da main cobre 40%$/],
  'outra tela no lugar da de hoje': [MAIN, diario('head', so('1920x1080', 'ajustes', { destino: 'Voltar CONTROLE DO CELULAR' })), /^1920x1080 ajustes: abriu "Voltar CONTROLE DO CELULAR" e o botão da main abre "CENTRAL DE CONTROLE"$/],
  'o erro de código no console': [MAIN, diario('head', so('1920x1080', 'criar-video', { erros: ['TypeError: x is not a function'] })), /^1920x1080 criar-video: head: erro de código no console/],
  'a main sem o botão de hoje': [diario('main', so('1920x1080', 'ajustes', { clicado: null })), HEAD, /^1920x1080 ajustes: main: nenhum botão "AJUSTES" visível$/],
  'o destino sem medida': [MAIN, { lado: 'head', janelas: [] }, /^1920x1080 criar-video: head: não foi medido$/],
};

for (const [caso, [main, head, mensagem]] of Object.entries(DESVIOS)) {
  test(`a conferência reprova ${caso}`, () => {
    const problemas = problemasDaComparacao(main, head);
    assert.ok(problemas.some((problema) => mensagem.test(problema)), JSON.stringify(problemas));
  });
}

test('o erro do mermaid, que já existe sem o painel, não reprova', () => {
  const head = diario('head', so('1920x1080', 'studio', { erros: ['Uncaught ReferenceError: mermaid is not defined'] }));
  assert.deepEqual(problemasDaComparacao(MAIN, head), []);
});
