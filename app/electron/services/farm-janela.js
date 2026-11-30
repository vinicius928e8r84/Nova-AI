'use strict';

const { BrowserWindow, session } = require('electron');
const { parseProxy, responderAoLoginDoProxy } = require('./farm-rede');
const { SCRIPT_FURTIVO } = require('./farm-scripts-da-pagina');

const EVENTOS_QUE_REINJETAM_O_SCRIPT = ['did-navigate', 'did-finish-load'];
const EVENTOS_DE_CARGA_PRONTA = ['dom-ready', 'did-finish-load'];
const ESPERA_DA_CARGA_EM_MS = 12000;

async function apontarAoProxy(farm, perfil, sessao, proxy) {
  try {
    await sessao.setProxy({ proxyRules: proxy.proxyRules });
    responderAoLoginDoProxy(sessao, proxy);
  } catch (erro) {
    farm._log(perfil.id, `Proxy config error: ${erro.message}`, 'error');
  }
}

async function sessaoDoPerfil(farm, perfil) {
  const sessao = session.fromPartition(`persist:farm_${perfil.id}`, { cache: true });
  sessao.setUserAgent(perfil.ua);
  sessao.removeAllListeners('login');
  const proxy = parseProxy(perfil.proxy);
  if (proxy) await apontarAoProxy(farm, perfil, sessao, proxy);
  return sessao;
}

function criarAJanela(farm, perfil, sessao, apresentacao) {
  const tamanho = farm._getProfileWindowSize(perfil);
  const janela = new BrowserWindow({
    width: tamanho.width,
    height: tamanho.height,
    title: apresentacao.titulo,
    webPreferences: {
      session: sessao,
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
    },
    autoHideMenuBar: true,
    ...(apresentacao.mostrar ? { show: true } : {}),
  });
  if (tamanho.maximized) janela.maximize();
  janela.webContents.setUserAgent(perfil.ua);
  return janela;
}

function injetarOScriptFurtivo(janela) {
  janela.webContents.executeJavaScript(SCRIPT_FURTIVO).catch(() => {});
}

function reinjetarOScriptFurtivo(janela) {
  for (const evento of EVENTOS_QUE_REINJETAM_O_SCRIPT) janela.webContents.on(evento, () => injetarOScriptFurtivo(janela));
}

function terminarUmaVez(limite, resolver) {
  let terminou = false;
  return () => {
    if (terminou) return;
    terminou = true;
    clearTimeout(limite);
    resolver();
  };
}

function carregarComLimite(farm, perfil, janela, endereco) {
  return new Promise(resolver => {
    const limite = setTimeout(() => {
      farm._log(perfil.id, '⚠️ Page load took too long, stopping load and proceeding...', 'warn');
      try {
        janela.webContents.stop();
      } catch {}
      resolver();
    }, ESPERA_DA_CARGA_EM_MS);
    const terminar = terminarUmaVez(limite, resolver);
    for (const evento of EVENTOS_DE_CARGA_PRONTA) janela.webContents.once(evento, terminar);
    janela.loadURL(endereco).catch(() => terminar());
  });
}

module.exports = { sessaoDoPerfil, criarAJanela, reinjetarOScriptFurtivo, carregarComLimite };
