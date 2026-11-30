const { app, BrowserWindow, ipcMain, powerSaveBlocker, nativeImage, Tray, Menu } = require('electron');
const toolPaths = require('./services/tool-paths');
const novaIconFile = toolPaths.iconFile();
const pythonRuntime = require('./services/python-runtime');
process.env.PATH = pythonRuntime.pathComBin(process.platform, process.env.PATH || '', process.resourcesPath || __dirname);

const path = require('path');
const fs = require('fs');
const os = require('os');
const screenshot = require('screenshot-desktop');
const {
  getSecretKeyPath,
  getWhatsAppSettingsPath, ensureNovaDirectories,
} = require('./main.caminhos');
const { registrarSistema, iniciarPalavraDeAtivacao, encerrarPalavraDeAtivacao } = require('./main.sistema');
const { registrarTeclado } = require('./main.teclado');

console.log('[SYSTEM-WAKEUP] System Restored: Awaiting Fresh Command');
const http = require('http');
require('dotenv').config();
if (process.env.NOVA_SMOKE_TEST === '1') {
 const scratch=require('path').resolve(process.env.NOVA_SMOKE_DIR || require('path').join(require('os').tmpdir(),'nova-mac-smoke'));
 require('fs').mkdirSync(scratch,{recursive:true});
 app.setPath('userData',scratch);
 app.setPath('documents',scratch);
 app.setPath('downloads',scratch);
 app.on('web-contents-created',(_,contents)=>{
  if (contents.getType()!=='window')return;
  contents.on('did-finish-load',()=>setTimeout(async()=>{
   try {
    const data=await contents.executeJavaScript('JSON.stringify({title:document.title,url:location.href,text:document.body.innerText.slice(0,500),rootChildren:document.getElementById("root")?.children.length,api:typeof window.electronAPI})');
    const image=await contents.capturePage();
    require('fs').writeFileSync(require('path').join(scratch,'screen.png'),image.toPNG());
    require('fs').writeFileSync(require('path').join(scratch,'result.json'),data);
    console.log('[SMOKE-PASS]',data);
    app.exit(0);
   } catch(e) {console.error('[SMOKE-FAIL]',e);app.exit(2);}
  },8000));
 });
 setTimeout(()=>app.exit(3),45000).unref();
}


app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('disable-gpu-sandbox');

app.userAgentFallback = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:115.0) Gecko/20100101 Firefox/115.0';

app.whenReady().then(() => {
  powerSaveBlocker.start('prevent-app-suspension');
});

let remoteAccessService = null;
const WhatsAppManager = require('./services/whatsapp-manager');
let whatsappManager = null;

const TelegramManager = require('./services/telegram-manager');
let telegramManager = null;

const YtDlpManager = require('./services/ytdlp-manager');
let ytdlpManager = null;

const AgentSwarmController = require('./services/agent-swarm-controller');
let agentSwarmController = null;

const NovaHumanController = require('./services/nova-human-controller');
let novaHumanController = null;

const AntigravityController = require('./services/antigravity-controller');
let antigravityController = null;

const VirtualCamInjector = require('./services/virtual-cam-injector');
let virtualCamInjector = null;

const NovaStudioController = require('./services/nova-studio-controller');
let novaStudioController = null;

const BrowserFarmService = require('./services/browserFarmService');
let browserFarmService = new BrowserFarmService(null);
browserFarmService.loadProfiles();

const RtmpServerService = require('./services/rtmp-server');


let productionServer = null;
let productionPort = process.env.NOVA_TEST_PORT || 45678;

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

let mainWindow;
let tray = null;

configurarAtualizador(() => mainWindow);


let powerSaveId = null;



