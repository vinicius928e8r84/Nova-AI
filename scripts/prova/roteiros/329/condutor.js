'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, nativeImage, session } = require('electron');

const RAIZ = process.env.NOVA_PROVA_RAIZ;
const DADOS = process.env.NOVA_PROVA_DADOS;
const SAIDA = process.env.NOVA_PROVA_SAIDA;
const FASE = process.env.NOVA_PROVA_FASE;
const FIXTURES = process.env.NOVA_PROVA_FIXTURES;
const { AUXILIARES_DA_PAGINA } = require(process.env.NOVA_PROVA_PAGINA);

const PASTAS_DO_APP = ['userData', 'appData', 'documents', 'downloads', 'desktop', 'videos', 'music', 'pictures', 'logs'];
const PRAZO_GERAL = 300000;
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

for (const nome of PASTAS_DO_APP) {
  fs.mkdirSync(path.join(DADOS, nome), { recursive: true });
  app.setPath(nome, path.join(DADOS, nome));
}
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
if (process.platform === 'win32') app.disableHardwareAcceleration();
require(path.join(RAIZ, 'app', 'electron', 'main.js'));

const prints = path.join(SAIDA, `prints-${FASE}`);
fs.mkdirSync(prints, { recursive: true });
const diario = { fase: FASE, passos: [], console: [] };
let janela = null;

const js = (codigo) => janela.webContents.executeJavaScript(codigo);
const naPagina = (expressao) => js(`window.__prova.${expressao}`);
const argumentos = (...valores) => valores.map((valor) => JSON.stringify(valor)).join(', ');

async function aguardar(condicao, motivo, tentativas = 60) {
  for (let vez = 0; vez < tentativas; vez++) {
    if (await condicao().catch(() => false)) return;
    await esperar(500);
  }
  throw new Error(motivo);
}

async function estadoEstavel() {
  let anterior = JSON.stringify(await naPagina('estado()'));
  for (let vez = 0; vez < 20; vez++) {
    await esperar(700);
    const atual = JSON.stringify(await naPagina('estado()'));
    if (atual === anterior) return JSON.parse(atual);
    anterior = atual;
  }
  throw new Error('o estado da janela não parou de mudar');
}

function zerarRegiao(bitmap, largura, regiao) {
  const [x0, y0] = [Math.max(0, regiao.x), Math.max(0, regiao.y)];
  const [x1, y1] = [Math.min(largura, regiao.x + regiao.w), Math.min(bitmap.length / 4 / largura, regiao.y + regiao.h)];
  for (let y = y0; y < y1; y++) bitmap.fill(0, (y * largura + x0) * 4, (y * largura + x1) * 4);
}

const BORDA_DA_MASCARA = 4;
const emPixels = (regiao, escala) => ({ x: Math.floor(regiao.x * escala), y: Math.floor(regiao.y * escala), w: Math.ceil(regiao.w * escala) + 1, h: Math.ceil(regiao.h * escala) + 1 });
const comBorda = (regiao, escala) => { const borda = Math.ceil(BORDA_DA_MASCARA * escala); return { x: regiao.x - borda, y: regiao.y - borda, w: regiao.w + 2 * borda, h: regiao.h + 2 * borda }; };

function recortar(bitmap, largura, regiao) {
  const recorte = Buffer.alloc(regiao.w * regiao.h * 4);
  for (let y = 0; y < regiao.h; y++) bitmap.copy(recorte, y * regiao.w * 4, ((regiao.y + y) * largura + regiao.x) * 4, ((regiao.y + y) * largura + regiao.x + regiao.w) * 4);
  return recorte;
}

function pixelsDaJanela(imagem) {
  const fator = Math.max(...imagem.getScaleFactors());
  const { width, height } = imagem.getSize(fator);
  return { bitmap: Buffer.from(imagem.toBitmap({ scaleFactor: fator })), largura: width, altura: height };
}

const emPng = (bitmap, regiao) => nativeImage.createFromBitmap(bitmap, { width: regiao.w, height: regiao.h }).toPNG();

