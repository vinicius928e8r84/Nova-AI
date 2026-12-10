'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { JANELAS, ehLarga, nomeDaJanela, problemasDaComparacao, resumoDaComparacao } = require('../roteiros/567/conferir');

const BOTAO_DA_COLUNA = { texto: 'AJUSTES', titulo: '', x: 227, y: 474, largura: 425, altura: 45, visivel: true };
const BOTAO_DA_BARRA = { texto: '', titulo: 'Ajustes', x: 719, y: 28, largura: 33, altura: 33, visivel: true };
const escondido = (botao) => ({ ...botao, visivel: false });

function medida(janela, botoes) {
  const clicado = botoes.find((botao) => botao.visivel) || null;
  return { ...janela, zoomDoApp: 0.96, zoom: 1, pagina: [janela.largura, janela.altura], botoes, clicado, abriuOsAjustes: Boolean(clicado), erros: [] };
}

const botoesDoHead = (janela) => (ehLarga(janela) ? [escondido(BOTAO_DA_BARRA), BOTAO_DA_COLUNA] : [BOTAO_DA_BARRA, escondido(BOTAO_DA_COLUNA)]);
const botoesDaMain = (janela) => [ehLarga(janela) ? escondido(BOTAO_DA_BARRA) : BOTAO_DA_BARRA];
const HEAD = { lado: 'head', janelas: JANELAS.map((janela) => medida(janela, botoesDoHead(janela))) };
const MAIN = { lado: 'main', janelas: JANELAS.map((janela) => medida(janela, botoesDaMain(janela))) };

function trocar(diario, nome, mudar) {
  return { ...diario, janelas: diario.janelas.map((item) => (nomeDaJanela(item) === nome ? mudar(item) : item)) };
}

test('as janelas medidas são 1400x900 e 1080x800, mais as duas de cada lado dos 768 px do md', () => {
  assert.deepEqual(JANELAS.map(nomeDaJanela), ['1400x900', '1080x800', '768x800', '767x800']);
});

test('a main sem Ajustes visível de 768 px para cima e o head com um só, que abre os Ajustes, passam e o resumo diz o que foi clicado', () => {
  assert.deepEqual(problemasDaComparacao(MAIN, HEAD), []);
  const resumo = resumoDaComparacao(MAIN, HEAD);
  assert.equal(resumo.length, 8);
  assert.equal(resumo[0], 'main 1400x900 (zoom do app 0.96, medido em 1): nenhum botão de Ajustes visível (1 no DOM, todos escondidos)');
  assert.equal(resumo[5], 'head 1080x800 (zoom do app 0.96, medido em 1): botão "AJUSTES" visível em 227,474 (425x45), clicado com o mouse no centro, abriu os Ajustes');
  assert.match(resumo[7], /^head 767x800 .*botão "title=Ajustes" visível em 719,28/);
});

const DESVIOS = {
  'o head com o botão da coluna escondido': [MAIN, trocar(HEAD, '1080x800', (item) => medida(item, item.botoes.map(escondido))), 'head 1080x800: esperava 1 botão de Ajustes visível e achei 0'],
  'o head com os dois botões visíveis': [MAIN, trocar(HEAD, '1400x900', (item) => medida(item, [BOTAO_DA_BARRA, BOTAO_DA_COLUNA])), 'head 1400x900: esperava 1 botão de Ajustes visível e achei 2'],
  'o head só com o ícone da barra visível na janela larga': [MAIN, trocar(HEAD, '768x800', (item) => medida(item, [BOTAO_DA_BARRA])), /^head 768x800: o botão visível não é o AJUSTES da coluna de status/],
  'o head só com o botão da coluna visível na janela estreita': [MAIN, trocar(HEAD, '767x800', (item) => medida(item, [BOTAO_DA_COLUNA])), /^head 767x800: o botão visível não é o ícone de Ajustes da barra de cima/],
  'o clique que não abre os Ajustes': [MAIN, trocar(HEAD, '1080x800', (item) => ({ ...item, abriuOsAjustes: false })), 'head 1080x800: o clique do mouse no centro do botão não abriu os Ajustes'],
  'a página com outro tamanho': [MAIN, trocar(HEAD, '1080x800', (item) => ({ ...item, pagina: [1125, 833] })), 'head 1080x800: a página ficou com 1125x833'],
  'erro de código no console depois do clique': [MAIN, trocar(HEAD, '1400x900', (item) => ({ ...item, erros: ['TypeError: vl is not a function'] })), 'head 1400x900: erro de código no console: ["TypeError: vl is not a function"]'],
  'a janela que não foi medida': [MAIN, { ...HEAD, janelas: HEAD.janelas.slice(0, 3) }, 'head 767x800: a janela não foi medida'],
  'a main que já mostra Ajustes na janela larga': [trocar(MAIN, '1400x900', (item) => medida(item, [BOTAO_DA_COLUNA])), HEAD, 'main 1400x900: já mostra 1 botão de Ajustes visível; a conferência do head não provaria nada'],
  'a main sem o ícone da barra na janela estreita': [trocar(MAIN, '767x800', (item) => medida(item, [escondido(BOTAO_DA_BARRA)])), HEAD, 'main 767x800: esperava 1 botão de Ajustes visível e achei 0'],
};

for (const [caso, [main, head, problema]] of Object.entries(DESVIOS)) {
  test(`a conferência reprova ${caso}`, () => {
    const problemas = problemasDaComparacao(main, head);
    assert.equal(problemas.length, 1, JSON.stringify(problemas));
    if (problema instanceof RegExp) assert.match(problemas[0], problema);
    else assert.equal(problemas[0], problema);
  });
}
