'use strict';

const VERSAO_ESTAVEL = /^v?(\d+)\.(\d+)\.(\d+)$/;

function lerVersao(texto) {
  const achado = VERSAO_ESTAVEL.exec(String(texto).trim());
  return achado ? achado.slice(1).map(Number) : null;
}

function compararVersoes(a, b) {
  for (let posicao = 0; posicao < 3; posicao += 1) {
    if (a[posicao] !== b[posicao]) return a[posicao] - b[posicao];
  }
  return 0;
}

function maiorVersao(textos) {
  const versoes = textos.map(lerVersao).filter(Boolean);
  return versoes.length ? versoes.sort(compararVersoes).pop() : null;
}

function proximaVersao({ versaoDoApp, tagsDosReleases }) {
  const base = maiorVersao([versaoDoApp, ...tagsDosReleases]);
  if (!base) throw new Error(`Nenhuma versão válida em package.json (${versaoDoApp}) nem nas tags`);
  return `${base[0]}.${base[1]}.${base[2] + 1}`;
}

module.exports = { lerVersao, compararVersoes, maiorVersao, proximaVersao };