async function fotografarOPainel() {
  const regioes = await naPagina('regioes()');
  const { bitmap, largura, altura } = pixelsDaJanela(await janela.webContents.capturePage());
  const escala = largura / regioes.larguraDaPagina;
  const painel = emPixels(regioes.painel, escala);
  painel.x = Math.max(0, painel.x);
  painel.y = Math.max(0, painel.y);
  painel.w = Math.min(painel.w - 1, largura - painel.x);
  painel.h = Math.min(painel.h - 1, altura - painel.y);
  const original = recortar(bitmap, largura, painel);
  const comparada = Buffer.from(original);
  for (const mascara of regioes.mascaras) zerarRegiao(comparada, painel.w, comBorda(emPixels(mascara, escala), escala));
  return { original, comparada, painel, regioes, sha256: crypto.createHash('sha256').update(comparada).digest('hex') };
}

const pintada = (bitmap) => bitmap.some((byte, indice) => indice % 4 !== 3 && byte !== bitmap[indice % 4]);

async function fotografarJaPintado() {
  for (let vez = 0; vez < 20; vez++) {
    janela.webContents.invalidate();
    await esperar(300);
    const foto = await fotografarOPainel();
    if (pintada(foto.original)) return foto;
  }
  throw new Error('a janela não foi pintada (a captura veio de uma cor só)');
}

async function imagemDoPainel(nome) {
  let foto = await fotografarJaPintado();
  for (let vez = 0; vez < 10; vez++) {
    const outra = await fotografarJaPintado();
    if (outra.sha256 === foto.sha256) break;
    foto = outra;
  }
  const { original, comparada, painel, regioes, sha256 } = foto;
  fs.writeFileSync(path.join(prints, `${nome}.png`), emPng(original, painel));
  fs.writeFileSync(path.join(prints, `${nome}.comparada.png`), emPng(comparada, painel));
  return { sha256, largura: painel.w, altura: painel.h, previaMascarada: regioes.previaMascarada, mascaras: regioes.mascaras.length };
}

async function passo(nome, acao) {
  await acao();
  const estado = await estadoEstavel();
  diario.passos.push({ passo: nome, estado, imagem: await imagemDoPainel(nome) });
  fs.writeFileSync(path.join(SAIDA, `diario-${FASE}.json`), JSON.stringify(diario, null, 2));
}

const clicar = (seletor, texto) => naPagina(`clicar(${argumentos(seletor, texto)})`);
const doMenu = async (rotulo) => { await clicar('[data-m="add"]'); await esperar(300); await clicar('.ctxm div', rotulo); };
const noItem = async (acao, nome) => clicar(`[data-m="${acao}"][data-id="${await naPagina(`idDoNome(${argumentos(nome)})`)}"]`);
const selecionarEClicar = async (nome, acao) => { await noItem('item', nome); await esperar(300); await clicar(`[data-m="${acao}"]`); };
const quantasCapturas = () => naPagina('capturas.length');

async function escolherPeloMenu(rotulo, arquivo, tipo) {
  const base64 = fs.readFileSync(path.join(FIXTURES, arquivo)).toString('base64');
  await naPagina(`prepararArquivo(${argumentos(arquivo, tipo, base64)})`);
  await doMenu(rotulo);
}

const quantosErros = async () => Object.keys((await naPagina('estado()')).erros).length;

async function capturaNova(acao) {
  const antes = { capturas: await quantasCapturas(), tocadas: await naPagina('reproducoes'), erros: await quantosErros() };
  await acao();
  const tocou = async () => (await quantasCapturas()) > antes.capturas && (await naPagina('reproducoes')) > antes.tocadas;
  const falhou = async () => (await quantosErros()) > antes.erros;
  await aguardar(async () => (await tocou()) || falhou(), 'a captura não começou a tocar nem deu erro');
}

async function abrirOCamLive() {
  for (const auxiliar of AUXILIARES_DA_PAGINA) await js(`(${auxiliar.toString()})()`);
  if (await js('!!document.getElementById("nova-cam-live-btn")')) await js('document.getElementById("nova-cam-live-btn").click()');
  else await js('window.camLive.open()');
  await aguardar(() => js('window.camLive.state().R.open && window.camLive.state().R.loaded'), 'o CAM LIVE não abriu');
  await naPagina('isolarAJanela()');
}

