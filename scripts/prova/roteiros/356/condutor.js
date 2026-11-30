'use strict';

const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { app, BrowserWindow, ipcMain, nativeImage, session } = require('electron');

const RAIZ = process.env.NOVA_PROVA_RAIZ;
const DADOS = process.env.NOVA_PROVA_DADOS;
const SAIDA = process.env.NOVA_PROVA_SAIDA;
const FIXTURES = process.env.NOVA_PROVA_FIXTURES;
const { AUXILIARES_DA_PAGINA } = require(process.env.NOVA_PROVA_PAGINA);
const { desviarOsCanais, iphoneDeProva } = require(process.env.NOVA_PROVA_USB);

const PASTAS_DO_APP = ['userData', 'appData', 'documents', 'downloads', 'desktop', 'videos', 'music', 'pictures', 'logs'];
const PRAZO_GERAL = 420000;
const INTERVALO_DO_RELOGIO_MS = 1000000;
const ESPERA_DO_QUADRO_PARADO_MS = 1500;
const ROT_OFF = 30;
const PORTA_DO_RTMP = 19351;
const BYTES_DA_IMAGEM_QUEBRADA = Buffer.from('isto não é uma imagem').toString('base64');
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

for (const nome of PASTAS_DO_APP) {
  fs.mkdirSync(path.join(DADOS, nome), { recursive: true });
  app.setPath(nome, path.join(DADOS, nome));
}
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
if (process.platform === 'win32') app.disableHardwareAcceleration();
const canais = desviarOsCanais(ipcMain);
require(path.join(RAIZ, 'app', 'electron', 'main.js'));

const prints = path.join(SAIDA, 'prints');
fs.mkdirSync(prints, { recursive: true });
const diario = { passos: [], console: [], rtmp: null, semIphone: null, usb: null, codificadores: null, canais: null };
let janela = null;

const js = (codigo) => janela.webContents.executeJavaScript(codigo);
const naPagina = (expressao) => js(`window.__prova.${expressao}`);
const argumentos = (...valores) => valores.map((valor) => JSON.stringify(valor)).join(', ');
const gravarODiario = () => fs.writeFileSync(path.join(SAIDA, 'diario.json'), JSON.stringify(diario, null, 2));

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

function regiaoDoPainel(regioes, largura, altura) {
  const painel = emPixels(regioes.painel, largura / regioes.larguraDaPagina);
  painel.x = Math.max(0, painel.x);
  painel.y = Math.max(0, painel.y);
  painel.w = Math.min(painel.w - 1, largura - painel.x);
  painel.h = Math.min(painel.h - 1, altura - painel.y);
  return painel;
}

async function fotografarOPainel() {
  const regioes = await naPagina('regioes()');
  const { bitmap, largura, altura } = pixelsDaJanela(await janela.webContents.capturePage());
  const escala = largura / regioes.larguraDaPagina;
  const painel = regiaoDoPainel(regioes, largura, altura);
  const original = recortar(bitmap, largura, painel);
  const comparada = Buffer.from(original);
  for (const mascara of regioes.mascaras) zerarRegiao(comparada, painel.w, comBorda(emPixels(mascara, escala), escala));
  return { original, comparada, painel, sha256: crypto.createHash('sha256').update(comparada).digest('hex') };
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
  const { original, comparada, painel, sha256 } = foto;
  fs.writeFileSync(path.join(prints, `${nome}.png`), emPng(original, painel));
  fs.writeFileSync(path.join(prints, `${nome}.comparada.png`), emPng(comparada, painel));
  return { sha256, largura: painel.w, altura: painel.h };
}

const deDataUrl = (texto) => Buffer.from(texto.slice(texto.indexOf(',') + 1), 'base64');

async function quadroDaPrevia(nome) {
  const png = deDataUrl(await naPagina('quadroDaPrevia()'));
  fs.writeFileSync(path.join(prints, `${nome}.quadro.png`), png);
  return crypto.createHash('sha256').update(png).digest('hex');
}

async function passo(nome, acao) {
  await js('window.__prova && window.__prova.soltarORelogio()');
  await acao();
  const estado = await estadoEstavel();
  await naPagina('pararOsVideos()');
  await naPagina(`pararORelogio(${(diario.passos.length + 1) * INTERVALO_DO_RELOGIO_MS})`);
  await esperar(ESPERA_DO_QUADRO_PARADO_MS);
  diario.passos.push({ passo: nome, estado, imagem: await imagemDoPainel(nome), quadro: await quadroDaPrevia(nome) });
  gravarODiario();
}

