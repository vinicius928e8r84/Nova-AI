'use strict';

const { performance } = require('perf_hooks');

function criarRelogio(processo = process, desempenho = performance, data = Date) {
  const decorridoNaLargada = processo.uptime() * 1000;
  const baseDoDesempenho = desempenho.now();
  const epocaDaLargada = data.now() - decorridoNaLargada;
  return {
    agora: () => decorridoNaLargada + (desempenho.now() - baseDoDesempenho),
    daEpoca: epoca => epoca - epocaDaLargada,
  };
}

module.exports = { criarRelogio };