async function faseDasFontes() {
  await passo('01-abriu', abrirOCamLive);
  await passo('01b-ocultou-o-padrao-de-teste', () => noItem('eye', 'Padrão de teste'));
  await passo('02-camera-pelo-menu', () => capturaNova(() => doMenu('Câmera (só vídeo)')));
  await passo('03-ocultou-a-camera', () => noItem('eye', 'Câmera'));
  await passo('04-mostrou-a-camera', () => capturaNova(() => noItem('eye', 'Câmera')));
  await passo('05-removeu-a-camera', () => selecionarEClicar('Câmera', 'src-del'));
  await passo('06-tela-pelo-menu', () => capturaNova(() => doMenu('Captura de Tela')));
  await passo('07-ocultou-a-tela', () => noItem('eye', 'Captura de Tela'));
  await passo('08-foto-pelo-menu', () => escolherPeloMenu('Foto…', 'photo.png', 'image/png'));
  await passo('09-audio-pelo-menu', () => escolherPeloMenu('Áudio…', 'tone.wav', 'audio/wav'));
  await passo('10-video-pelo-menu', () => escolherPeloMenu('Vídeo…', 'clip.mp4', 'video/mp4'));
  await passo('11-ocultou-o-video', () => noItem('eye', 'clip'));
  await passo('12-subiu-a-foto', () => selecionarEClicar('photo', 'src-up'));
  await passo('13-desceu-a-foto', () => selecionarEClicar('photo', 'src-down'));
  await passo('14-desceu-a-foto-de-novo', () => selecionarEClicar('photo', 'src-down'));
  await passo('15-travou-a-foto', () => noItem('lock', 'photo'));
  await passo('16-ocultou-a-foto', () => noItem('eye', 'photo'));
  await passo('17-mostrou-a-foto', () => noItem('eye', 'photo'));
  await passo('18-removeu-o-audio', () => selecionarEClicar('tone', 'src-del'));
}

async function faseDaVolta() {
  await passo('19-reabriu-o-app', abrirOCamLive);
  await aguardar(async () => Object.keys((await naPagina('estado()')).ausentes).length === 0 && (await naPagina('estado()')).itens.length > 0, 'os arquivos não voltaram');
  await passo('20-arquivos-restaurados', () => esperar(1000));
}

const temOCamLive = (candidata) => candidata.webContents.executeJavaScript('typeof window.camLive === "object"').catch(() => false);

async function janelaComOCamLive() {
  const abertas = BrowserWindow.getAllWindows().filter((candidata) => !candidata.isDestroyed());
  for (const candidata of abertas) {
    if (await temOCamLive(candidata)) return candidata;
  }
  return null;
}

async function acharAJanela() {
  for (let vez = 0; vez < 120 && !janela; vez++) {
    await esperar(1000);
    janela = await janelaComOCamLive();
  }
  if (!janela) throw new Error('nenhuma janela com o CAM LIVE');
}

async function terminar(codigo) {
  try { session.defaultSession.flushStorageData(); } catch (_) {}
  await esperar(1500);
  app.exit(codigo);
}

async function conduzir() {
  await acharAJanela();
  janela.webContents.on('console-message', (_evento, nivel, mensagem) => { if (nivel >= 3) diario.console.push(mensagem); });
  await esperar(3000);
  if (FASE === 'fontes') await faseDasFontes(); else await faseDaVolta();
  await js('window.camLive.close()');
  await esperar(1500);
  fs.writeFileSync(path.join(SAIDA, `diario-${FASE}.json`), JSON.stringify(diario, null, 2));
}

app.whenReady().then(async () => {
  setTimeout(() => { fs.writeFileSync(path.join(SAIDA, `erro-${FASE}.txt`), 'prazo geral'); app.exit(5); }, PRAZO_GERAL).unref();
  try {
    await conduzir();
    await terminar(0);
  } catch (erro) {
    fs.writeFileSync(path.join(SAIDA, `erro-${FASE}.txt`), String(erro && erro.stack));
    fs.writeFileSync(path.join(SAIDA, `diario-${FASE}.json`), JSON.stringify(diario, null, 2));
    await terminar(3);
  }
});
