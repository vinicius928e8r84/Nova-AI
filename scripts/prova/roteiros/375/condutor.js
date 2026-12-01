'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain } = require('electron');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const RAIZ = argumento('raiz');
const DADOS = argumento('dados');
const SAIDA = argumento('saida');
const SONDAS = require(argumento('sondas'));
const PASTAS_DO_APP = ['userData', 'appData', 'documents', 'downloads', 'desktop', 'videos', 'music', 'pictures', 'logs'];
const PRAZO_EM_MS = 240000;
const TENTATIVAS_DA_JANELA = 240;
const PAUSA_EM_MS = 500;
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

for (const nome of PASTAS_DO_APP) {
  fs.mkdirSync(path.join(DADOS, nome), { recursive: true });
  app.setPath(nome, path.join(DADOS, nome));
}
if (process.platform === 'win32') app.disableHardwareAcceleration();

const canais = { handle: [], on: [] };
for (const tipo of Object.keys(canais)) {
  const registrar = ipcMain[tipo].bind(ipcMain);
  ipcMain[tipo] = (canal, tratar) => {
    canais[tipo].push(canal);
    return registrar(canal, tratar);
  };
}
require(path.join(RAIZ, 'app', 'electron', 'main.js'));

const PAGINA_PRONTA = "typeof window.electronAPI === 'object' && Boolean(document.getElementById('root')) && document.getElementById('root').children.length > 0";

async function acharAJanela() {
  for (let vez = 0; vez < TENTATIVAS_DA_JANELA; vez++) {
    const janela = BrowserWindow.getAllWindows().find((aberta) => /^https?:/.test(aberta.webContents.getURL()));
    if (janela && await janela.webContents.executeJavaScript(PAGINA_PRONTA).catch(() => false)) return janela;
    await esperar(PAUSA_EM_MS);
  }
  throw new Error('a janela principal não abriu');
}

const naPagina = (janela, expressao) => janela.webContents.executeJavaScript(`(async () => {
  try { return { ok: await (${expressao}) }; } catch (erro) { return { erro: String((erro && erro.message) || erro) }; }
})()`);

async function conduzir() {
  const janela = await acharAJanela();
  const sondas = {};
  for (const [nome, expressao] of SONDAS) sondas[nome] = await naPagina(janela, expressao);
  fs.mkdirSync(SAIDA, { recursive: true });
  fs.writeFileSync(path.join(SAIDA, 'diario.json'), JSON.stringify({ plataforma: process.platform, eletron: process.versions.electron, canais, sondas }, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  app.exit(1);
});
