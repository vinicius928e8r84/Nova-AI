'use strict';

const { PORTA_DO_CDP, esperar } = require('./ambiente');

const CANAIS_DA_ATUALIZACAO = ['update-available', 'update-not-available', 'update-downloaded', 'update-error', 'update-download-progress'];

async function acharAJanela() {
  const lista = await (await fetch(`http://127.0.0.1:${PORTA_DO_CDP}/json/list`)).json();
  return lista.find((alvo) => alvo.type === 'page' && alvo.webSocketDebuggerUrl);
}

function abrirSoquete(endereco) {
  const soquete = new WebSocket(endereco);
  return new Promise((resolver, rejeitar) => {
    soquete.onopen = () => resolver(soquete);
    soquete.onerror = rejeitar;
  });
}

function criarAvaliador(soquete) {
  const pendentes = new Map();
  let proximo = 0;
  soquete.onmessage = (mensagem) => {
    const dado = JSON.parse(mensagem.data);
    if (!pendentes.has(dado.id)) return;
    pendentes.get(dado.id)(dado);
    pendentes.delete(dado.id);
  };
  return (expressao) => new Promise((resolver) => {
    proximo += 1;
    pendentes.set(proximo, resolver);
    const parametros = { expression: expressao, awaitPromise: true, returnByValue: true };
    soquete.send(JSON.stringify({ id: proximo, method: 'Runtime.evaluate', params: parametros }));
  }).then((resposta) => {
    if (resposta.result.exceptionDetails) throw new Error(JSON.stringify(resposta.result.exceptionDetails));
    return resposta.result.result.value;
  });
}

async function conectarNaJanela() {
  const alvo = await esperar('a janela do app com a porta de depuração', acharAJanela);
  const soquete = await abrirSoquete(alvo.webSocketDebuggerUrl);
  const avaliar = criarAvaliador(soquete);
  await esperar('window.electronAPI', async () => (await avaliar('typeof window.electronAPI?.invoke')) === 'function');
  await avaliar(`window.__eventos = []; for (const canal of ${JSON.stringify(CANAIS_DA_ATUALIZACAO)}) window.electronAPI.on(canal, (dado) => window.__eventos.push([canal, dado])); true`);
  return {
    invocar: (canal) => avaliar(`window.electronAPI.invoke(${JSON.stringify(canal)})`),
    eventos: async () => JSON.parse(await avaliar('JSON.stringify(window.__eventos)')),
    fechar: () => soquete.close(),
  };
}

module.exports = { conectarNaJanela };
