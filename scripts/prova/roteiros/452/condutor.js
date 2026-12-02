'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const { provar } = require('./prova');

const RAIZ = process.env.NOVA_LOTE_RAIZ || path.resolve(__dirname, '..', '..', '..', '..');
const SCRIPTS_DA_PAGINA = [path.join(RAIZ, 'app', 'dist', 'cam-live-imperfeicao.js'), path.join(__dirname, 'pagina.js')];

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-452-')));

async function rodar() {
  const janela = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await janela.loadURL('about:blank');
  for (const arquivo of SCRIPTS_DA_PAGINA) await janela.webContents.executeJavaScript(`${fs.readFileSync(arquivo, 'utf8')}\n;undefined`);
  const pagina = (funcao, ...argumentos) => janela.webContents.executeJavaScript(`window.Prova452.${funcao}(...${JSON.stringify(argumentos)})`);
  let falhas = 0;
  await provar(pagina, (nome, passou, detalhe) => {
    if (!passou) falhas++;
    console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
  });
  return falhas;
}

app.whenReady().then(rodar).then((falhas) => app.exit(falhas ? 1 : 0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  app.exit(1);
});