function openIphoneConsole() {
  const consoleWin = new BrowserWindow({
    width: 1080, height: 800,
    title: 'Console do iPhone',
    backgroundColor: '#050a10',
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  consoleWin.loadURL('http://127.0.0.1:' + require('./services/ios-bridge').PORT + '/');
}

function createWindow() {
  ensureNovaDirectories();

  const trayIconPath = process.env.NODE_ENV === 'development'
    ? path.join(__dirname, '../public/nova.ico')
    : path.join(process.resourcesPath, 'public', novaIconFile);

  if (fs.existsSync(trayIconPath)) {
    try {
      tray = new Tray(nativeImage.createFromPath(trayIconPath).resize({width:18,height:18}));
      const contextMenu = Menu.buildFromTemplate([
        ...(require('./services/ios-tools').available() ? [{ label: 'Console do iPhone', click: openIphoneConsole }, { type: 'separator' }] : []),
        { label: 'Nova AI — Mostrar Janela', click: () => {
            if (mainWindow) {
              mainWindow.show();
              mainWindow.maximize();
              mainWindow.focus();
            }
        }},
        { label: 'Ocultar Janela', click: () => { if (mainWindow) mainWindow.hide(); }},
        { type: 'separator' },
        { label: 'Sair do Nova', click: () => { app.quit(); }}
      ]);
      tray.setContextMenu(contextMenu);
      tray.setToolTip('Nova AI');
      tray.on('click', () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.maximize();
          mainWindow.focus();
        }
      });
      console.log('[Nova] System tray icon created.');
    } catch (err) {
      console.error('[Nova] Failed to create system tray icon:', err);
    }
  }

  mainWindow = new BrowserWindow({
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
    icon: nativeImage.createFromPath(
      process.env.NODE_ENV === 'development'
        ? path.join(__dirname, '../public/nova.ico')
        : path.join(process.resourcesPath, 'public', novaIconFile)
    )
  });

  if (process.platform === 'darwin') {
    mainWindow.on('close', event => {
      if (isShuttingDown()) return;
      event.preventDefault();
      app.quit();
    });
  }

  const appMenuTemplate = menuTemplate(process.platform);
  if (appMenuTemplate) Menu.setApplicationMenu(Menu.buildFromTemplate(appMenuTemplate));
  if (process.platform !== 'win32') mainWindow.setMenu(null);

  app.setAppUserModelId('com.nova.ai');


  mainWindow.show();
  mainWindow.focus();

  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.maximize();
      mainWindow.focus();
      mainWindow.setAlwaysOnTop(false);
      console.log('[Nova] Window maximized and focused.');
    }
  }, 2000);



  mainWindow.webContents.on('render-process-gone', (event, details) => {
    console.error('[Nova] Renderer process gone:', details.reason, details.exitCode);
    if (details.reason !== 'clean-exit') {
      console.log('[Nova] Attempting recovery...');
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (process.env.NODE_ENV === 'development') {
            mainWindow.loadURL('http://localhost:5173');
          } else {
            mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
          }
        }
      }, 2000);
    }
  });

  app.getGeminiToken = async () => {
    try {
      const p = getSecretKeyPath();
      if (fs.existsSync(p)) {
        const data = JSON.parse(fs.readFileSync(p, 'utf8'));
        return data.apiKey || data.geminiKey || process.env.GEMINI_API_KEY || null;
      }
      return process.env.GEMINI_API_KEY || null;
    } catch (e) {
      console.error('[Brain-Link] Error fetching token:', e);
      return process.env.GEMINI_API_KEY || null;
    }
  };

  if (!ytdlpManager) {
    ytdlpManager = new YtDlpManager(mainWindow, app);
    app.ytdlpManager = ytdlpManager; 
  } else {
    ytdlpManager.mainWindow = mainWindow;
  }

  if (!virtualCamInjector) {
    virtualCamInjector = new VirtualCamInjector(mainWindow, app, browserFarmService);
    app.virtualCamInjector = virtualCamInjector;
  } else {
    virtualCamInjector.mainWindow = mainWindow;
  }
  if (!agentSwarmController) {
    agentSwarmController = new AgentSwarmController(mainWindow, app);
    app.agentSwarmController = agentSwarmController;
  } else {
    agentSwarmController.mainWindow = mainWindow;
  }

  if (!novaHumanController) {
    novaHumanController = new NovaHumanController(mainWindow, app);
    app.novaHumanController = novaHumanController;
  } else {
    novaHumanController.mainWindow = mainWindow;
  }

  if (!antigravityController) {
    antigravityController = new AntigravityController(mainWindow, app);
    app.antigravityController = antigravityController;
  } else {
    antigravityController.mainWindow = mainWindow;
  }

  if (!novaStudioController) {
    novaStudioController = new NovaStudioController(mainWindow, app);
    app.novaStudioController = novaStudioController;
  } else {
    novaStudioController.mainWindow = mainWindow;
  }
  const PhysicalMobileService = require('./services/physicalMobileService');
  if (!app.physicalMobileService) {
    app.physicalMobileService = new PhysicalMobileService(mainWindow, app);
  } else {
    app.physicalMobileService.mainWindow = mainWindow;
  }

  app.physicalMobileService.camLiveIphone = app.camLiveService?.iphone;

  const LiveCamBridgeService = require('./services/live-cam-bridge');
  if (!app.liveCamBridgeService) {
    app.liveCamBridgeService = new LiveCamBridgeService(mainWindow, app, app.physicalMobileService);
  } else {
    app.liveCamBridgeService.mainWindow = mainWindow;
  }

  browserFarmService.mainWindow = mainWindow;

  mainWindow.webContents.once('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.focus();
      mainWindow.moveTop();
      console.log('[Nova] Page loaded — window visible.');
    }
  });

  setTimeout(async () => {
    if (isShuttingDown()) return;
    try {
      const p = getWhatsAppSettingsPath();
      if (fs.existsSync(p)) {
        const settings = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (settings.autoConnect) {
          console.log('[WhatsApp] Auto-connecting service...');
          if (!whatsappManager) {
            whatsappManager = new WhatsAppManager(mainWindow, app);
          } else {
            whatsappManager.updateMainWindow(mainWindow);
          }
          await whatsappManager.initialize();
        }
      }
    } catch (e) {
      console.error('[WhatsApp] Auto-connect failed:', e);
    }
  }, 5000);

  setTimeout(async () => {
    if (isShuttingDown()) return;
    try {
      console.log('[Telegram] Auto-connecting service...');
      if (!telegramManager) {
        telegramManager = new TelegramManager(mainWindow, app);
      } else {
        telegramManager.updateMainWindow(mainWindow);
      }
      await telegramManager.autoConnect();
    } catch (e) {
      console.error('[Telegram] Auto-connect failed:', e);
    }
  }, 6000);





  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    startProductionServer().then(port => {
      mainWindow.loadURL(`http://localhost:${port}/index.html`);
    }).catch(err => {
      console.error('Failed to start production server:', err);
      mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    });
  }

  return mainWindow;
}

