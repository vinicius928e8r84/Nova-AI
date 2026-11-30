const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, nativeImage, Tray, Menu } = require('electron');
const toolPaths = require('./services/tool-paths');
const WhatsAppManager = require('./services/whatsapp-manager');
const TelegramManager = require('./services/telegram-manager');
const YtDlpManager = require('./services/ytdlp-manager');
const AgentSwarmController = require('./services/agent-swarm-controller');
const NovaHumanController = require('./services/nova-human-controller');
const AntigravityController = require('./services/antigravity-controller');
const GlobalSpoofService = require('./services/global-spoof-service');
const NovaStudioController = require('./services/nova-studio-controller');
const { menuTemplate } = require('./services/nova-desktop-parity');
const { getSecretKeyPath, getWhatsAppSettingsPath, ensureNovaDirectories } = require('./main.caminhos');
const { estado } = require('./main.estado');
const { iniciarServidorDeProducao } = require('./main.servidor');

const novaIconFile = toolPaths.iconFile();

const ENDERECO_DO_VITE = 'http://localhost:5173';
const ESPERA_PARA_DESLIGAR_O_PRIMEIRO_PLANO = 2000;
const ESPERA_PARA_RECARREGAR_A_PAGINA = 2000;
const ESPERA_DA_CONEXAO_DO_WHATSAPP = 5000;
const ESPERA_DA_CONEXAO_DO_TELEGRAM = 6000;
const TAMANHO_DO_ICONE_DA_BANDEJA = { width: 18, height: 18 };

const CONTROLADORES = [
  { chave: 'ytdlp', nomeNoApp: 'ytdlpManager', Classe: YtDlpManager, extras: () => [] },
  { chave: 'cameraVirtual', nomeNoApp: 'globalSpoofService', Classe: GlobalSpoofService, extras: () => [estado.farm] },
  { chave: 'enxame', nomeNoApp: 'agentSwarmController', Classe: AgentSwarmController, extras: () => [] },
  { chave: 'humano', nomeNoApp: 'novaHumanController', Classe: NovaHumanController, extras: () => [] },
  { chave: 'antigravity', nomeNoApp: 'antigravityController', Classe: AntigravityController, extras: () => [] },
  { chave: 'estudio', nomeNoApp: 'novaStudioController', Classe: NovaStudioController, extras: () => [] },
];

const emDesenvolvimento = () => process.env.NODE_ENV === 'development';

const caminhoDoIcone = () => (emDesenvolvimento()
  ? path.join(__dirname, '../public/nova.ico')
  : path.join(process.resourcesPath, 'public', novaIconFile));

