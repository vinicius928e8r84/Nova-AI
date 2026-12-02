'use strict';

const ETAPAS = [
  ['main_comecou', 'Início do processo até o main.js começar'],
  ['requires_prontos', 'Fim dos require da main antes de o Electron ficar pronto'],
  ['app_pronto', 'Electron pronto (app.whenReady)'],
  ['janela_criada', 'Janela criada'],
  ['janela_mostrada', 'Janela mostrada'],
  ['pagina_carregando', 'Página começou a carregar'],
  ['dom_pronto', 'DOM pronto no renderer'],
  ['pagina_carregada', 'Página carregada (evento de fim de carga)'],
  ['primeira_pintura', 'Primeira pintura'],
  ['interface_utilizavel', 'Interface utilizável'],
];

function mediana(valores) {
  if (!valores.length) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 ? ordenados[meio] : (ordenados[meio - 1] + ordenados[meio]) / 2;
}

function resumir(valores) {
  const presentes = valores.filter(valor => typeof valor === 'number');
  if (!presentes.length) return { mediana: null, minimo: null, maximo: null, amostras: 0 };
  return { mediana: mediana(presentes), minimo: Math.min(...presentes), maximo: Math.max(...presentes), amostras: presentes.length };
}

function resumirEtapas(rodadas) {
  return Object.fromEntries(ETAPAS.map(([chave]) => [chave, resumir(rodadas.map(rodada => rodada.instantes[chave]))]));
}

function resumirTabela(rodadas, tabela, campos) {
  const nomes = new Set(rodadas.flatMap(rodada => Object.keys(rodada[tabela])));
  return Object.fromEntries([...nomes].map(nome => [nome, Object.fromEntries(campos.map(campo => [campo, resumir(rodadas.map(rodada => (rodada[tabela][nome] || {})[campo]))]))]));
}

function maioresPor(tabela, campo, quantidade) {
  return Object.entries(tabela)
    .filter(([, linha]) => linha[campo].mediana !== null)
    .sort((a, b) => b[1][campo].mediana - a[1][campo].mediana)
    .slice(0, quantidade);
}

function resumirRodadas(rodadas) {
  return {
    rodadas: rodadas.length,
    etapas: resumirEtapas(rodadas),
    arquivos: resumirTabela(rodadas, 'arquivos', ['inicio', 'inclusivo', 'proprio']),
    pacotes: resumirTabela(rodadas, 'pacotes', ['proprio', 'modulos']),
  };
}

module.exports = { ETAPAS, mediana, resumir, resumirRodadas, maioresPor };
