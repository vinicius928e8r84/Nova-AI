'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');
const { execFile } = require('child_process');
const { app, ipcMain, BrowserWindow } = require('electron');

const SAIDA = path.resolve(process.env.NOVA_PROVA_349_SAIDA);
const ADB = process.env.NOVA_PROVA_349_ADB;
const APARELHO = process.env.NOVA_PROVA_349_APARELHO;
const VIDEO = process.env.NOVA_PROVA_349_VIDEO;
const FOTO = process.env.NOVA_PROVA_349_FOTO;
const DESTINOS = process.env.NOVA_PROVA_349_DESTINOS.split(' ');
const PASTA_DO_FRIDA = path.resolve('resources', 'frida');
const PORTA = 8899;
const SEM_APARELHO = 'nao-existe';
const QUADROS = ['quadro-1 da prova 349', 'quadro-2 da prova 349', 'quadro-3 da prova 349', 'quadro-4 da prova 349', 'quadro-5 da prova 349'];
const PRAZO_TOTAL_EM_MS = 180000;
const PRAZO_DA_JANELA_EM_MS = 90000;
const INTERVALO_EM_MS = 250;

const PREFIXOS_DO_LOG = /^\[(CamSpoof|LiveStream|Frida)/;

const tratadores = new Map();
const log = [];
const ouvintes = new Map();
const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

function anotarOsRegistros() {
  const handleOriginal = ipcMain.handle.bind(ipcMain);
  const onOriginal = ipcMain.on.bind(ipcMain);
  ipcMain.handle = (canal, tratador) => {
    tratadores.set(canal, tratador);
    return handleOriginal(canal, tratador);
  };
  ipcMain.on = (canal, ouvinte) => {
    ouvintes.set(canal, ouvinte);
    return onOriginal(canal, ouvinte);
  };
}

function anotarOLog() {
  for (const [nivel, saida] of [['log', 'stdout'], ['info', 'stdout'], ['warn', 'stderr'], ['error', 'stderr']]) {
    const original = console[nivel].bind(console);
    console[nivel] = (...partes) => {
      const linha = partes.map(parte => (parte instanceof Error ? parte.message : String(parte))).join(' ');
      if (PREFIXOS_DO_LOG.test(linha)) log.push(`${saida} ${linha}`);
      original(...partes);
    };
  }
}

function segurarASaidaDoTesteDeFumaca() {
  app.exit = codigo => {
    if (!conduzindo) sairDeVerdade(codigo);
  };
}

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

const janelaPronta = () => {
  const janela = BrowserWindow.getAllWindows()[0];
  if (!janela || !tratadores.has('physical-mobile:frida-inject')) return null;
  return janela.webContents.isLoading() ? null : janela;
};

async function esperarAJanela() {
  const limite = Date.now() + PRAZO_DA_JANELA_EM_MS;
  while (Date.now() < limite) {
    const janela = janelaPronta();
    if (janela) return janela;
    await esperar(INTERVALO_EM_MS);
  }
  throw new Error('a janela do Nova não carregou ou os canais do celular não foram registrados');
}

async function chamar(canal, evento, pedido) {
  try {
    return { resposta: await tratadores.get(canal)(evento, pedido) };
  } catch (erro) {
    return { rejeitou: `${erro.name}: ${erro.message}` };
  }
}

function adb(argumentos, prazo = 30000) {
  return new Promise(resolver => {
    execFile(ADB, ['-s', APARELHO, ...argumentos], { timeout: prazo, encoding: 'utf8', windowsHide: true }, (erro, saida, erroPadrao) => {
      resolver({ codigo: erro ? erro.code ?? 'erro' : 0, saida: String(saida), erroPadrao: String(erroPadrao).trim() });
    });
  });
}

const linhasOrdenadas = texto => texto.split(/\r?\n/).map(linha => linha.trim()).filter(Boolean).sort();

async function arquivosNoAparelho() {
  const conferir = DESTINOS.map(destino => `if [ -e ${destino} ]; then md5sum ${destino}; else echo "ausente ${destino}"; fi`).join('; ');
  const { saida } = await adb(['shell', `${conferir}; if [ -d /sdcard/DCIM/Camera1 ]; then echo "pasta /sdcard/DCIM/Camera1"; fi`]);
  return linhasOrdenadas(saida);
}

const listaDoAdb = async tipo => linhasOrdenadas((await adb([tipo, '--list'])).saida);

function semAData(resposta) {
  return resposta.split('\r\n').filter(linha => !/^Date: /i.test(linha)).join('\r\n');
}

async function pedirPeloAparelho(caminho, segundos) {
  const { saida } = await adb(['exec-out', `(printf 'GET ${caminho} HTTP/1.0\\r\\n\\r\\n'; sleep ${segundos}) | nc 127.0.0.1 ${PORTA}`], (segundos + 20) * 1000);
  return semAData(saida);
}

function assistirAqui() {
  return new Promise(resolver => {
    const pedacos = [];
    const pedido = http.get({ host: '127.0.0.1', port: PORTA, path: '/stream' }, resposta => {
      resposta.on('data', pedaco => pedacos.push(pedaco));
      resposta.on('end', () => resolver({ status: resposta.statusCode, tipo: resposta.headers['content-type'], corpo: Buffer.concat(pedacos).toString('utf8') }));
    });
    pedido.on('error', erro => resolver({ erro: erro.code || erro.message }));
  });
}

function tentarConectar(porta) {
  return new Promise(resolver => {
    const socket = net.connect(porta, '127.0.0.1', () => {
      socket.destroy();
      resolver('aberta');
    });
    socket.on('error', erro => resolver(erro.code));
  });
}

async function provarACamera(evento) {
  const passos = {};
  const id = APARELHO;
  passos.estado = await chamar('physical-mobile:get-cam-spoof-status', evento, { id });
  passos.instalar = await chamar('physical-mobile:install-cam-spoofer', evento, { id });
  passos.semMidia = await chamar('physical-mobile:start-cam-spoof', evento, { id, videoPath: path.join(path.dirname(VIDEO), 'nao-existe.mp4') });
  passos.video = await chamar('physical-mobile:start-cam-spoof', evento, { id, videoPath: VIDEO });
  passos.noAparelhoDepoisDoVideo = await arquivosNoAparelho();
  passos.foto = await chamar('physical-mobile:start-cam-spoof', evento, { id, videoPath: FOTO });
  passos.noAparelhoDepoisDaFoto = await arquivosNoAparelho();
  passos.parar = await chamar('physical-mobile:stop-cam-spoof', evento, { id });
  passos.pararSemAparelho = await chamar('physical-mobile:stop-cam-spoof', evento, { id: SEM_APARELHO });
  return passos;
}

function enviarOsQuadros(evento) {
  const enviar = ouvintes.get('physical-mobile:push-live-frame');
  for (const quadro of QUADROS) enviar(evento, { frame: Buffer.from(quadro).toString('base64') });
  enviar(evento, { frame: 12345 });
}

async function provarATransmissao(evento) {
  const passos = {};
  const id = APARELHO;
  passos.iniciar = await chamar('physical-mobile:start-live-stream', evento, { id });
  passos.reverseAberto = await listaDoAdb('reverse');
  passos.pingAntes = await pedirPeloAparelho('/ping', 1);
  const peloAparelho = pedirPeloAparelho('/stream', 8);
  const aqui = assistirAqui();
  await esperar(3000);
  enviarOsQuadros(evento);
  passos.pingDepois = await pedirPeloAparelho('/ping', 1);
  passos.streamNoAparelho = await peloAparelho;
  passos.parar = await chamar('physical-mobile:stop-live-stream', evento, { id });
  passos.streamAqui = await aqui;
  await esperar(2000);
  passos.reverseDepois = await listaDoAdb('reverse');
  passos.portaDepois = await tentarConectar(PORTA);
  return passos;
}

function criarOsRecursosDoFrida() {
  fs.mkdirSync(PASTA_DO_FRIDA, { recursive: true });
  fs.writeFileSync(path.join(PASTA_DO_FRIDA, 'nova_camera_inject.js'), 'send("prova 349");\n');
}

async function provarOFrida(evento) {
  const passos = {};
  const id = APARELHO;
  passos.semRecursos = await chamar('physical-mobile:frida-inject', evento, { id, app: 'chrome' });
  criarOsRecursosDoFrida();
  passos.semAparelho = await chamar('physical-mobile:frida-inject', evento, { id: SEM_APARELHO, app: 'chrome' });
  passos.injetar = await chamar('physical-mobile:frida-inject', evento, { id, app: 'chrome' });
  passos.forwardDepois = await listaDoAdb('forward');
  return passos;
}

async function conduzir() {
  const janela = await esperarAJanela();
  const evento = { sender: janela.webContents };
  const camera = await provarACamera(evento);
  const transmissao = await provarATransmissao(evento);
  const frida = await provarOFrida(evento);
  return { plataforma: process.platform, camera, transmissao, frida, log: [...log].sort() };
}

function terminar(codigo) {
  conduzindo = false;
  sairDeVerdade(codigo);
}

anotarOsRegistros();
anotarOLog();
segurarASaidaDoTesteDeFumaca();
setTimeout(() => {
  console.error('[prova-349] passou do prazo');
  terminar(4);
}, PRAZO_TOTAL_EM_MS).unref();

app.whenReady()
  .then(conduzir)
  .then(resultado => {
    fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
    terminar(0);
  }, erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    terminar(1);
  });