const clicar = (seletor, texto) => naPagina(`clicar(${argumentos(seletor, texto)})`);
const doMenu = async (rotulo) => { await clicar('[data-m="add"]'); await esperar(300); await clicar('.ctxm div', rotulo); };
const noItem = async (acao, nome) => clicar(`[data-m="${acao}"][data-id="${await naPagina(`idDoNome(${argumentos(nome)})`)}"]`);
const selecionarEClicar = async (nome, acao) => { await noItem('item', nome); await esperar(300); await clicar(`[data-m="${acao}"]`); };

async function selecionar(nome) {
  if ((await naPagina('estado()')).selecionado !== nome) await noItem('item', nome);
  await esperar(500);
}

async function escolherPeloMenu(rotulo, nome, tipo, base64) {
  await naPagina(`prepararArquivo(${argumentos(nome, tipo, base64)})`);
  await doMenu(rotulo);
}

const daFixture = (arquivo) => fs.readFileSync(path.join(FIXTURES, arquivo)).toString('base64');

function mouse(tipo, ponto, extra = {}) {
  const zoom = janela.webContents.getZoomFactor();
  janela.webContents.sendInputEvent({ type: tipo, x: Math.round(ponto.x * zoom), y: Math.round(ponto.y * zoom), button: 'left', clickCount: 1, ...extra });
}

async function arrastar(de, ate) {
  mouse('mouseMove', de);
  await esperar(100);
  mouse('mouseDown', de, { modifiers: ['leftButtonDown'] });
  await esperar(100);
  for (let parte = 1; parte <= 5; parte++) {
    mouse('mouseMove', { x: de.x + ((ate.x - de.x) * parte) / 5, y: de.y + ((ate.y - de.y) * parte) / 5 }, { modifiers: ['leftButtonDown'] });
    await esperar(60);
  }
  mouse('mouseUp', ate);
  await esperar(300);
}

async function encolherPeloCanto(nome) {
  await selecionar(nome);
  const canto = await naPagina(`cantoDe(${argumentos(nome)})`);
  const de = { x: canto.x + 1, y: canto.y + 1 };
  await arrastar(de, { x: de.x + 60, y: de.y + 50 });
}

async function arrastarOItem(nome, dx, dy) {
  await selecionar(nome);
  const centro = await naPagina(`centroDe(${argumentos(nome)})`);
  await arrastar(centro, { x: centro.x + dx, y: centro.y + dy });
}

async function girarPelaAlca(nome) {
  await selecionar(nome);
  const topo = await naPagina(`topoDe(${argumentos(nome)})`);
  const alca = { x: topo.x, y: topo.y - ROT_OFF };
  await arrastar(alca, { x: alca.x - 60, y: alca.y + 10 });
}

const quantosErros = async () => Object.keys((await naPagina('estado()')).erros).length;

async function cameraRecusada() {
  const antes = await quantosErros();
  await js('window.__prova.negarACamera = true');
  await doMenu('Câmera (só vídeo)');
  await aguardar(async () => (await quantosErros()) > antes, 'a câmera recusada não deu erro');
}

async function abrirOCamLive() {
  for (const auxiliar of AUXILIARES_DA_PAGINA) await js(`(${auxiliar.toString()})()`);
  if (await js('!!document.getElementById("nova-cam-live-btn")')) await js('document.getElementById("nova-cam-live-btn").click()');
  else await js('window.camLive.open()');
  await aguardar(() => js('window.camLive.state().R.open && window.camLive.state().R.loaded'), 'o CAM LIVE não abriu');
  await naPagina('isolarAJanela()');
}

function conferirAPortaLivre(porta) {
  return new Promise((resolver, rejeitar) => {
    const servidor = net.createServer();
    servidor.once('error', () => rejeitar(new Error(`a porta ${porta} do RTMP local está ocupada`)));
    servidor.listen(porta, '127.0.0.1', () => servidor.close(() => resolver(porta)));
  });
}

function ouvirORtmp(porta, arquivo) {
  const ffmpeg = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-listen', '1', '-i', `rtmp://127.0.0.1:${porta}/live/prova`, '-c', 'copy', '-f', 'flv', arquivo], { stdio: ['ignore', 'ignore', 'pipe'] });
  const fim = new Promise((resolver) => {
    let erro = '';
    ffmpeg.stderr.on('data', (pedaco) => { erro += pedaco; });
    ffmpeg.on('error', (falha) => resolver({ codigo: -1, erro: String(falha) }));
    ffmpeg.on('close', (codigo) => resolver({ codigo, erro }));
  });
  return { ffmpeg, fim };
}

