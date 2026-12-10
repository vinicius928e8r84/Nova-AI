'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const pagina = require('./pagina');

const DADOS = process.env.NOVA_PROVA_DADOS;
const SAIDA = process.env.NOVA_PROVA_SAIDA;
const PASTAS_DO_APP = ['userData', 'appData', 'documents', 'downloads', 'desktop', 'videos', 'music', 'pictures', 'logs'];
const TAMANHOS = [{ largura: 1920, altura: 1080 }, { largura: 1280, altura: 800 }];
const PRAZO_EM_MS = 240000;
const TENTATIVAS = 240;
const PAUSA_EM_MS = 250;
const ESPERA_DO_LEIAUTE_EM_MS = 400;
const NIVEL_DE_ERRO = 3;
const ENDERECO_LOCAL = /^(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/|file:|data:|blob:|devtools:|chrome)/;
const PROTOCOLO_DO_CHROMIUM = 'debugger';
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));
const protocoloDe = (conteudo) => conteudo[PROTOCOLO_DO_CHROMIUM];

for (const nome of PASTAS_DO_APP) {
  fs.mkdirSync(path.join(DADOS, nome), { recursive: true });
  app.setPath(nome, path.join(DADOS, nome));
}
if (process.platform === 'win32') app.disableHardwareAcceleration();

const diario = { plataforma: process.platform, eletron: process.versions.electron, versaoDoApp: null, rodadas: {}, cortados: [], erros: [] };
const redeCaida = { ligada: false };

const pedidoPassa = (endereco) => !redeCaida.ligada || ENDERECO_LOCAL.test(endereco);
const mandar = (depurador, metodo, parametros) => depurador.sendCommand(metodo, parametros).catch(() => {});

function decidirOPedido(depurador, { requestId, request }) {
  if (pedidoPassa(request.url)) {
    mandar(depurador, 'Fetch.continueRequest', { requestId });
    return;
  }
  diario.cortados.push(request.url);
  mandar(depurador, 'Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' });
}

function prepararODepurador(conteudo) {
  const depurador = protocoloDe(conteudo);
  depurador.attach('1.3');
  depurador.on('message', (_evento, metodo, parametros) => {
    if (metodo === 'Fetch.requestPaused') decidirOPedido(depurador, parametros);
  });
  mandar(depurador, 'Page.enable');
  mandar(depurador, 'Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  mandar(depurador, 'Page.addScriptToEvaluateOnNewDocument', { source: pagina.OBSERVADOR });
}

app.on('web-contents-created', (_evento, conteudo) => {
  if (conteudo.getType() !== 'window') return;
  prepararODepurador(conteudo);
  conteudo.on('console-message', (_mensagem, nivel, texto) => {
    if (nivel >= NIVEL_DE_ERRO) diario.erros.push(texto);
  });
});

const executar = (janela, codigo) => janela.webContents.executeJavaScript(codigo);
const comando = (janela, metodo, parametros) => protocoloDe(janela.webContents).sendCommand(metodo, parametros);

async function aguardar(condicao, motivo) {
  for (let vez = 0; vez < TENTATIVAS; vez++) {
    const valor = await condicao().catch(() => null);
    if (valor) return valor;
    await esperar(PAUSA_EM_MS);
  }
  throw new Error(`esperei ${(TENTATIVAS * PAUSA_EM_MS) / 1000} s e ${motivo}`);
}

const acharAJanela = () => aguardar(async () => BrowserWindow.getAllWindows().find((aberta) => /^http:\/\/localhost:\d+\/index\.html/.test(aberta.webContents.getURL())), 'a janela principal não abriu o index.html do servidor local');
const medida = (janela) => executar(janela, pagina.MEDIDA);
const esperarOFim = (janela) => aguardar(async () => { const lida = await medida(janela); return lida && lida.saiu !== null && lida; }, 'a abertura não terminou');
const esperarAAbertura = (janela) => aguardar(async () => { const lida = await medida(janela); return lida && lida.apareceu !== null && lida; }, 'a abertura não apareceu');

async function recarregar(janela) {
  const antes = await executar(janela, 'performance.timeOrigin');
  janela.webContents.reloadIgnoringCache();
  await aguardar(async () => (await executar(janela, 'performance.timeOrigin')) !== antes, 'a página não recarregou');
}

async function medir(janela) {
  const lida = await esperarOFim(janela);
  return { ...lida, duracao: lida.saiu - lida.apareceu };
}

async function fontesDoNo(janela, seletor) {
  const { root } = await comando(janela, 'DOM.getDocument', { depth: 0 });
  const { nodeId } = await comando(janela, 'DOM.querySelector', { nodeId: root.nodeId, selector: seletor });
  if (!nodeId) return [];
  const { fonts } = await comando(janela, 'CSS.getPlatformFontsForNode', { nodeId });
  return fonts.map((fonte) => fonte.familyName);
}

async function capturar(janela, nome, tamanhos) {
  const arquivos = [];
  for (const { largura, altura } of tamanhos) {
    await comando(janela, 'Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: false });
    await esperar(ESPERA_DO_LEIAUTE_EM_MS);
    const { data } = await comando(janela, 'Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: largura, height: altura, scale: 1 } });
    const arquivo = path.join(SAIDA, `abertura-${nome}-${largura}x${altura}.png`);
    fs.writeFileSync(arquivo, Buffer.from(data, 'base64'));
    arquivos.push(arquivo);
  }
  await comando(janela, 'Emulation.clearDeviceMetricsOverride');
  return arquivos;
}

async function verParada(janela, nome, tamanhos) {
  const { identifier } = await comando(janela, 'Page.addScriptToEvaluateOnNewDocument', { source: pagina.PRENDER_O_FIM });
  await recarregar(janela);
  try {
    await esperarAAbertura(janela);
    await aguardar(() => executar(janela, pagina.ANIMACOES_PARADAS), 'as animações da abertura não pararam');
    await comando(janela, 'DOM.enable');
    await comando(janela, 'CSS.enable');
    const leitura = await executar(janela, pagina.LEITURA_DA_ABERTURA);
    leitura.fontesDoNome = await fontesDoNo(janela, '#abertura .ab-nome span');
    leitura.fontesDosLados = await fontesDoNo(janela, '#abertura .lado-video');
    leitura.capturas = await capturar(janela, nome, tamanhos);
    leitura.soltou = await executar(janela, pagina.SOLTAR);
    leitura.terminouDepoisDeSolta = Boolean(await esperarOFim(janela));
    return leitura;
  } finally {
    await comando(janela, 'Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
}

async function conduzir() {
  const janela = await acharAJanela();
  fs.mkdirSync(SAIDA, { recursive: true });
  diario.versaoDoApp = app.getVersion();
  await aguardar(async () => (await executar(janela, 'document.readyState')) === 'complete', 'a página não terminou de carregar');
  await recarregar(janela);
  diario.rodadas.comRede = { medida: await medir(janela), parada: await verParada(janela, 'com-rede', TAMANHOS) };
  redeCaida.ligada = true;
  await recarregar(janela);
  diario.rodadas.semRede = { medida: await medir(janela), parada: await verParada(janela, 'sem-rede', TAMANHOS.slice(1)) };
  fs.writeFileSync(path.join(SAIDA, 'diario.json'), JSON.stringify(diario, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  try {
    fs.mkdirSync(SAIDA, { recursive: true });
    fs.writeFileSync(path.join(SAIDA, 'diario.json'), JSON.stringify({ ...diario, falha: String(erro && erro.message) }, null, 2));
  } finally {
    app.exit(1);
  }
});
