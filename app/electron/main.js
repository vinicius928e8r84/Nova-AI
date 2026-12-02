const { app, BrowserWindow, ipcMain, powerSaveBlocker } = require('electron');
const pythonRuntime = require('./services/python-runtime');
process.env.PATH = pythonRuntime.pathComBin(process.platform, process.env.PATH || '', process.resourcesPath || __dirname);

const path = require('path');
const fs = require('fs');
const os = require('os');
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

const { configurarPermissoes, configurarCabecalhosDeResposta } = require('./main.servidor');
const { abrirAJanela, carregarAJanela, criarJanela } = require('./main.janela');
const { ligarEncerramento } = require('./main.encerramento');

const janelaAtual = () => estado.janela;

function prepararAFazenda() {
  const BrowserFarmService = require('./services/browserFarmService');
  estado.farm = new BrowserFarmService(null);
  estado.farm.loadProfiles();
}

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

function registrarCanais() {
  require('./main.celular').registrarCelular({ janela: janelaAtual });
  require('./main.cofre').registrarCofre();
  require('./main.cofre-grafo').registrarGrafoDoCofre();

  require('./main.youtube').registrarYoutube();

  require('./main.sistema').registrarSistema({ janela: janelaAtual, desligando: () => estado.desligando() });
  require('./main.config').registrarConfiguracao();
  const atualizador = require('./main.atualizador');
  atualizador.configurarAtualizador(janelaAtual);
  atualizador.registrarAtualizador();
  require('./main.dados').registrarDados();
  require('./main.arquivos').registrarArquivos({ janela: janelaAtual });

  require('./main.midia').registrarMidia({ janela: janelaAtual, cameraVirtual: () => estado.cameraVirtual });
  require('./main.voz').registrarVoz();

  registrarNavegador();

  require('./main.agentes').registrarAgentes({ janela: janelaAtual });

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
    if (process.env.NOVA_SMOKE_TEST !== '1') require('./services/rtmp-server').startRtmpServer();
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
    inventoryManager.init();
  } catch (err) {
    console.error('[Inventory] Failed to initialize inventoryManager:', err);
  }
}

function registrarCanalDeIdioma() {
  try { require('./services/idioma-ipc').register(app, ipcMain); } catch (e) { console.error('[idioma] IPC nao registrado:', e && e.message); }
}

function aoAtivar() {
  if (estado.desligando()) return;
  if (BrowserWindow.getAllWindows().length !== 0) return;
  criarJanela();
}

function aoFicarPronto() {
  const { session } = require('electron');
  configurarPermissoes(session);
  configurarCabecalhosDeResposta(session);
  abrirAJanela();
  prepararAFazenda();
  registrarCanais();

  const janelaCriada = carregarAJanela();

  subirOServidorRtmp();
  subirAPonteDoIos();
  iniciarOInventario();

  registrarCanalDeIdioma();
  require('./main.atualizador').ligarAtualizador(janelaCriada);
  app.on('activate', aoAtivar);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', trazerAPrimeiraInstanciaParaAFrente);
  app.whenReady().then(aoFicarPronto);
}
