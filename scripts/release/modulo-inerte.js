'use strict';

const inerte = new Proxy(function moduloInerte() {}, {
  get: (alvo, chave) => (chave === 'then' || typeof chave === 'symbol' ? undefined : inerte),
  apply: () => undefined,
  construct: () => inerte,
});

module.exports = inerte;
