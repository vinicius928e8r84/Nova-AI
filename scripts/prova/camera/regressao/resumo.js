'use strict';

const ROTULOS = { passou: 'ok', falhou: 'FALHOU', 'ainda-nao-exigido': 'ainda não exigido' };

function linhaDe(resultado) {
  if (resultado.estado === 'nao-deu') return `NÃO DEU | ${resultado.cenario} | ${resultado.detalhe}`;
  return `${ROTULOS[resultado.estado]} | ${resultado.cenario} | ${resultado.medida} | ${resultado.detalhe}`;
}

function contar(resultados, estado) {
  return resultados.filter(resultado => resultado.estado === estado).length;
}

function resumir(resultados) {
  const falhas = contar(resultados, 'falhou');
  const total = `${contar(resultados, 'passou')} passaram, ${falhas} falharam, ${contar(resultados, 'ainda-nao-exigido')} ainda não exigidas, ${contar(resultados, 'nao-deu')} não rodaram`;
  return { codigo: falhas ? 1 : 0, linhas: [...resultados.map(linhaDe), total] };
}

module.exports = { resumir };
