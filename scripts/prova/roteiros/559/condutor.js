'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const { JANELAS, DESTINOS, TELAS_QUE_A_576_MUDA, nomeDaJanela } = require('./conferir');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const RAIZ = argumento('raiz');
const DADOS = argumento('dados');
const SAIDA = argumento('saida');
const LADO = argumento('lado');
const PASTAS_DO_APP = ['userData', 'appData', 'documents', 'downloads', 'desktop', 'videos', 'music', 'pictures', 'logs'];
const PRAZO_EM_MS = 600000;
const TENTATIVAS_DA_JANELA = 240;
const PAUSA_EM_MS = 500;
const ESPERA_DA_TELA_EM_MS = 3500;
const ESPERA_DO_CLIQUE_EM_MS = 1800;
const NIVEL_DE_ERRO = 3;
const PAGINA_PRONTA = "typeof window.electronAPI === 'object' && document.querySelectorAll('button').length > 5 && !document.getElementById('abertura') && !document.body.innerText.includes('CARGA.SISTEMA')";
const TAMANHO_DA_PAGINA = '[window.innerWidth, window.innerHeight]';
const ZOOM_EM_CEM = 'window.electronAPI.setZoomFactor(1)';
const GUARDAR_O_QUE_JA_EXISTE = "window.provaJaExistia = new WeakSet(document.querySelectorAll('*')); true";
const botoesComORotulo = (rotulo) => `[...document.querySelectorAll('button')]
  .filter((botao) => botao.innerText.replace(/\\s+/g, ' ').trim().toUpperCase().startsWith(${JSON.stringify(rotulo)}))
  .map((botao) => {
    const caixa = botao.getBoundingClientRect();
    const x = Math.round(caixa.x + caixa.width / 2);
    const y = Math.round(caixa.y + caixa.height / 2);
    const dentroDaPagina = caixa.width > 0 && caixa.height > 0 && x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight;
    const noCentro = dentroDaPagina ? document.elementFromPoint(x, y) : null;
    return { x, y, largura: Math.round(caixa.width), altura: Math.round(caixa.height), visivel: Boolean(noCentro && botao.contains(noCentro)) };
  })`;
const O_QUE_ABRIU = `(() => {
  const novo = (elemento) => Boolean(elemento) && !window.provaJaExistia.has(elemento);
  const pontos = [];
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) pontos.push([(i + 0.5) * window.innerWidth / 16, (j + 0.5) * window.innerHeight / 16]);
  const cobertos = pontos.filter(([x, y]) => novo(document.elementFromPoint(x, y))).length;
  const raizes = [...document.querySelectorAll('*')].filter((elemento) => novo(elemento) && !novo(elemento.parentElement));
  const texto = raizes.map((raiz) => raiz.innerText || '').join(' ').replace(/\\s+/g, ' ').trim();
  return { cobertura: cobertos / pontos.length, destino: texto.slice(0, 60) };
})()`;
const MARCAS_NOVAS = ({ botoes, textos }) => `(() => {
  const novo = (elemento) => Boolean(elemento) && !window.provaJaExistia.has(elemento);
  const normal = (texto) => texto.replace(/\\s+/g, ' ').trim().toUpperCase();
  const rotulos = [...document.querySelectorAll('button')].filter(novo).map((botao) => normal(botao.innerText));
  const raizes = [...document.querySelectorAll('*')].filter((elemento) => novo(elemento) && !novo(elemento.parentElement));
  const pagina = normal(raizes.map((raiz) => raiz.innerText || '').join(' '));
  const achar = (marcas, tem) => Object.fromEntries(marcas.map((marca) => [marca, tem(normal(marca))]));
  return { botoes: achar(${JSON.stringify(botoes)}, (marca) => rotulos.some((rotulo) => rotulo.startsWith(marca))), textos: achar(${JSON.stringify(textos)}, (marca) => pagina.includes(marca)) };
})()`;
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

app.setVersion(JSON.parse(fs.readFileSync(path.join(RAIZ, 'app', 'package.json'), 'utf8')).version);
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

async function marcasDoQueAPrPromete(janela, destino) {
  const tela = LADO === 'head' && TELAS_QUE_A_576_MUDA[destino.id];
  return tela ? { novidades: await executar(janela, MARCAS_NOVAS(tela)) } : {};
}

async function medirODestino(janela, tamanho, destino) {
  await recarregar(janela);
  await porNoTamanho(janela, tamanho);
  const errosAntes = diario.erros.length;
  const botoes = await executar(janela, botoesComORotulo(destino[LADO]));
  const medida = { id: destino.id, botoes, clicado: botoes.find((botao) => botao.visivel) || null, cobertura: 0, destino: '' };
  await executar(janela, GUARDAR_O_QUE_JA_EXISTE);
  if (medida.clicado) await clicarComOMouse(janela, medida.clicado);
  Object.assign(medida, await executar(janela, O_QUE_ABRIU), await marcasDoQueAPrPromete(janela, destino));
  medida.foto = await fotografar(janela, `${nomeDaJanela(tamanho)}-${destino.id}`);
  medida.erros = diario.erros.slice(errosAntes);
  medida.pagina = await executar(janela, TAMANHO_DA_PAGINA);
  janela.webContents.disableDeviceEmulation();
  return medida;
}

async function medirNaJanela(janela, tamanho) {
  await recarregar(janela);
  await porNoTamanho(janela, tamanho);
  janela.webContents.sendInputEvent({ type: 'mouseMove', x: 0, y: 0 });
  await esperar(ESPERA_DO_CLIQUE_EM_MS);
  const medida = { ...tamanho, pagina: await executar(janela, TAMANHO_DA_PAGINA), painel: await fotografar(janela, `${nomeDaJanela(tamanho)}-painel`), destinos: [] };
  for (const destino of DESTINOS) medida.destinos.push(await medirODestino(janela, tamanho, destino));
  return medida;
}

async function conduzir() {
  const janela = await acharAJanela();
  fs.mkdirSync(SAIDA, { recursive: true });
  for (const tamanho of JANELAS) diario.janelas.push(await medirNaJanela(janela, tamanho));
  fs.writeFileSync(path.join(SAIDA, 'diario.json'), JSON.stringify(diario, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  app.exit(1);
});
