'use strict';

const { esperar } = require('./ambiente');

const ESPERA_DA_PRIMEIRA_ABERTURA = 600000;
const CANAIS_DA_ATUALIZACAO = ['update-available', 'update-not-available', 'update-downloaded', 'update-error', 'update-download-progress'];

async function acharAJanela(porta) {
  const lista = await (await fetch(`http://127.0.0.1:${porta}/json/list`, { signal: AbortSignal.timeout(5000) })).json();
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

async function conectarNaJanela(porta) {
  const alvo = await esperar('a janela do app com a porta de depuração', () => acharAJanela(porta), ESPERA_DA_PRIMEIRA_ABERTURA);
  const soquete = await abrirSoquete(alvo.webSocketDebuggerUrl);
  const avaliar = criarAvaliador(soquete);
  await esperar('a página do app carregada com window.electronAPI', async () => (await avaliar("location.href !== 'about:blank' && document.readyState === 'complete' && typeof window.electronAPI?.invoke === 'function'")) === true, ESPERA_DA_PRIMEIRA_ABERTURA);
  await avaliar(`window.__eventos = []; for (const canal of ${JSON.stringify(CANAIS_DA_ATUALIZACAO)}) window.electronAPI.on(canal, (dado) => window.__eventos.push([canal, dado])); true`);
  return {
    invocar: (canal) => avaliar(`window.electronAPI.invoke(${JSON.stringify(canal)})`),
    eventos: async () => {
      const texto = await avaliar('JSON.stringify(window.__eventos)');
      if (texto === undefined) throw new Error('a janela recarregou depois de ligar a escuta e os eventos se perderam');
      return JSON.parse(texto);
    },
    fechar: () => soquete.close(),
  };
}

module.exports = { conectarNaJanela };
