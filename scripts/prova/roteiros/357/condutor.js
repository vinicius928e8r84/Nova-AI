'use strict';

const fs = require('fs');
const path = require('path');
const util = require('util');
const childProcess = require('child_process');
const { app, ipcMain, BrowserWindow } = require('electron');

const SAIDA = path.resolve(process.env.NOVA_PROVA_357_SAIDA);
const APARELHO = process.env.NOVA_PROVA_357_APARELHO;
const PARTE = process.env.NOVA_PROVA_357_PARTE;
const SEM_APARELHO = 'nao-existe';
const ARQUIVOS_DO_MODULO = ['module.prop', 'system.prop', 'service.sh'];
const PRAZO_TOTAL_EM_MS = 400000;
const PRAZO_DA_JANELA_EM_MS = 90000;
const PRAZO_DO_REINICIO_AGENDADO_EM_MS = 120000;
const VOLTAS_DO_ZIGOTO = 20;
const FOLGA_DEPOIS_DO_ZIGOTO_EM_MS = 3000;
const INTERVALO_EM_MS = 250;
const CONSULTA_DO_ZIGOTO = 'su -c "getprop init.svc.zygote"';

const PREFIXO_DO_LOG = /^\[Spoofer\]/;

const tratadores = new Map();
const log = [];
const comandos = [];
const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

function anotarOsComandos() {
  const original = childProcess.exec;
  const anotado = function exec(comando, ...resto) {
    if (typeof comando === 'string' && comando.includes(' -s ')) comandos.push(comando);
    return original.call(this, comando, ...resto);
  };
  anotado[util.promisify.custom] = original[util.promisify.custom];
  childProcess.exec = anotado;
}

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

async function responder(canal, evento, pedido) {
  try {
    return { resposta: await tratadores.get(canal)(evento, pedido) };
  } catch (erro) {
    return { rejeitou: `${erro.name}: ${erro.message}` };
  }
}

async function chamar(canal, evento, pedido) {
  comandos.splice(0);
  const feito = await responder(canal, evento, pedido);
  return { ...feito, comandos: comandos.splice(0) };
}

async function conferir(evento, deviceId) {
  const feito = await chamar('spoofer:verify-profile', evento, { deviceId });
  return { ...feito, comandos: [...feito.comandos].sort() };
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

const consultasDoZigoto = () => comandos.filter(comando => comando.includes(CONSULTA_DO_ZIGOTO)).length;

async function esperarOReinicioAgendado() {
  const limite = Date.now() + PRAZO_DO_REINICIO_AGENDADO_EM_MS;
  while (consultasDoZigoto() < VOLTAS_DO_ZIGOTO) {
    if (Date.now() > limite) throw new Error(`o reinício agendado pelo IMEI duplo não consultou o zigoto ${VOLTAS_DO_ZIGOTO} vezes`);
    await esperar(INTERVALO_EM_MS);
  }
  await esperar(FOLGA_DEPOIS_DO_ZIGOTO_EM_MS);
}

async function imeiDuploComOReinicio(evento, pedido) {
  comandos.splice(0);
  const feito = await responder('spoofer:apply-dual-imei', evento, pedido);
  await esperarOReinicioAgendado();
  return { ...feito, comandos: comandos.splice(0) };
}

async function provarOAplicar(evento) {
  const passos = {};
  passos.conferirAntes = await conferir(evento, APARELHO);
  passos.gsfDoAparelho = await chamar('spoofer:get-gsf-id', evento, { deviceId: APARELHO });
  passos.samsung = await aplicarComSemente(357, 'spoofer:apply-profile', evento, { deviceId: SEM_APARELHO, brand: 'samsung', model: 'SM-S928B' });
  passos.conferirDepoisNoAparelho = await conferir(evento, APARELHO);
  passos.conferirDepoisSemAparelho = await conferir(evento, SEM_APARELHO);
  return passos;
}

async function provarOAleatorio(evento) {
  const passos = {};
  passos.xiaomi = await aplicarComSemente(3571, 'spoofer:generate-random', evento, { deviceId: SEM_APARELHO, preferredBrand: 'Xiaomi' });
  passos.conferirDepoisSemAparelho = await conferir(evento, SEM_APARELHO);
  return passos;
}

async function provarAManutencao(evento) {
  const passos = {};
  passos.imeiDuploInvalido = await chamar('spoofer:apply-dual-imei', evento, { deviceId: SEM_APARELHO, imei1: '35693803564380', imei2: '356938035643817' });
  passos.imeiDuplo = await imeiDuploComOReinicio(evento, { deviceId: SEM_APARELHO, imei1: '356938035643809', imei2: '356938035643817' });
  passos.reiniciar = await chamar('spoofer:reboot-device', evento, { deviceId: SEM_APARELHO });
  passos.desfazer = await chamar('spoofer:reset', evento, { deviceId: SEM_APARELHO });
  passos.gsfSemAparelho = await chamar('spoofer:get-gsf-id', evento, { deviceId: SEM_APARELHO });
  passos.conferirSemAparelho = await conferir(evento, SEM_APARELHO);
  return passos;
}

const PARTES = { aplicar: provarOAplicar, aleatorio: provarOAleatorio, manutencao: provarAManutencao };

async function conduzir() {
  const provar = PARTES[PARTE];
  if (!provar) throw new Error(`parte desconhecida: ${PARTE}`);
  const janela = await esperarAJanela();
  const passos = await provar({ sender: janela.webContents });
  return { plataforma: process.platform, parte: PARTE, passos, log: [...log] };
}

function terminar(codigo) {
  conduzindo = false;
  sairDeVerdade(codigo);
}

anotarOsComandos();
anotarOsRegistros();
anotarOLog();
segurarASaidaDoTesteDeFumaca();
setTimeout(() => {
  console.error('[prova-357] passou do prazo');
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
