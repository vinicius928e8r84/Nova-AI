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
const TELAS = JSON.parse(argumento('telas'));
const MENSAGEM_DE_PROGRESSO = argumento('progresso');
const PASTAS_DO_APP = ['userData', 'appData', 'documents', 'downloads', 'desktop', 'videos', 'music', 'pictures', 'logs'];
const PRAZO_EM_MS = 240000;
const TENTATIVAS_DA_JANELA = 240;
const PAUSA_EM_MS = 500;
const ESPERA_DA_TELA_EM_MS = 5000;
const NIVEL_DE_ERRO = 3;
const RELOGIO = /^\d{2}:\d{2}:\d{2}$/;
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

for (const nome of PASTAS_DO_APP) {
  fs.mkdirSync(path.join(DADOS, nome), { recursive: true });
  app.setPath(nome, path.join(DADOS, nome));
}

const diario = { plataforma: process.platform, eletron: process.versions.electron, erros: [], acoes: [], telas: {} };

const registrarHandle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (canal, tratar) => registrarHandle(canal, (evento, dados, ...resto) => {
  if (canal === 'virtual-cam:control') diario.acoes.push(dados && dados.action);
  return tratar(evento, dados, ...resto);
});

app.on('web-contents-created', (_evento, conteudo) => {
  conteudo.on('console-message', (_mensagem, nivel, texto) => {
    if (nivel >= NIVEL_DE_ERRO) diario.erros.push(texto);
  });
});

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

const clicarNoMenu = (rotulo) => `(() => {
  const comOTexto = [...document.querySelectorAll('body *')].filter((elemento) => (elemento.innerText || '').trim() === ${JSON.stringify(rotulo)});
  const folha = comOTexto.find((elemento) => ![...elemento.children].some((filho) => comOTexto.includes(filho)));
  if (!folha) return false;
  (folha.closest('button, a, [role="button"]') || folha).click();
  return true;
})()`;

const textoDaTela = 'document.body.innerText';

async function visitar(janela, { nome, rotulo }) {
  const acoesAntes = diario.acoes.length;
  const errosAntes = diario.erros.length;
  const clicou = await janela.webContents.executeJavaScript(clicarNoMenu(rotulo));
  await esperar(ESPERA_DA_TELA_EM_MS);
  const visita = { clicou, acoes: diario.acoes.slice(acoesAntes) };
  if (MENSAGEM_DE_PROGRESSO && nome === 'controle do celular') {
    janela.webContents.send('physical-mobile:setup-progress', { message: MENSAGEM_DE_PROGRESSO });
    await esperar(PAUSA_EM_MS * 2);
    const texto = (await janela.webContents.executeJavaScript(textoDaTela)).toLowerCase();
    visita.progressoNaTela = texto.includes(`[engine setup] ${MENSAGEM_DE_PROGRESSO}`.toLowerCase());
  }
  visita.erros = diario.erros.slice(errosAntes);
  diario.telas[nome] = visita;
}

async function conduzir() {
  const janela = await acharAJanela();
  await esperar(ESPERA_DA_TELA_EM_MS);
  const linhas = (await janela.webContents.executeJavaScript(textoDaTela)).split('\n').map((linha) => linha.trim()).filter(Boolean);
  diario.menu = linhas.slice(0, Math.max(0, linhas.findIndex((linha) => RELOGIO.test(linha))));
  diario.chavesDoVirtualCam = await janela.webContents.executeJavaScript('Object.keys(window.electronAPI.virtualCam).sort()');
  diario.errosDaAbertura = diario.erros.slice();
  for (const tela of TELAS) await visitar(janela, tela);
  fs.mkdirSync(SAIDA, { recursive: true });
  fs.writeFileSync(path.join(SAIDA, 'diario.json'), JSON.stringify(diario, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  app.exit(1);
});
