'use strict';

const fs = require('fs');
const path = require('path');
const { app, ipcMain, BrowserWindow } = require('electron');

const SAIDA = path.resolve(process.env.NOVA_PROVA_354_SAIDA);
const APARELHO = process.env.NOVA_PROVA_354_APARELHO;
const SEM_APARELHO = 'nao-existe';
const IMEI_ESCOLHIDO = '356938035643809';
const ARQUIVOS_DO_MODULO = ['module.prop', 'system.prop', 'service.sh'];
const PRAZO_TOTAL_EM_MS = 780000;
const PRAZO_DA_JANELA_EM_MS = 90000;
const INTERVALO_EM_MS = 250;

const PREFIXO_DO_LOG = /^\[Spoofer\]/;

const tratadores = new Map();
const log = [];
const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

function anotarOsRegistros() {
  const handleOriginal = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (canal, tratador) => {
    tratadores.set(canal, tratador);
    return handleOriginal(canal, tratador);
  };
}

function anotarOLog() {
  for (const [nivel, saida] of [['log', 'stdout'], ['info', 'stdout'], ['warn', 'stderr'], ['error', 'stderr']]) {
    const original = console[nivel].bind(console);
    console[nivel] = (...partes) => {
      const linha = partes.map(parte => (parte instanceof Error ? parte.message : String(parte))).join(' ');
      if (PREFIXO_DO_LOG.test(linha)) log.push(`${saida} ${linha}`);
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
  if (!janela || !tratadores.has('spoofer:verify-profile')) return null;
  return janela.webContents.isLoading() ? null : janela;
};

async function esperarAJanela() {
  const limite = Date.now() + PRAZO_DA_JANELA_EM_MS;
  while (Date.now() < limite) {
    const janela = janelaPronta();
    if (janela) return janela;
    await esperar(INTERVALO_EM_MS);
  }
  throw new Error('a janela do Nova não carregou ou os canais do spoofer não foram registrados');
}

async function chamar(canal, evento, pedido) {
  try {
    return { resposta: await tratadores.get(canal)(evento, pedido) };
  } catch (erro) {
    return { rejeitou: `${erro.name}: ${erro.message}` };
  }
}

function sorteioComSemente(semente) {
  let estado = semente >>> 0;
  return () => {
    estado = (estado + 0x6D2B79F5) >>> 0;
    let mistura = Math.imul(estado ^ (estado >>> 15), estado | 1);
    mistura ^= mistura + Math.imul(mistura ^ (mistura >>> 7), mistura | 61);
    return ((mistura ^ (mistura >>> 14)) >>> 0) / 4294967296;
  };
}

async function comSemente(semente, fazer) {
  const original = Math.random;
  Math.random = sorteioComSemente(semente);
  try {
    return await fazer();
  } finally {
    Math.random = original;
  }
}

const pastaDoServico = () => path.join(app.getPath('userData'), 'physical_mobile');

function lerSeExiste(caminho) {
  return fs.existsSync(caminho) ? fs.readFileSync(caminho, 'utf8') : null;
}

function arquivosGravados() {
  const pasta = pastaDoServico();
  const modulo = Object.fromEntries(ARQUIVOS_DO_MODULO.map(nome => [nome, lerSeExiste(path.join(pasta, 'nova_magisk_module', nome))]));
  return { modulo, novaSpoofJson: lerSeExiste(path.join(pasta, 'nova_spoof.json')) };
}

function apagarArquivosGravados() {
  const pasta = pastaDoServico();
  fs.rmSync(path.join(pasta, 'nova_magisk_module'), { recursive: true, force: true });
  fs.rmSync(path.join(pasta, 'nova_spoof.json'), { force: true });
}

async function aplicarComSemente(semente, canal, evento, pedido) {
  apagarArquivosGravados();
  const feito = await comSemente(semente, () => chamar(canal, evento, pedido));
  return { ...feito, arquivos: arquivosGravados() };
}

async function provarOsErros(evento) {
  return {
    modelos: await chamar('spoofer:get-models', evento),
    marcaInexistente: await chamar('spoofer:apply-profile', evento, { deviceId: SEM_APARELHO, brand: 'Nokia', model: 'qualquer' }),
    modeloInexistente: await chamar('spoofer:apply-profile', evento, { deviceId: SEM_APARELHO, brand: 'samsung', model: 'nao-existe' }),
    semArquivosDepoisDosErros: arquivosGravados(),
  };
}

async function provarOsPerfis(evento) {
  const passos = {};
  passos.conferirAntes = await chamar('spoofer:verify-profile', evento, { deviceId: APARELHO });
  passos.samsung = await aplicarComSemente(354, 'spoofer:apply-profile', evento, { deviceId: SEM_APARELHO, brand: 'samsung', model: 'SM-S928B' });
  passos.conferirDepoisDaSamsung = await chamar('spoofer:verify-profile', evento, { deviceId: APARELHO });
  passos.googleComImei = await aplicarComSemente(355, 'spoofer:apply-profile', evento, { deviceId: SEM_APARELHO, brand: 'Google', model: 'Pixel 9 Pro', customImei: IMEI_ESCOLHIDO });
  passos.aleatorioXiaomi = await aplicarComSemente(356, 'spoofer:generate-random', evento, { deviceId: SEM_APARELHO, preferredBrand: 'Xiaomi' });
  passos.conferirDepoisDoAleatorio = await chamar('spoofer:verify-profile', evento, { deviceId: APARELHO });
  return passos;
}

async function conduzir() {
  const janela = await esperarAJanela();
  const evento = { sender: janela.webContents };
  const erros = await provarOsErros(evento);
  const perfis = await provarOsPerfis(evento);
  return { plataforma: process.platform, erros, perfis, log: [...log] };
}

function terminar(codigo) {
  conduzindo = false;
  sairDeVerdade(codigo);
}

anotarOsRegistros();
anotarOLog();
segurarASaidaDoTesteDeFumaca();
setTimeout(() => {
  console.error('[prova-354] passou do prazo');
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
