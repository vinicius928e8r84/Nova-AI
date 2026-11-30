'use strict';

const net = require('net');

function atrasarConfirmacao(soquete, kbps) {
  const escrever = soquete.write.bind(soquete);
  soquete.write = (dados, aoTerminar) => {
    if (typeof aoTerminar !== 'function') return escrever(dados);
    return escrever(dados, (erro) => (erro ? aoTerminar(erro) : setTimeout(aoTerminar, dados.length * 8 / kbps)));
  };
  return soquete;
}

function limitarBanda(kbps) {
  if (!(kbps > 0)) return () => {};
  const original = net.connect;
  net.connect = (...argumentos) => atrasarConfirmacao(original.apply(net, argumentos), kbps);
  return () => { net.connect = original; };
}

module.exports = { limitarBanda };
