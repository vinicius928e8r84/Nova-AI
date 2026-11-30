'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { app } = require('electron');

const SAIDA = path.resolve(process.env.NOVA_LOTE1_SAIDA);
const APP = path.join(process.resourcesPath, 'app');
const PRAZO_TOTAL_EM_MS = 150000;
const PAGINA_DE_PROVA = 'data:text/html,<title>cdp-shim-no-app-empacotado</title>';

const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

const doApp = nome => require(path.join(APP, 'electron', 'services', nome));

function lerJson(endereco) {
  return new Promise((resolver, rejeitar) => {
    http.get(endereco, resposta => {
      let corpo = '';
      resposta.on('data', pedaco => { corpo += pedaco; });
      resposta.on('end', () => resolver({ status: resposta.statusCode, json: JSON.parse(corpo) }));
    }).on('error', rejeitar);
  });
}

const versaoDo = executavel => execFileSync(executavel, ['--version'], { encoding: 'utf8', timeout: 20000 }).trim();

function navegadoresDoApp() {
  const embutido = doApp('platform-utils').findBundledChromiumExecutable([path.join(process.resourcesPath, 'browsers')]);
  const doSistema = doApp('mac-native').browser('chrome');
  return {
    chromiumEmbutido: embutido ? { dentroDoPacote: embutido.startsWith(process.resourcesPath), versao: versaoDo(embutido) } : null,
    chromeDoSistema: doSistema ? { versao: versaoDo(doSistema) } : null,
    escolhidoPeloBrowserManager: path.relative(process.resourcesPath, doApp('browser-perfil').escolherExecutavel() || ''),
  };
}

function pythonDoApp() {
  const achado = doApp('python-runtime').python({ platform: 'darwin', roots: [process.resourcesPath] });
  const embutido = achado.startsWith(process.resourcesPath);
  const saida = execFileSync(achado, ['-c', 'import sys; print(sys.version.split()[0])'], { encoding: 'utf8', timeout: 30000 }).trim();
  return { embutido, caminho: embutido ? path.relative(process.resourcesPath, achado) : 'python do sistema', versao: saida };
}

async function pelaPonteDoCdp() {
  const { startCdpShim, stopCdpShim } = doApp('cdp-shim');
  const enderecoDoWs = await startCdpShim();
  const porta = new URL(enderecoDoWs).port;
  const versao = await lerJson(`http://127.0.0.1:${porta}/json/version`).catch(erro => ({ erro: erro.message }));
  const { chromium } = require(path.join(APP, 'node_modules', 'playwright'));
  const navegador = await chromium.connectOverCDP(enderecoDoWs);
  try {
    const contexto = navegador.contexts()[0] || await navegador.newContext();
    const pagina = contexto.pages()[0] || await contexto.newPage();
    await pagina.goto(PAGINA_DE_PROVA);
    return { versaoRespondeu: Boolean(versao.json && versao.json.webSocketDebuggerUrl), tituloDaPagina: await pagina.title(), navegadorAberto: doApp('browser-manager').browserService.isRunning() };
  } finally {
    await navegador.close().catch(() => null);
    stopCdpShim();
  }
}

async function conduzir() {
  const resultado = { pid: process.pid, dono: process.env.NOVA_PROCESS_OWNER, empacotado: app.isPackaged };
  resultado.navegadores = navegadoresDoApp();
  resultado.python = pythonDoApp();
  resultado.cdp = await pelaPonteDoCdp();
  return resultado;
}

function sair() {
  conduzindo = false;
  app.quit();
}

app.exit = codigo => {
  if (!conduzindo) sairDeVerdade(codigo);
};
setTimeout(() => sairDeVerdade(4), PRAZO_TOTAL_EM_MS).unref();
app.whenReady().then(conduzir).then(resultado => {
  fs.writeFileSync(SAIDA, JSON.stringify(resultado));
  sair();
}, erro => {
  fs.writeFileSync(SAIDA, JSON.stringify({ erro: erro && erro.stack ? erro.stack : String(erro) }));
  sairDeVerdade(1);
});
