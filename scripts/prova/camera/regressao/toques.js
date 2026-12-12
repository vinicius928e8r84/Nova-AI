'use strict';

function tocavel(valor) {
  return Array.isArray(valor) && valor.length === 2 && valor.every(Number.isFinite);
}

function toqueDe(toques, modelo, nome) {
  const valor = toques[modelo]?.toques?.[nome];
  return tocavel(valor) ? { x: valor[0], y: valor[1] } : null;
}

function capturaDe(toques, modelo) {
  return toques[modelo]?.captura || null;
}

function toquesSemCoordenada(toques, modelo, nomes) {
  return nomes.filter(nome => !toqueDe(toques, modelo, nome));
}

module.exports = { capturaDe, toqueDe, toquesSemCoordenada };
