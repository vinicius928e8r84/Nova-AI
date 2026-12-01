'use strict';

function criarMarcas(agora) {
  const instantes = {};
  return {
    marcar(nome) {
      if (instantes[nome] === undefined) instantes[nome] = agora();
    },
    marcarEm(nome, instante) {
      if (instantes[nome] === undefined) instantes[nome] = instante;
    },
    instantes: () => ({ ...instantes }),
  };
}

const INTERFACE_UTILIZAVEL = 'interface_utilizavel';

function interfaceEstaUtilizavel(leitura) {
  return Boolean(leitura) && leitura.filhos > 0 && leitura.controles > 0 && !leitura.telaDeCarga && Boolean(leitura.pintura);
}

module.exports = { criarMarcas, interfaceEstaUtilizavel, INTERFACE_UTILIZAVEL };