function abrirConsoleDoIphone() {
  const janelaDoConsole = new BrowserWindow({
    width: 1080, height: 800,
    title: 'Console do iPhone',
    backgroundColor: '#050a10',
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  janelaDoConsole.loadURL('http://127.0.0.1:' + require('./services/ios-bridge').PORT + '/');
}

function mostrarJanela() {
  if (!estado.janela) return;
  estado.janela.show();
  estado.janela.maximize();
  estado.janela.focus();
}

function ocultarJanela() {
  if (estado.janela) estado.janela.hide();
}

const sairDoNova = () => app.quit();

function consoleDoIphoneNoMenu() {
  if (!require('./services/ios-tools').available()) return [];
  return [{ label: 'Console do iPhone', click: abrirConsoleDoIphone }, { type: 'separator' }];
}

function itensDoMenuDaBandeja() {
  return [
    ...consoleDoIphoneNoMenu(),
    { label: 'Nova AI — Mostrar Janela', click: mostrarJanela },
    { label: 'Ocultar Janela', click: ocultarJanela },
    { type: 'separator' },
    { label: 'Sair do Nova', click: sairDoNova },
  ];
}

function criarBandeja() {
  const arquivoDoIcone = caminhoDoIcone();
  if (!fs.existsSync(arquivoDoIcone)) return;
  try {
    estado.bandeja = new Tray(nativeImage.createFromPath(arquivoDoIcone).resize(TAMANHO_DO_ICONE_DA_BANDEJA));
    estado.bandeja.setContextMenu(Menu.buildFromTemplate(itensDoMenuDaBandeja()));
    estado.bandeja.setToolTip('Nova AI');
    estado.bandeja.on('click', mostrarJanela);
    console.info('[Nova] System tray icon created.');
  } catch (err) {
    console.error('[Nova] Failed to create system tray icon:', err);
  }
}

function opcoesDaJanela() {
  return {
    title: 'Nova AI',
    width: 1400,
    height: 900,
    show: true,
    frame: true,
    skipTaskbar: false,
    alwaysOnTop: true,
    backgroundColor: '#020406',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true,
      webSecurity: false,
      allowRunningInsecureContent: true,
      backgroundThrottling: false,
    },
    autoHideMenuBar: true,
    icon: nativeImage.createFromPath(caminhoDoIcone()),
  };
}

function aoFecharNoMac(evento) {
  if (estado.desligando()) return;
  evento.preventDefault();
  app.quit();
}

function configurarMenus() {
  const modeloDoMenu = menuTemplate(process.platform);
  if (modeloDoMenu) Menu.setApplicationMenu(Menu.buildFromTemplate(modeloDoMenu));
  if (process.platform !== 'win32') estado.janela.setMenu(null);
  app.setAppUserModelId('com.nova.ai');
}

function janelaViva() {
  return Boolean(estado.janela) && !estado.janela.isDestroyed();
}

function sairDoPrimeiroPlano() {
  if (!janelaViva()) return;
  estado.janela.maximize();
  estado.janela.focus();
  estado.janela.setAlwaysOnTop(false);
  console.info('[Nova] Window maximized and focused.');
}

function recarregarAPagina() {
  if (!janelaViva()) return;
  if (emDesenvolvimento()) estado.janela.loadURL(ENDERECO_DO_VITE);
  else estado.janela.loadFile(path.join(__dirname, '../dist/index.html'));
}

function aoPerderORenderizador(evento, detalhes) {
  console.error('[Nova] Renderer process gone:', detalhes.reason, detalhes.exitCode);
  if (detalhes.reason === 'clean-exit') return;
  console.info('[Nova] Attempting recovery...');
  setTimeout(recarregarAPagina, ESPERA_PARA_RECARREGAR_A_PAGINA);
}

function aoTerminarDeCarregar() {
  if (!janelaViva()) return;
  estado.janela.focus();
  estado.janela.moveTop();
  console.info('[Nova] Page loaded — window visible.');
}

function chaveDoAmbiente() {
  return process.env.GEMINI_API_KEY || null;
}

async function buscarTokenDoGemini() {
  try {
    const arquivo = getSecretKeyPath();
    if (!fs.existsSync(arquivo)) return chaveDoAmbiente();
    const dados = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    return dados.apiKey || dados.geminiKey || chaveDoAmbiente();
  } catch (e) {
    console.error('[Brain-Link] Error fetching token:', e);
    return chaveDoAmbiente();
  }
}

function garantirControlador({ chave, nomeNoApp, Classe, extras }) {
  if (estado[chave]) {
    estado[chave].mainWindow = estado.janela;
    return;
  }
  estado[chave] = new Classe(estado.janela, app, ...extras());
  app[nomeNoApp] = estado[chave];
}

function garantirServicoDoApp(nome, criar) {
  if (app[nome]) app[nome].mainWindow = estado.janela;
  else app[nome] = criar();
}

function garantirServicosDoCelular() {
  const PhysicalMobileService = require('./services/physicalMobileService');
  garantirServicoDoApp('physicalMobileService', () => new PhysicalMobileService(estado.janela, app));
  app.physicalMobileService.camLiveIphone = app.camLiveService?.iphone;
  const LiveCamBridgeService = require('./services/live-cam-bridge');
  garantirServicoDoApp('liveCamBridgeService', () => new LiveCamBridgeService(estado.janela, app, app.physicalMobileService));
}

function garantirControladores() {
  CONTROLADORES.forEach(garantirControlador);
  garantirServicosDoCelular();
  estado.farm.mainWindow = estado.janela;
}

function garantirGerente(chave, Classe) {
  if (estado[chave]) estado[chave].updateMainWindow(estado.janela);
  else estado[chave] = new Classe(estado.janela, app);
}

async function conectarOWhatsAppSozinho() {
  if (estado.desligando()) return;
  try {
    const arquivo = getWhatsAppSettingsPath();
    if (!fs.existsSync(arquivo)) return;
    const ajustes = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    if (!ajustes.autoConnect) return;
    console.info('[WhatsApp] Auto-connecting service...');
    garantirGerente('whatsapp', WhatsAppManager);
    await estado.whatsapp.initialize();
  } catch (e) {
    console.error('[WhatsApp] Auto-connect failed:', e);
  }
}

async function conectarOTelegramSozinho() {
  if (estado.desligando()) return;
  try {
    console.info('[Telegram] Auto-connecting service...');
    garantirGerente('telegram', TelegramManager);
    await estado.telegram.autoConnect();
  } catch (e) {
    console.error('[Telegram] Auto-connect failed:', e);
  }
}

function aoFalharOServidorDeProducao(err) {
  console.error('Failed to start production server:', err);
  estado.janela.loadFile(path.join(__dirname, '../dist/index.html'));
}

function abrirAPaginaDoServidor(porta) {
  estado.janela.loadURL(`http://localhost:${porta}/index.html`);
}

function carregarAPagina() {
  if (emDesenvolvimento()) {
    estado.janela.loadURL(ENDERECO_DO_VITE);
    return;
  }
  iniciarServidorDeProducao()
    .then(abrirAPaginaDoServidor)
    .catch(aoFalharOServidorDeProducao);
}

function abrirAJanelaPrincipal() {
  estado.janela = new BrowserWindow(opcoesDaJanela());
  if (process.platform === 'darwin') estado.janela.on('close', aoFecharNoMac);
  configurarMenus();
  estado.janela.show();
  estado.janela.focus();
  setTimeout(sairDoPrimeiroPlano, ESPERA_PARA_DESLIGAR_O_PRIMEIRO_PLANO);
  estado.janela.webContents.on('render-process-gone', aoPerderORenderizador);
}

function criarJanela() {
  ensureNovaDirectories();
  criarBandeja();
  abrirAJanelaPrincipal();
  app.getGeminiToken = buscarTokenDoGemini;
  garantirControladores();
  estado.janela.webContents.once('did-finish-load', aoTerminarDeCarregar);
  setTimeout(conectarOWhatsAppSozinho, ESPERA_DA_CONEXAO_DO_WHATSAPP);
  setTimeout(conectarOTelegramSozinho, ESPERA_DA_CONEXAO_DO_TELEGRAM);
  carregarAPagina();
  return estado.janela;
}

module.exports = { criarJanela };
