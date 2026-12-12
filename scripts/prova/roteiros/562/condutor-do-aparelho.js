'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const { ABAS_QUE_RESPONDEM, PREPARO_DO_IPHONE } = require('./conferir');
const { scriptDaPagina } = require('./injetar-pagina');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const RAIZ = argumento('raiz');
const DADOS = argumento('dados');
const SAIDA = argumento('saida');
const LADO = argumento('lado');
const PREPARO = argumento('preparo');
const PASTAS_DO_APP = ['userData', 'appData', 'documents', 'downloads', 'desktop', 'videos', 'music', 'pictures', 'logs'];
const PRAZO_EM_MS = 400000;
const TENTATIVAS = 240;
const PAUSA_EM_MS = 500;
const ESPERA_DO_APARELHO_EM_MS = 12000;
const ESPERA_DO_CLIQUE_EM_MS = 1200;
const PAGINA_PRONTA = "typeof window.electronAPI === 'object' && document.querySelectorAll('button').length > 5";
const APARELHOS = "window.electronAPI.invoke('physical-mobile:get-status').then((resposta) => (resposta.devices || []).map((aparelho) => ({ id: aparelho.id, ios: Boolean(aparelho.ios || String(aparelho.id).startsWith('ios-')) })))";
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

for (const nome of PASTAS_DO_APP) {
  fs.mkdirSync(path.join(DADOS, nome), { recursive: true });
  app.setPath(nome, path.join(DADOS, nome));
}
fs.mkdirSync(SAIDA, { recursive: true });

require(path.join(RAIZ, 'app', 'electron', 'main.js'));

function levarOPreparoDoIphone() {
  if (!PREPARO) return;
  const destino = path.join(app.getPath('userData'), PREPARO_DO_IPHONE);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.copyFileSync(PREPARO, destino);
}

levarOPreparoDoIphone();

const executar = (janela, codigo) => janela.webContents.executeJavaScript(codigo);
const pedir = (janela, funcao, ...argumentos) => executar(janela, `window.__p562.${funcao}(${argumentos.map((valor) => JSON.stringify(valor)).join(',')})`);
const janelaDoApp = () => BrowserWindow.getAllWindows().find((aberta) => /^(https?|file):/.test(aberta.webContents.getURL()));

async function acharAJanela() {
  for (let tentativa = 0; tentativa < TENTATIVAS; tentativa += 1) {
    const janela = janelaDoApp();
    if (janela && (await executar(janela, PAGINA_PRONTA).catch(() => false))) return janela;
    await esperar(PAUSA_EM_MS);
  }
  throw new Error('a janela do app não ficou pronta');
}

async function clicarE(janela, funcao, ...argumentos) {
  const feito = await pedir(janela, funcao, ...argumentos);
  await esperar(ESPERA_DO_CLIQUE_EM_MS);
  return feito;
}

async function fotografar(janela, nome) {
  const arquivo = path.join(SAIDA, `${LADO}-aparelho-${nome}.png`.replace(/\s+/g, '-').toLowerCase());
  fs.writeFileSync(arquivo, (await janela.webContents.capturePage()).toPNG());
  return arquivo;
}

async function conduzir() {
  const janela = await acharAJanela();
  await executar(janela, scriptDaPagina());
  const diario = { lado: LADO, plataforma: process.platform, aparelhos: await executar(janela, APARELHOS), abas: {} };
  diario.abriu = await clicarE(janela, 'abrir');
  await clicarE(janela, 'clicarNa', 'iPhone');
  await esperar(ESPERA_DO_APARELHO_EM_MS);
  for (const aba of ABAS_QUE_RESPONDEM) {
    const achou = await clicarE(janela, 'clicarNa', aba);
    diario.abas[aba] = { achou, controles: await pedir(janela, 'inventario'), foto: await fotografar(janela, aba) };
  }
  await clicarE(janela, 'clicarNa', 'Dispositivos');
  diario.abrirControle = (await pedir(janela, 'inventario')).some((controle) => controle.chave.startsWith('ABRIR CONTROLE'));
  const iphone = diario.aparelhos.find((aparelho) => aparelho.ios);
  diario.cartaoDoIphone = iphone ? await pedir(janela, 'cartao', iphone.id) : [];
  fs.writeFileSync(path.join(SAIDA, `${LADO}-aparelho.json`), JSON.stringify(diario, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  app.exit(1);
});
