'use strict';

const PASTA_DO_APP = 'app/';
const IRRELEVANTES = [
  /(^|\/)test\//,
  /\.(test|palco|cenas)\.[cm]?js$/,
  /\.md$/i,
  /(^|\/)\.gitignore$/,
];

function ehMudancaRelevante(caminho) {
  const normalizado = String(caminho).split(String.fromCharCode(92)).join('/');
  if (!normalizado.startsWith(PASTA_DO_APP)) return false;
  return !IRRELEVANTES.some((padrao) => padrao.test(normalizado));
}

function haMudancaRelevante(caminhos) {
  return caminhos.some(ehMudancaRelevante);
}

module.exports = { ehMudancaRelevante, haMudancaRelevante };