function lerORecebido(arquivo) {
  const leitura = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,nb_read_frames', '-of', 'json', arquivo], { encoding: 'utf8' });
  if (leitura.status !== 0) return { erro: `${leitura.stderr || leitura.error}`.trim() };
  const [video] = JSON.parse(leitura.stdout).streams;
  return { codec: video.codec_name, largura: video.width, altura: video.height, quadros: Number(video.nb_read_frames) };
}

function lerOAudio(arquivo) {
  const leitura = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,channels,sample_rate', '-of', 'json', arquivo], { encoding: 'utf8' });
  if (leitura.status !== 0) return { erro: `${leitura.stderr || leitura.error}`.trim() };
  const [faixa] = JSON.parse(leitura.stdout).streams;
  return faixa ? { codec: faixa.codec_name, canais: faixa.channels, taxa: Number(faixa.sample_rate) } : null;
}

function extrairUmQuadro(arquivo, png) {
  spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', arquivo, '-vf', 'select=eq(n\\,10)', '-frames:v', '1', png]);
  return fs.existsSync(png);
}

async function esperarOFfmpeg(ouvinte) {
  const prazo = esperar(20000).then(() => null);
  const saiu = await Promise.race([ouvinte.fim, prazo]);
  if (saiu) return saiu;
  ouvinte.ffmpeg.kill();
  return ouvinte.fim;
}

