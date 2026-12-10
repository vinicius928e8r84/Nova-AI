'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const { JANELAS } = require('./conferir');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const RAIZ = argumento('raiz');
const DADOS = argumento('dados');
const SAIDA = argumento('saida');
const LADO = argumento('lado');
const PASTAS_DO_APP = ['userData', 'appData', 'documents', 'downloads', 'desktop', 'videos', 'music', 'pictures', 'logs'];
const PRAZO_EM_MS = 400000;
const TENTATIVAS_DA_JANELA = 240;
const PAUSA_EM_MS = 500;
const ESPERA_DA_TELA_EM_MS = 4000;
const ESPERA_DO_CLIQUE_EM_MS = 1800;
const NIVEL_DE_ERRO = 3;
const PAGINA_PRONTA = "typeof window.electronAPI === 'object' && document.querySelectorAll('button').length > 5";
const TAMANHO_DA_PAGINA = '[window.innerWidth, window.innerHeight]';
const ZOOM_DO_APP = 'window.electronAPI.getZoomFactor()';
const ZOOM_EM_CEM = 'window.electronAPI.setZoomFactor(1)';
const MODAL_DE_AJUSTES_ABERTO = "/PERFIL PRINCIPAL/i.test(document.body.innerText)";
const BOTOES_DE_AJUSTES = `[...document.querySelectorAll('button')]
  .filter((botao) => botao.title === 'Ajustes' || botao.innerText.trim().toUpperCase() === 'AJUSTES')
  .map((botao) => {
    const caixa = botao.getBoundingClientRect();
    const x = Math.round(caixa.x + caixa.width / 2);
    const y = Math.round(caixa.y + caixa.height / 2);
    const dentroDaPagina = caixa.width > 0 && caixa.height > 0 && x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight;
    const noCentro = dentroDaPagina ? document.elementFromPoint(x, y) : null;
    return { texto: botao.innerText.trim(), titulo: botao.title, x, y, largura: Math.round(caixa.width), altura: Math.round(caixa.height), visivel: Boolean(noCentro && botao.contains(noCentro)) };
  })`;
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

for (const nome of PASTAS_DO_APP) {
  fs.mkdirSync(path.join(DADOS, nome), { recursive: true });
  app.setPath(nome, path.join(DADOS, nome));
}

const diario = { lado: LADO, plataforma: process.platform, eletron: process.versions.electron, erros: [], janelas: [] };

app.on('web-contents-created', (_evento, conteudo) => {
  conteudo.on('console-message', (_mensagem, nivel, texto) => {
    if (nivel >= NIVEL_DE_ERRO) diario.erros.push(texto);
  });
});

require(path.join(RAIZ, 'app', 'electron', 'main.js'));

const executar = (janela, codigo) => janela.webContents.executeJavaScript(codigo);
const paginaPronta = (janela) => executar(janela, PAGINA_PRONTA).catch(() => false);
const janelaDoApp = () => BrowserWindow.getAllWindows().find((aberta) => /^https?:/.test(aberta.webContents.getURL()));

async function acharAJanela() {
  for (let vez = 0; vez < TENTATIVAS_DA_JANELA; vez++) {
    const janela = janelaDoApp();
    if (janela && await paginaPronta(janela)) return janela;
    await esperar(PAUSA_EM_MS);
  }
  throw new Error('a janela principal não abriu');
}

async function recarregar(janela) {
  janela.webContents.reloadIgnoringCache();
  await esperar(PAUSA_EM_MS);
  for (let vez = 0; vez < TENTATIVAS_DA_JANELA; vez++) {
    if (await paginaPronta(janela)) return esperar(ESPERA_DA_TELA_EM_MS);
    await esperar(PAUSA_EM_MS);
  }
  throw new Error('a janela principal não voltou depois de recarregar');
}

async function porNoTamanho(janela, { largura, altura }) {
  await executar(janela, ZOOM_EM_CEM);
  janela.setContentSize(largura, altura);
  janela.webContents.enableDeviceEmulation({ screenPosition: 'desktop', screenSize: { width: largura, height: altura }, viewSize: { width: largura, height: altura }, deviceScaleFactor: 0, scale: 1 });
  return esperar(ESPERA_DO_CLIQUE_EM_MS);
}

function clicarComOMouse(janela, { x, y }) {
  janela.webContents.sendInputEvent({ type: 'mouseMove', x, y });
  janela.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
  janela.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
  return esperar(ESPERA_DO_CLIQUE_EM_MS);
}

async function fotografar(janela, nome) {
  const foto = await janela.webContents.capturePage();
  const arquivo = path.join(SAIDA, `${LADO}-${nome}.png`);
  fs.writeFileSync(arquivo, foto.toPNG());
  return arquivo;
}

async function medirNaJanela(janela, tamanho) {
  await recarregar(janela);
  const zoomDoApp = await executar(janela, ZOOM_DO_APP);
  await porNoTamanho(janela, tamanho);
  const nome = `${tamanho.largura}x${tamanho.altura}`;
  const medida = { ...tamanho, zoomDoApp, zoom: await executar(janela, ZOOM_DO_APP), pagina: await executar(janela, TAMANHO_DA_PAGINA), conteudo: janela.getContentSize(), botoes: await executar(janela, BOTOES_DE_AJUSTES), fotos: [await fotografar(janela, `${nome}-antes`)] };
  const errosAntes = diario.erros.length;
  medida.clicado = medida.botoes.find((botao) => botao.visivel) || null;
  if (medida.clicado) await clicarComOMouse(janela, medida.clicado);
  medida.abriuOsAjustes = await executar(janela, MODAL_DE_AJUSTES_ABERTO);
  medida.fotos.push(await fotografar(janela, `${nome}-depois`));
  medida.erros = diario.erros.slice(errosAntes);
  janela.webContents.disableDeviceEmulation();
  return medida;
}

async function conduzir() {
  const janela = await acharAJanela();
  fs.mkdirSync(SAIDA, { recursive: true });
  await esperar(ESPERA_DA_TELA_EM_MS);
  diario.errosDaAbertura = diario.erros.slice();
  for (const tamanho of JANELAS) diario.janelas.push(await medirNaJanela(janela, tamanho));
  fs.writeFileSync(path.join(SAIDA, 'diario.json'), JSON.stringify(diario, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  app.exit(1);
});
