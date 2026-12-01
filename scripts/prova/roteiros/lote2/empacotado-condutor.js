'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { app } = require('electron');

const SAIDA = process.env.NOVA_LOTE2_SAIDA;
const PORTA_DO_SHIM = 9333;
const PRAZO_TOTAL_EM_MS = 200000;
const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

Object.defineProperty(process, 'resourcesPath', { value: process.env.NOVA_PROVA_RECURSOS_EMPACOTADOS, configurable: true, enumerable: true });
const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

function lerOShim() {
  return new Promise(resolver => {
    http.get({ host: '127.0.0.1', port: PORTA_DO_SHIM, path: '/json/version' }, resposta => {
      const pedacos = [];
      resposta.on('data', pedaco => pedacos.push(pedaco));
      resposta.on('end', () => resolver(JSON.parse(Buffer.concat(pedacos).toString('utf8'))));
    }).on('error', () => resolver(null));
  });
}

async function esperarOShim() {
  const limite = Date.now() + 60000;
  while (Date.now() < limite) {
    const versao = await lerOShim();
    if (versao) return versao;
    await esperar(500);
  }
  throw new Error('o cdp-shim não respondeu na porta 9333');
}

function executaveisDoChrome() {
  const comando = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | ForEach-Object { $_.ExecutablePath }`;
  const saida = execFileSync('powershell.exe', ['-NoProfile', '-Command', comando], { encoding: 'utf8', windowsHide: true });
  const usados = saida.split(/\r?\n/).filter(linha => linha.startsWith(process.resourcesPath));
  return usados.length;
}

async function tentarPeloEnderecoHttp(chromium) {
  try {
    const navegador = await chromium.connectOverCDP(`http://127.0.0.1:${PORTA_DO_SHIM}`, { timeout: 15000 });
    await navegador.close();
    return { conectou: true };
  } catch (erro) {
    return { conectou: false, erro: String(erro.message).split('\n')[0].slice(0, 200) };
  }
}

async function conectarPeloWs(chromium, endereco) {
  let ultimoErro = null;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      const navegador = await chromium.connectOverCDP(endereco, { timeout: 90000 });
      return { navegador, tentativas: tentativa };
    } catch (erro) {
      ultimoErro = erro;
      await esperar(3000);
    }
  }
  throw ultimoErro;
}

async function abrirAPagina(pagina) {
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      return await pagina.goto('data:text/html,<title>prova do lote 2</title>');
    } catch (erro) {
      if (tentativa === 3) throw erro;
      await esperar(2000);
    }
  }
}

async function usarOShim() {
  const { chromium } = require(path.join(process.env.NOVA_LOTE_RAIZ, 'app', 'node_modules', 'playwright-core'));
  const antes = await esperarOShim();
  const peloHttp = await tentarPeloEnderecoHttp(chromium);
  const { navegador, tentativas } = await conectarPeloWs(chromium, antes.webSocketDebuggerUrl);
  const contexto = navegador.contexts()[0] || await navegador.newContext();
  const pagina = contexto.pages()[0] || await contexto.newPage();
  await pagina.goto('data:text/html,<title>prova do lote 2</title>');
  const titulo = await pagina.title();
  const depois = await lerOShim();
  const executaveis = executaveisDoChrome();
  return { tentativas, executaveis, peloHttp, antes: antes.Browser, depois: depois && depois.Browser, titulo, versaoDoNavegador: navegador.version() };
}

function terminar(codigo) {
  conduzindo = false;
  if (codigo === 0) app.quit();
  else sairDeVerdade(codigo);
}

app.exit = codigo => {
  if (!conduzindo && codigo === 0) sairDeVerdade(codigo);
};
setTimeout(() => terminar(4), PRAZO_TOTAL_EM_MS).unref();
app.whenReady().then(usarOShim).then(resultado => {
  fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
  terminar(0);
}, erro => {
  fs.writeFileSync(SAIDA, JSON.stringify({ erro: String(erro && erro.stack ? erro.stack : erro) }));
  terminar(1);
});
