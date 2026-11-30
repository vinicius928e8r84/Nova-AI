'use strict';

const { spawn } = require('child_process');
const net = require('net');

const PORTA_LOCAL = 15900;
const PORTA_NO_APARELHO = '5900';
const ESPERA_DO_TUNEL_EM_MS = 1500;
const ESPERA_DEPOIS_DO_PASSO_EM_MS = 2500;
const ESPERA_ENTRE_TECLAS_EM_MS = 90;
const PRAZO_EM_MS = 90000;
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

function pedidoDeTecla(apertada, simbolo) {
  const mensagem = Buffer.alloc(8);
  mensagem.writeUInt8(4, 0);
  mensagem.writeUInt8(apertada ? 1 : 0, 1);
  mensagem.writeUInt32BE(simbolo, 4);
  return mensagem;
}

const TAMANHO_DA_RESPOSTA_INICIAL = 24;
const FASES_DA_CONVERSA = [
  { minimo: 12, responder: soquete => soquete.write('RFB 003.008\n'), consumo: () => 12 },
  { minimo: 2, responder: soquete => soquete.write(Buffer.from([SEGURANCA_SEM_SENHA])), consumo: pendente => 1 + pendente[0] },
  { minimo: 4, responder: soquete => soquete.write(Buffer.from([1])), consumo: () => 4 },
];

function conversarComOServidor(soquete, aoFicarPronto) {
  let fase = 0;
  let pendente = Buffer.alloc(0);
  soquete.on('data', pedaco => {
    pendente = Buffer.concat([pendente, pedaco]);
    while (fase < FASES_DA_CONVERSA.length && pendente.length >= FASES_DA_CONVERSA[fase].minimo) {
      FASES_DA_CONVERSA[fase].responder(soquete);
      pendente = pendente.subarray(FASES_DA_CONVERSA[fase].consumo(pendente));
      fase += 1;
    }
    if (fase === FASES_DA_CONVERSA.length && pendente.length >= TAMANHO_DA_RESPOSTA_INICIAL) {
      fase += 1;
      aoFicarPronto();
    }
  });
}

async function tocar(soquete, [x, y]) {
  soquete.write(pedidoDePonteiro(BOTAO_ESQUERDO, x, y));
  await esperar(120);
  soquete.write(pedidoDePonteiro(SEM_BOTAO, x, y));
}

async function digitar(soquete, texto) {
  for (const letra of texto) {
    soquete.write(pedidoDeTecla(true, letra.codePointAt(0)));
    soquete.write(pedidoDeTecla(false, letra.codePointAt(0)));
    await esperar(ESPERA_ENTRE_TECLAS_EM_MS);
  }
}

async function executarOsPassos(soquete, passos, depoisDeCada) {
  for (const [indice, passo] of passos.entries()) {
    if (passo.toque) await tocar(soquete, passo.toque);
    if (passo.texto) await digitar(soquete, passo.texto);
    await esperar(ESPERA_DEPOIS_DO_PASSO_EM_MS);
    depoisDeCada(indice);
  }
}

async function agirNaTela(passos, depoisDeCada = () => null) {
  const tunel = spawn('/opt/homebrew/bin/iproxy', [String(PORTA_LOCAL), PORTA_NO_APARELHO], { stdio: 'ignore' });
  try {
    await esperar(ESPERA_DO_TUNEL_EM_MS);
    const soquete = net.connect(PORTA_LOCAL, '127.0.0.1');
    const prazo = setTimeout(() => soquete.destroy(), PRAZO_EM_MS);
    await new Promise((resolver, rejeitar) => {
      soquete.on('error', rejeitar);
      conversarComOServidor(soquete, async () => {
        await executarOsPassos(soquete, passos, depoisDeCada);
        clearTimeout(prazo);
        soquete.destroy();
        resolver();
      });
    });
  } finally {
    tunel.kill();
  }
}

module.exports = { agirNaTela };