function startProductionServer() {
  return new Promise((resolve, reject) => {
    const distPath = path.join(__dirname, '../dist');

    productionServer = http.createServer((req, res) => {
      let filePath = path.join(distPath, req.url === '/' ? 'index.html' : req.url);

      if (!filePath.startsWith(distPath)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      const extname = path.extname(filePath).toLowerCase();
      const mimeTypes = {
        '.html': 'text/html',
        '.js': 'application/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.wav': 'audio/wav',
        '.mp3': 'audio/mpeg',
        '.mp4': 'video/mp4',
        '.woff': 'font/woff',
        '.woff2': 'font/woff2',
        '.ttf': 'font/ttf',
        '.ico': 'image/x-icon'
      };

      const contentType = mimeTypes[extname] || 'application/octet-stream';

      fs.readFile(filePath, (error, content) => {
        if (error) {
          if (error.code === 'ENOENT') {
            fs.readFile(path.join(distPath, 'index.html'), (err, indexContent) => {
              if (err) {
                res.writeHead(500);
                res.end('Server Error');
              } else {
                res.writeHead(200, { 'Content-Type': 'text/html' });
                res.end(indexContent, 'utf-8');
              }
            });
          } else {
            res.writeHead(500);
            res.end(`Server Error: ${error.code}`);
          }
        } else {
          res.writeHead(200, { 'Content-Type': contentType });
          res.end(content, 'utf-8');
        }
      });
    });

    productionServer.listen(productionPort, '127.0.0.1', () => {
      console.log(`Production server running at http://localhost:${productionPort}`);
      resolve(productionPort);
    });

    productionServer.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        productionPort++;
        productionServer.listen(productionPort, '127.0.0.1');
      } else {
        reject(err);
      }
    });
  });
}


