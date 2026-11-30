'use strict';
const fs = require('fs');
const { exec } = require('child_process');
const WebSocket = require('ws');
const axios = require('axios');
const { executarComando } = require('./android-adb');

const PORTA_DO_CDP = 9222;
const ENDERECO_DAS_ABAS = `http://localhost:${PORTA_DO_CDP}/json`;
const ATIVIDADE_DO_CHROME = 'com.android.chrome/com.google.android.apps.chrome.Main';
const ESPERA_DO_CHROME_MS = 4000;
const ESPERA_DA_PAGINA_MS = 5000;
const ERRO_SEM_ADB = 'ADB missing.';
const ERRO_NO_ENCAMINHAMENTO = 'CDP Port forwarding failed.';
const ERRO_SEM_ABAS = 'No active Chrome tabs found. Make sure Chrome is running.';
const ERRO_SEM_DEPURADOR = 'Debugger WebSocket URL not found.';
const ERRO_NA_CONSULTA = 'Could not connect to Chrome debugging interface.';

const pausar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));
const abaDeTrabalho = (abas) => abas.find((aba) => aba.type === 'page') || abas[0];

const scriptDaBusca = (texto) => `
                                        (function() {
                                            // Check standard inputs
                                            const inputs = [
                                                document.querySelector('input[name="q"]'),
                                                document.querySelector('input[type="search"]'),
                                                document.querySelector('input[placeholder*="Search"]'),
                                                document.querySelector('input[placeholder*="search"]')
                                            ];
                                            const searchInput = inputs.find(el => el !== null);
                                            if (searchInput) {
                                                searchInput.value = "${texto}";
                                                // Try submitting the form
                                                if (searchInput.form) {
                                                    searchInput.form.submit();
                                                    return "Form submitted successfully";
                                                }
                                                // Fallback: Dispatch Enter event
                                                const enterEvent = new KeyboardEvent('keydown', {
                                                    bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', keyCode: 13
                                                });
                                                searchInput.dispatchEvent(enterEvent);
                                                return "Enter event dispatched";
                                            }
                                            return "Search input element not found";
                                        })()
                                    `

function aguardarResposta(socket, id) {
  return new Promise((resolver) => {
    const ouvinte = (dados) => {
      const resposta = JSON.parse(dados);
      if (resposta.id !== id) return;
      socket.off('message', ouvinte);
      resolver(resposta.result);
    };
    socket.on('message', ouvinte);
  });
}

class SessaoDoCdp {
  constructor(socket) {
    this.socket = socket;
    this.proximoId = 1;
  }

  enviar(metodo, parametros = {}) {
    const id = this.proximoId++;
    const payload = JSON.stringify({ id, method: metodo, params: parametros });
    const resposta = aguardarResposta(this.socket, id);
    this.socket.send(payload);
    return resposta;
  }
}

async function buscarNaPagina(sessao, busca) {
  console.info(`[PhysicalMobile] Injecting search script for term: ${busca}`);
  const resultado = await sessao.enviar('Runtime.evaluate', { expression: scriptDaBusca(busca) });
  console.info('[PhysicalMobile] Eval result:', resultado);
}

async function navegarEBuscar(socket, url, busca) {
  const sessao = new SessaoDoCdp(socket);
  try {
    console.info(`[PhysicalMobile] Navigating to: ${url}`);
    await sessao.enviar('Page.navigate', { url });
    await pausar(ESPERA_DA_PAGINA_MS);
    if (busca) await buscarNaPagina(sessao, busca);
    socket.close();
    return { success: true };
  } catch (erro) {
    console.error('[PhysicalMobile] Automation loop failed:', erro);
    socket.close();
    return { success: false, error: erro.message };
  }
}

function conversarComAAba(enderecoDoSocket, url, busca) {
  return new Promise((resolver) => {
    const socket = new WebSocket(enderecoDoSocket);
    socket.on('open', () => navegarEBuscar(socket, url, busca).then(resolver));
    socket.on('error', (erro) => {
      console.error('[PhysicalMobile] WebSocket debugger error:', erro);
      resolver({ success: false, error: erro.message });
    });
  });
}

async function conectarNoDepurador(url, busca) {
  try {
    const abas = (await axios.get(ENDERECO_DAS_ABAS)).data;
    if (!abas || abas.length === 0) return { success: false, error: ERRO_SEM_ABAS };
    const enderecoDoSocket = abaDeTrabalho(abas).webSocketDebuggerUrl;
    if (!enderecoDoSocket) return { success: false, error: ERRO_SEM_DEPURADOR };
    console.info(`[PhysicalMobile] Connecting to Chrome debugger socket: ${enderecoDoSocket}`);
    return await conversarComAAba(enderecoDoSocket, url, busca);
  } catch (erro) {
    console.error('[PhysicalMobile] Failed to fetch debugger tabs:', erro.message);
    return { success: false, error: ERRO_NA_CONSULTA };
  }
}

async function encaminharAPortaDoCdp(adb, deviceId) {
  const { erro, erroPadrao } = await executarComando(`"${adb}" -s ${deviceId} forward tcp:${PORTA_DO_CDP} localabstract:chrome_devtools_remote`);
  if (!erro) return null;
  console.error('[PhysicalMobile] Failed to set up port forwarding:', erroPadrao);
  return { success: false, error: ERRO_NO_ENCAMINHAMENTO };
}

async function automatizarChromeDoAndroid(servico, deviceId, url, busca) {
  const adb = servico.adbPath;
  if (!fs.existsSync(adb)) return { success: false, error: ERRO_SEM_ADB };
  console.info(`[PhysicalMobile] Initializing browser automation on device ${deviceId}...`);
  const falha = await encaminharAPortaDoCdp(adb, deviceId);
  if (falha) return falha;
  exec(`"${adb}" -s ${deviceId} shell am start -n ${ATIVIDADE_DO_CHROME}`);
  await pausar(ESPERA_DO_CHROME_MS);
  return conectarNoDepurador(url, busca);
}

module.exports = { automatizarChromeDoAndroid };
