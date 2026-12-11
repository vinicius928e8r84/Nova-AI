'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { problemasDoDiario, resumoDoDiario } = require('../roteiros/557/conferir');

const VERSAO = '1.1.15';
const TEXTO = `Encenario\nVÍDEO POR IA\nCÂMERA DO IPHONE\nversão ${VERSAO}`;

const medida = (mudanca = {}) => ({ apareceu: 190, saiu: 2010, duracao: 1820, versao: `versão ${VERSAO}`, texto: TEXTO, fundo: 'rgb(11, 11, 13)', controles: 0, sons: [], ...mudanca });
const parada = (fontesDoNome, mudanca = {}) => ({ texto: TEXTO, marca: { src: 'marca.svg', carregou: true }, fontesDoNome, fontesDosLados: ['JetBrains Mono'], capturas: ['a.png'], terminouDepoisDeSolta: true, ...mudanca });

function diario(mudar = () => {}) {
  const lido = {
    plataforma: 'darwin',
    eletron: '34.5.8',
    versaoDoApp: VERSAO,
    rodadas: {
      comRede: { medida: medida(), parada: parada(['Bricolage Grotesque 96pt ExtraBold']) },
      semRede: { medida: medida(), parada: parada(['Bricolage Grotesque 96pt ExtraBold']) },
    },
    cortados: ['https://fonts.googleapis.com/css2?family=JetBrains+Mono'],
    erros: ['Uncaught ReferenceError: mermaid is not defined'],
  };
  mudar(lido);
  return lido;
}

test('o diário da abertura certa passa nas duas rodadas e o resumo diz tempo, versão, som e fontes', () => {
  assert.deepStrictEqual(problemasDoDiario(diario(), VERSAO), []);
  const resumo = resumoDoDiario(diario());
  assert.match(resumo[0], /^com rede, recarregada sem cache: a abertura ficou 1820 ms na tela .*"versão 1\.1\.15"; sons: 0; nome em Bricolage Grotesque 96pt ExtraBold/);
  assert.match(resumo[1], /^sem rede, .*nome em Bricolage Grotesque 96pt ExtraBold.*1 pedidos de fora cortados$/);
});

const CASOS = {
  'a abertura que passa de 2 s': [(lido) => { lido.rodadas.semRede.medida.duracao = 2001; }, 'sem rede: a abertura ficou 2001 ms na tela, acima de 2000 ms'],
  'a abertura que não termina': [(lido) => { Object.assign(lido.rodadas.comRede.medida, { saiu: null, duracao: null }); }, 'com rede: a abertura não terminou'],
  'a abertura que não aparece': [(lido) => { lido.rodadas.comRede.medida = null; }, 'com rede: a abertura não apareceu'],
  'a versão que não chegou do processo principal': [(lido) => { lido.rodadas.comRede.medida.versao = ''; }, 'com rede: a versão mostrada foi "", e o processo principal diz 1.1.15'],
  'o texto da tela de carga': [(lido) => { lido.rodadas.comRede.medida.texto = 'CARGA.SISTEMA\nHOST: CLIENTE NOVA'; }, 'com rede: a abertura ainda mostra texto da tela de carga: "CARGA.SISTEMA HOST: CLIENTE NOVA"'],
  'um ícone de rede social': [(lido) => { lido.rodadas.comRede.medida.controles = 5; }, 'com rede: a abertura tem 5 link, botão ou ícone'],
  'o som da abertura': [(lido) => { lido.rodadas.comRede.medida.sons = [{ origem: 'audio/loading.wav', quando: 500 }]; }, 'com rede: a abertura tocou som: audio/loading.wav'],
  'a folha do Encenario que não carregou': [(lido) => { lido.rodadas.semRede.medida.fundo = 'rgba(0, 0, 0, 0)'; }, 'sem rede: o fundo da abertura é rgba(0, 0, 0, 0), não o do encenario.css (rgb(11, 11, 13))'],
  'a marca que não carregou': [(lido) => { lido.rodadas.comRede.parada.marca.carregou = false; }, 'com rede, parada: a marca não carregou ({"src":"marca.svg","carregou":false})'],
  'o nome sem a fonte com a rede no ar': [(lido) => { lido.rodadas.comRede.parada.fontesDoNome = ['Helvetica Neue']; }, 'com rede, parada: o nome foi desenhado com ["Helvetica Neue"], não com a Bricolage Grotesque que vem no app'],
  'o nome na fonte do sistema com a rede cortada': [(lido) => { lido.rodadas.semRede.parada.fontesDoNome = ['.SF NS']; }, 'sem rede, parada: o nome foi desenhado com [".SF NS"], não com a Bricolage Grotesque que vem no app'],
  'a Bricolage pedida pela rede': [(lido) => { lido.cortados.push('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque'); }, 'sem rede: a página ainda pede a Bricolage Grotesque pela rede: https://fonts.googleapis.com/css2?family=Bricolage+Grotesque'],
  'o arquivo da fonte que não carregou': [(lido) => { lido.erros.push('Failed to load resource: fontes/bricolage-grotesque.woff2'); }, 'o console mostrou erro da abertura: Failed to load resource: fontes/bricolage-grotesque.woff2'],
  'a rede que não foi cortada': [(lido) => { lido.cortados = []; }, 'sem rede: nenhum pedido às fontes do Google foi cortado; a rodada não provou a queda'],
  'o erro da folha no console': [(lido) => { lido.erros.push('Failed to load resource: encenario.css'); }, 'o console mostrou erro da abertura: Failed to load resource: encenario.css'],
  'o condutor que parou': [(lido) => { lido.falha = 'a abertura não apareceu'; }, 'o condutor parou: a abertura não apareceu'],
};

for (const [caso, [mudar, problema]] of Object.entries(CASOS)) {
  test(`reprova ${caso} e diz o motivo`, () => {
    assert.deepStrictEqual(problemasDoDiario(diario(mudar), VERSAO), [problema]);
  });
}

test('reprova o processo principal que diz outra versão que a do app/package.json, mesmo com a página igual a ele', () => {
  assert.deepStrictEqual(problemasDoDiario(diario(), '2.0.0'), ['o processo principal diz 1.1.15 e o app/package.json diz 2.0.0']);
});

test('som tocado fora da abertura, depois que ela saiu, não conta', () => {
  const lido = diario((dados) => { dados.rodadas.comRede.medida.sons = [{ origem: 'audio/button.wav', quando: 5000 }]; });
  assert.deepStrictEqual(problemasDoDiario(lido, VERSAO), []);
});