function setupPermissions(session) {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    if (process.env.NOVA_SMOKE_TEST === '1') return callback(false);
    const allowedPermissions = ['media', 'camera', 'microphone', 'videoCapture', 'audioCapture', 'desktopCapture'];
    if (allowedPermissions.includes(permission)) {
      callback(true);
    } else {
      callback(false);
    }
  });

  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    if (process.env.NOVA_SMOKE_TEST === '1') return false;
    const allowedPermissions = ['media', 'camera', 'microphone', 'videoCapture', 'audioCapture', 'desktopCapture'];
    if (allowedPermissions.includes(permission)) {
      return true;
    }
    return false;
  });

  const stealthSessions = [
    session.defaultSession,
    session.fromPartition('persist:gemini_session'),
    session.fromPartition('persist:nova_global_brain')
  ];

  const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:115.0) Gecko/20100101 Firefox/115.0';

  stealthSessions.forEach(ses => {
    ses.webRequest.onBeforeSendHeaders(
      { urls: ['*://*.google.com/*', '*://*.youtube.com/*'] },
      (details, callback) => {
        details.requestHeaders['User-Agent'] = USER_AGENT;
        delete details.requestHeaders['sec-ch-ua'];
        delete details.requestHeaders['sec-ch-ua-mobile'];
        delete details.requestHeaders['sec-ch-ua-platform'];
        callback({ cancel: false, requestHeaders: details.requestHeaders });
      }
    );
  });
}

function registerHandlers() {
  registrarCelular({ janela: () => mainWindow });
  registrarCofre();
  registrarGrafoDoCofre();

  registrarYoutube();

  registrarSistema({ janela: () => mainWindow, desligando: () => isShuttingDown() });
  registrarTeclado();
  registrarConfiguracao();
  registrarAtualizador();
  registrarDados();
  registrarArquivos({ janela: () => mainWindow });

  registrarMensageria({
    get janela() { return mainWindow; },
    get whatsapp() { return whatsappManager; },
    set whatsapp(gerente) { whatsappManager = gerente; },
    get telegram() { return telegramManager; },
    set telegram(gerente) { telegramManager = gerente; },
    get acessoRemoto() { return remoteAccessService; },
  });

  registrarMidia({ janela: () => mainWindow, cameraVirtual: () => virtualCamInjector });
  registrarVoz();

  try {
    const { registerBrowserHandlers, browserService } = require('./services/browser-manager');
    registerBrowserHandlers();

    const { startCdpShim } = require('./services/cdp-shim');
    startCdpShim().catch(err => {
      console.error('[Main] Failed to start CDP shim:', err.message);
    });
  } catch (e) {
    console.error('Failed to register browser handlers:', e);
  }

  registrarAgentes({ janela: () => mainWindow, enxame: () => agentSwarmController });

  browserFarmService.registerIPC();

}



function stopWindowServices() {
  const pending = [];
  if (productionServer) {
    productionServer.close();
    productionServer = null;
  }

  if (remoteAccessService) {
    pending.push(remoteAccessService.stop());
    remoteAccessService = null;
  }

  encerrarPalavraDeAtivacao();

  if (whatsappManager) {
    pending.push(whatsappManager.shutdown());
    whatsappManager = null;
  }

  return Promise.allSettled(pending).then(results => {
    for (const result of results) {
      if (result.status === 'rejected') console.error('[Shutdown]', result.reason);
    }
  });
}

const { menuTemplate, extraShutdownTasks, runShutdownTasks, guardBeforeQuit } = require('./services/nova-desktop-parity');
const shutdownExtras = () => extraShutdownTasks({
  app,
  getIosBridge: () => require('./services/ios-bridge'),
  rtmp: RtmpServerService,
  getTelegram: () => telegramManager,
});

