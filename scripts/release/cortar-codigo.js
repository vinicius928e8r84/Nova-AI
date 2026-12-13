'use strict';

const fs = require('fs');
const path = require('path');

const semRetornoDeCarro = (texto) => texto.replace(/\r\n/g, '\n');

function acharUmaVez(texto, trecho, arquivo) {
  const primeiro = texto.indexOf(trecho);
  if (primeiro < 0 || texto.indexOf(trecho, primeiro + 1) >= 0) {
    throw new Error(`${arquivo}: o trecho âncora não aparece exatamente uma vez (a release não sai): ${JSON.stringify(trecho.slice(0, 80))}`);
  }
  return primeiro;
}

function cortarTrecho(texto, corte, arquivo) {
  const inicio = acharUmaVez(texto, corte.de, arquivo);
  return texto.slice(0, inicio) + (corte.para || '') + texto.slice(inicio + corte.de.length);
}

function cortarEntre(texto, corte, arquivo) {
  const [abertura, fechamento] = corte.entre;
  const inicio = acharUmaVez(texto, abertura, arquivo);
  const fim = texto.indexOf(fechamento, inicio + abertura.length);
  if (fim < 0 || fim - inicio !== corte.tamanho) {
    throw new Error(`${arquivo}: o corte a partir de ${JSON.stringify(abertura.slice(0, 60))} não tem ${corte.tamanho} caracteres até ${JSON.stringify(fechamento.slice(0, 60))} (a release não sai)`);
  }
  return texto.slice(0, inicio) + (corte.para || '') + texto.slice(fim);
}

function aplicarCortes(texto, cortes, arquivo) {
  return cortes.reduce((atual, corte) => (corte.entre ? cortarEntre(atual, corte, arquivo) : cortarTrecho(atual, corte, arquivo)), semRetornoDeCarro(texto));
}

function cortarOsArquivos(pasta, tabela) {
  Object.entries(tabela).forEach(([arquivo, cortes]) => {
    const caminho = path.join(pasta, arquivo);
    if (!fs.existsSync(caminho)) throw new Error(`${arquivo}: o arquivo que a release corta não existe (a release não sai)`);
    fs.writeFileSync(caminho, aplicarCortes(fs.readFileSync(caminho, 'utf8'), cortes, arquivo));
  });
}

module.exports = { aplicarCortes, cortarOsArquivos };
