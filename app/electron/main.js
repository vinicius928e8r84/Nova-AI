const { app, BrowserWindow, ipcMain, powerSaveBlocker } = require('electron');
const pythonRuntime = require('./services/python-runtime');
process.env.PATH = pythonRuntime.pathComBin(process.platform, process.env.PATH || '', process.resourcesPath || __dirname);

const path = require('path');
const fs = require('fs');
const os = require('os');
const screenshot = require('screenshot-desktop');
const { registrarSistema, iniciarPalavraDeAtivacao } = require('./main.sistema');
const { registrarTeclado } = require('./main.teclado');
const { estado } = require('./main.estado');
const { prepararTesteDeFumaca } = require('./main.fumaca');

console.log('[SYSTEM-WAKEUP] System Restored: Awaiting Fresh Command');
require('dotenv').config();
prepararTesteDeFumaca();

app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('disable-gpu-sandbox');

app.userAgentFallback = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:115.0) Gecko/20100101 Firefox/115.0';

app.whenReady().then(() => {
  powerSaveBlocker.start('prevent-app-suspension');
});

const BrowserFarmService = require('./services/browserFarmService');
estado.farm = new BrowserFarmService(null);
estado.farm.loadProfiles();

const RtmpServerService = require('./services/rtmp-server');

const { configurarAtualizador, registrarAtualizador, ligarAtualizador } = require('./main.atualizador');
const { registrarConfiguracao } = require('./main.config');
const { registrarDados } = require('./main.dados');
const { registrarArquivos } = require('./main.arquivos');
const { registrarMensageria } = require('./main.mensageria');
const { registrarMidia } = require('./main.midia');
const { registrarVoz } = require('./main.voz');
const { registrarYoutube } = require('./main.youtube');
const { registrarAgentes } = require('./main.agentes');
const { registrarCelular } = require('./main.celular');
const { registrarCofre } = require('./main.cofre');
const { registrarGrafoDoCofre } = require('./main.cofre-grafo');
const { configurarPermissoes, configurarCabecalhosDeResposta } = require('./main.servidor');
const { criarJanela } = require('./main.janela');
const { ligarEncerramento } = require('./main.encerramento');

configurarAtualizador(() => estado.janela);

const janelaAtual = () => estado.janela;

function registrarNavegador() {
  try {
    const { registerBrowserHandlers } = require('./services/browser-manager');
    registerBrowserHandlers();

    const { startCdpShim } = require('./services/cdp-shim');
    startCdpShim().catch(err => {
      console.error('[Main] Failed to start CDP shim:', err.message);
    });
  } catch (e) {
    console.error('Failed to register browser handlers:', e);
  }
}

function contextoDaMensageria() {
  return {
    get janela() { return estado.janela; },
    get whatsapp() { return estado.whatsapp; },
    set whatsapp(gerente) { estado.whatsapp = gerente; },
    get telegram() { return estado.telegram; },
    set telegram(gerente) { estado.telegram = gerente; },
    get acessoRemoto() { return estado.acessoRemoto; },
  };
}

function registrarCanais() {
  registrarCelular({ janela: janelaAtual });
  registrarCofre();
  registrarGrafoDoCofre();

  registrarYoutube();

  registrarSistema({ janela: janelaAtual, desligando: () => estado.desligando() });
  registrarTeclado();
  registrarConfiguracao();
  registrarAtualizador();
  registrarDados();
  registrarArquivos({ janela: janelaAtual });

  registrarMensageria(contextoDaMensageria());

  registrarMidia({ janela: janelaAtual, cameraVirtual: () => estado.cameraVirtual });
  registrarVoz();

  registrarNavegador();

  registrarAgentes({ janela: janelaAtual, enxame: () => estado.enxame });

  estado.farm.registerIPC();
}

ligarEncerramento();

app.on('window-all-closed', () => {
  if (!estado.desligando()) app.quit();
});

function usarPastaDeDadosDeTeste() {
  try {
    app.setPath('userData', path.join(os.tmpdir(), 'nova-test-instance'));
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
  } catch (err) { console.error('[TestInstance]', err.message); }
}

if (process.env.NOVA_TEST_INSTANCE === '1') usarPastaDeDadosDeTeste();

function trazerAPrimeiraInstanciaParaAFrente() {
  if (!estado.janela) return;
  if (estado.janela.isMinimized()) estado.janela.restore();
  estado.janela.focus();
}

function subirOServidorRtmp() {
  try {
    if (process.env.NOVA_SMOKE_TEST !== '1') RtmpServerService.startRtmpServer();
  } catch (err) {
    console.error('[RTMP] Failed to start node-media-server:', err);
  }
}

function subirAPonteDoIos() {
  try {
    require('./services/ios-bridge').start();
  } catch (err) {
    console.error('[iOSBridge] Failed to start:', err.message);
  }
}

function iniciarOInventario() {
  try {
    const { inventoryManager } = require('./services/inventory-manager');
    inventoryManager.init(() => estado.whatsapp);
  } catch (err) {
    console.error('[Inventory] Failed to initialize inventoryManager:', err);
  }
}

function repassarEventoDoCelular(event, data) {
  if (estado.janela) estado.janela.webContents.send('remote-mobile-event', { event, data });
}

function aoSubirOAcessoRemoto() {
  console.info('[RemoteAccess] Remote Access Service started successfully.');
}

function aoFalharOAcessoRemoto(err) {
  console.error('[RemoteAccess] Failed to start Remote Access Service:', err);
}

function iniciarOAcessoRemoto() {
  try {
    const RemoteAccessService = require('./services/remote-access');
    estado.acessoRemoto = new RemoteAccessService(app);
    estado.acessoRemoto.setDesktopCallback(repassarEventoDoCelular);
    estado.acessoRemoto.start().then(aoSubirOAcessoRemoto).catch(aoFalharOAcessoRemoto);
  } catch (err) {
    console.error('[RemoteAccess] Failed to load Remote Access Service:', err);
  }
}

function registrarCanalDeIdioma() {
  try { require('./services/idioma-ipc').register(app, ipcMain); } catch (e) { console.error('[idioma] IPC nao registrado:', e && e.message); }
}

function atualizarGerentesDaJanela(janela) {
  if (estado.whatsapp) estado.whatsapp.updateMainWindow(janela);
  if (estado.telegram) estado.telegram.updateMainWindow(janela);
}

function aoAtivar() {
  if (estado.desligando()) return;
  if (BrowserWindow.getAllWindows().length !== 0) return;
  const janela = criarJanela();
  atualizarGerentesDaJanela(janela);
  iniciarPalavraDeAtivacao(janela, estado.desligando);
}

function aoFicarPronto() {
  const { session } = require('electron');
  configurarPermissoes(session);
  subirOServidorRtmp();
  subirAPonteDoIos();
  configurarCabecalhosDeResposta(session);
  iniciarOInventario();
  iniciarOAcessoRemoto();
  registrarCanais();

  const janelaCriada = criarJanela();

  registrarCanalDeIdioma();
  ligarAtualizador(janelaCriada);
  if (janelaCriada) iniciarPalavraDeAtivacao(janelaCriada, estado.desligando);
  app.on('activate', aoAtivar);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', trazerAPrimeiraInstanciaParaAFrente);
  app.whenReady().then(aoFicarPronto);
}
