'use strict';

const { spawn } = require('child_process');
const net = require('net');

const PORTA_LOCAL = 15900;
const PORTA_NO_APARELHO = '5900';
const ESPERA_DO_TUNEL_EM_MS = 1500;
const ESPERA_DEPOIS_DO_TOQUE_EM_MS = 2500;
const PRAZO_EM_MS = 60000;
const BOTAO_ESQUERDO = 1;
const SEM_BOTAO = 0;
const SEGURANCA_SEM_SENHA = 1;

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

function pedidoDePonteiro(botao, x, y) {
  const mensagem = Buffer.alloc(6);
  mensagem.writeUInt8(5, 0);
  mensagem.writeUInt8(botao, 1);
  mensagem.writeUInt16BE(x, 2);
  mensagem.writeUInt16BE(y, 4);
  return mensagem;
}

function conversarComOServidor(soquete, aoFicarPronto) {
  let fase = 0;
  let pendente = Buffer.alloc(0);
  soquete.on('data', pedaco => {
    pendente = Buffer.concat([pendente, pedaco]);
    if (fase === 0 && pendente.length >= 12) {
      soquete.write('RFB 003.008\n');
      pendente = pendente.subarray(12);
      fase = 1;
    }
    if (fase === 1 && pendente.length >= 2) {
      soquete.write(Buffer.from([SEGURANCA_SEM_SENHA]));
      pendente = pendente.subarray(1 + pendente[0]);
      fase = 2;
    }
    if (fase === 2 && pendente.length >= 4) {
      soquete.write(Buffer.from([1]));
      pendente = pendente.subarray(4);
      fase = 3;
    }
    if (fase === 3 && pendente.length >= 24) {
      fase = 4;
      aoFicarPronto({ largura: pendente.readUInt16BE(0), altura: pendente.readUInt16BE(2) });
    }
  });
}

async function tocarNaTela(pontos, depoisDeCada = () => null) {
  const tunel = spawn('/opt/homebrew/bin/iproxy', [String(PORTA_LOCAL), PORTA_NO_APARELHO], { stdio: 'ignore' });
  try {
    await esperar(ESPERA_DO_TUNEL_EM_MS);
    const soquete = net.connect(PORTA_LOCAL, '127.0.0.1');
    const prazo = setTimeout(() => soquete.destroy(), PRAZO_EM_MS);
    await new Promise((resolver, rejeitar) => {
      soquete.on('error', rejeitar);
      conversarComOServidor(soquete, async () => {
        for (const [indice, [x, y]] of pontos.entries()) {
          soquete.write(pedidoDePonteiro(BOTAO_ESQUERDO, x, y));
          await esperar(120);
          soquete.write(pedidoDePonteiro(SEM_BOTAO, x, y));
          await esperar(ESPERA_DEPOIS_DO_TOQUE_EM_MS);
          depoisDeCada(indice);
        }
        clearTimeout(prazo);
        soquete.destroy();
        resolver();
      });
    });
  } finally {
    tunel.kill();
  }
}

module.exports = { tocarNaTela };