async function transmitirPeloRtmp() {
  const porta = await conferirAPortaLivre(PORTA_DO_RTMP);
  const arquivo = path.join(SAIDA, 'recebido.flv');
  const ouvinte = ouvirORtmp(porta, arquivo);
  await esperar(1500);
  await naPagina(`ligarORtmp(${argumentos(`rtmp://127.0.0.1:${porta}/live`, 'prova')})`);
  await js('window.camLive.startStreaming()');
  await aguardar(() => js('window.camLive.state().R.status === "AO VIVO" && !!window.__prova.quadroEnviado'), 'a transmissão não ficou AO VIVO com quadros');
  await esperar(3000);
  await js('window.camLive.stopStreaming()');
  const ffmpeg = await esperarOFfmpeg(ouvinte);
  fs.writeFileSync(path.join(prints, 'rtmp-enviado.png'), deDataUrl(await naPagina('quadroEnviado')));
  diario.rtmp = { ffmpeg: ffmpeg.codigo, recebido: lerORecebido(arquivo), audio: lerOAudio(arquivo), quadroExtraido: extrairUmQuadro(arquivo, path.join(prints, 'rtmp-recebido.png')) };
}

async function prepararATransmissao() {
  await noItem('eye', 'Padrão de teste');
  await selecionarEClicar('clip', 'src-del');
  await transmitirPeloRtmp();
}

const doEstado = (expressao) => js(`(() => { const { R } = window.camLive.state(); return ${expressao}; })()`);

async function recusadoSemIphone() {
  await naPagina('ligarOUsb()');
  await clicar('[data-m="stream"]');
  await aguardar(() => doEstado('!R.starting && !R.streaming && !!R.error'), 'o USB sem iPhone não foi recusado', 120);
  diario.semIphone = await naPagina('painelDaTransmissao()');
}

async function transmitirPeloUsb() {
  const iphone = iphoneDeProva();
  canais.desvios = iphone.desvios;
  try {
    await clicar('[data-m="stream"]');
    await aguardar(async () => (await doEstado('R.status === "AO VIVO" && !!R.liveSince')) && iphone.recebido.quadros >= iphone.QUADRO_GUARDADO, 'o USB não ficou AO VIVO com quadros');
    const noAr = await naPagina('painelDaTransmissao()');
    await esperar(2000);
    await clicar('[data-m="stream"]');
    await aguardar(() => doEstado('!R.streaming && !R.stopping'), 'o USB não parou');
    const { quadro, ...recebido } = iphone.recebido;
    fs.writeFileSync(path.join(prints, 'usb-recebido.png'), nativeImage.createFromBuffer(quadro).toPNG());
    diario.usb = { recebido, noAr, parado: await naPagina('painelDaTransmissao()') };
  } finally {
    canais.desvios = {};
  }
}

const digitar = (seletor, valor) => naPagina(`digitar(${argumentos(seletor, valor)})`);
const mudar = (seletor, valor) => naPagina(`mudar(${argumentos(seletor, valor)})`);
const aplicarOModal = () => clicar('[data-m="modal-ok"]');

async function configurarODestino() {
  await mudar('#f-target', 'rtmp');
  await mudar('#f-preset', 'nova');
  await digitar('#f-br', '1800');
}

async function girarPelasPropriedades() {
  await digitar('#f-rot', '15');
  await aplicarOModal();
}

async function renomearAFoto() {
  await naPagina(`duploClique(${argumentos(`[data-m="item"][data-id="${await naPagina('idDoNome("photo")')}"] .nm`)})`);
  await digitar('[data-edit]', 'Foto da cena');
  await naPagina(`teclar(${argumentos('[data-edit]', 'Enter')})`);
}

async function faseDosPaineis() {
  await passo('17-abriu-as-configuracoes', () => clicar('[data-m="settings"]'));
  await passo('18-escolheu-o-rtmp-e-o-servidor-do-nova', configurarODestino);
  await passo('19-aplicou-as-configuracoes', aplicarOModal);
  await passo('20-abriu-as-propriedades-da-foto', () => selecionarEClicar('photo', 'src-props'));
  await passo('21-girou-a-foto-pelas-propriedades', girarPelasPropriedades);
  await passo('22-renomeou-a-foto', renomearAFoto);
  await passo('23-abriu-as-propriedades-do-video', () => selecionarEClicar('clip', 'src-props'));
  await passo('24-fechou-as-propriedades', () => clicar('[data-m="modal-close"]'));
}

async function faseDoDesenho() {
  await passo('01-abriu', abrirOCamLive);
  await passo('02-selecionou-o-padrao', () => noItem('item', 'Padrão de teste'));
  await passo('03-travou-o-padrao', () => noItem('lock', 'Padrão de teste'));
  await passo('04-destravou-o-padrao', () => noItem('lock', 'Padrão de teste'));
  await passo('05-ocultou-o-padrao', () => noItem('eye', 'Padrão de teste'));
  await passo('06-cor-pelo-menu', () => doMenu('Cor'));
  await passo('07-encolheu-a-cor-pelo-canto', () => encolherPeloCanto('Cor'));
  await passo('08-arrastou-a-cor', () => arrastarOItem('Cor', 50, 40));
  await passo('09-girou-a-cor-pela-alca', () => girarPelaAlca('Cor'));
  await passo('10-travou-a-cor', () => noItem('lock', 'Cor'));
  await passo('11-foto-pelo-menu', () => escolherPeloMenu('Foto…', 'photo.png', 'image/png', daFixture('photo.png')));
  await passo('12-imagem-quebrada-pelo-menu', () => escolherPeloMenu('Foto…', 'quebrada.png', 'image/png', BYTES_DA_IMAGEM_QUEBRADA));
  await passo('13-camera-recusada', cameraRecusada);
  await passo('14-video-pelo-menu', () => escolherPeloMenu('Vídeo…', 'clip.mp4', 'video/mp4', daFixture('clip.mp4')));
  await passo('15-ocultou-a-imagem-quebrada', () => noItem('eye', 'quebrada'));
  await passo('16-mostrou-o-padrao-e-selecionou-a-foto', async () => { await noItem('eye', 'Padrão de teste'); await noItem('item', 'photo'); });
  await faseDosPaineis();
  await passo('25-transmitiu-pelo-rtmp', prepararATransmissao);
  await passo('26-usb-sem-iphone-recusado', recusadoSemIphone);
  await passo('27-transmitiu-pelo-usb', transmitirPeloUsb);
  diario.codificadores = await naPagina('codificadores');
  diario.canais = { pedidos: canais.pedidos, envios: canais.envios };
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
  await faseDoDesenho();
  await js('window.camLive.close()');
  await esperar(1500);
  gravarODiario();
}

app.whenReady().then(async () => {
  setTimeout(() => { fs.writeFileSync(path.join(SAIDA, 'erro.txt'), 'prazo geral'); app.exit(5); }, PRAZO_GERAL).unref();
  try {
    await conduzir();
    await terminar(0);
  } catch (erro) {
    fs.writeFileSync(path.join(SAIDA, 'erro.txt'), String(erro && erro.stack));
    gravarODiario();
    await terminar(3);
  }
});