let isShuttingDown = () => false;
if (process.platform === 'darwin' || process.platform === 'win32') {
  const { createProcessCleanup, createWindowsProcessCleanup, registerShutdown } = require('./services/nova-shutdown');
  const processCleanup = process.platform === 'win32' ? createWindowsProcessCleanup()
    : createProcessCleanup(path.join(process.resourcesPath, '..', 'Frameworks') + path.sep);
  isShuttingDown = registerShutdown(app, async () => {
    await runShutdownTasks([stopWindowServices, ...shutdownExtras()]);
  }, processCleanup);
  if (process.platform === 'darwin') {
    process.on('SIGTERM', () => app.quit());
    process.on('SIGINT', () => app.quit());
  }
} else {
  guardBeforeQuit(app, () => runShutdownTasks([stopWindowServices, ...shutdownExtras()]));
}

app.on('window-all-closed', () => {
  if (!isShuttingDown()) app.quit();
});

if (process.env.NOVA_TEST_INSTANCE === '1') {
  try {
    app.setPath('userData', path.join(require('os').tmpdir(), 'nova-test-instance'));
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
  } catch (err) { console.error('[TestInstance]', err.message); }
}

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    const { session } = require('electron');
    setupPermissions(session);

    try {
      if (process.env.NOVA_SMOKE_TEST !== '1') RtmpServerService.startRtmpServer();
    } catch (err) {
      console.error('[RTMP] Failed to start node-media-server:', err);
    }

    try {
      require('./services/ios-bridge').start();
    } catch (err) {
      console.error('[iOSBridge] Failed to start:', err.message);
    }

    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src * 'unsafe-inline' 'unsafe-eval' data: blob:; " +
            "connect-src * ws: wss: data: blob:; " +
            "media-src * data: blob:; " +
            "frame-src *; " +
            "img-src * data: blob:; " +
            "script-src * 'unsafe-inline' 'unsafe-eval'; " +
            "style-src * 'unsafe-inline'; " +
            "font-src * data:;"
          ]
        }
      });
    });

    session.defaultSession.webRequest.onHeadersReceived({ urls: ['file://*'] }, (details, callback) => {
      const responseHeaders = { ...details.responseHeaders };
      delete responseHeaders['Content-Security-Policy'];
      delete responseHeaders['content-security-policy'];
      callback({ responseHeaders });
    });

    try {
      const { inventoryManager } = require('./services/inventory-manager');
      inventoryManager.init(() => whatsappManager);
    } catch (err) {
      console.error('[Inventory] Failed to initialize inventoryManager:', err);
    }

    try {
      const RemoteAccessService = require('./services/remote-access');
      remoteAccessService = new RemoteAccessService(app);
      remoteAccessService.setDesktopCallback((event, data) => {
        if (mainWindow) {
          mainWindow.webContents.send('remote-mobile-event', { event, data });
        }
      });
      remoteAccessService.start().then(() => {
        console.log('[RemoteAccess] Remote Access Service started successfully.');
      }).catch(err => {
        console.error('[RemoteAccess] Failed to start Remote Access Service:', err);
      });
    } catch (err) {
      console.error('[RemoteAccess] Failed to load Remote Access Service:', err);
    }

    registerHandlers();

    const createdWindow = createWindow();

    try { require('./services/idioma-ipc').register(app, ipcMain); } catch (e) { console.error('[idioma] IPC nao registrado:', e && e.message); }

    ligarAtualizador(createdWindow);

    if (createdWindow) iniciarPalavraDeAtivacao(createdWindow, isShuttingDown);

    app.on('activate', () => {
      if (isShuttingDown()) return;
      if (BrowserWindow.getAllWindows().length === 0) {
        const win = createWindow();
        if (whatsappManager) {
          whatsappManager.updateMainWindow(win);
        }
        if (telegramManager) {
          telegramManager.updateMainWindow(win);
        }
        iniciarPalavraDeAtivacao(win, isShuttingDown);
      }
    });
  });
}
