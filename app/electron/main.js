const { app, BrowserWindow, ipcMain, powerSaveBlocker, nativeImage, Tray, Menu } = require('electron');
const toolPaths = require('./services/tool-paths');
const novaIconFile = toolPaths.iconFile();
const pythonRuntime = require('./services/python-runtime');
process.env.PATH = pythonRuntime.pathComBin(process.platform, process.env.PATH || '', process.resourcesPath || __dirname);

const path = require('path');
const fs = require('fs');
const os = require('os');
const { dialog } = require('electron');
const screenshot = require('screenshot-desktop');
const {
  getFolderConfigPath, getVaultPath,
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

  const getMarkdownNotesPath = () => path.join(app.getPath('documents'), 'Nova Data');

  ipcMain.handle('get-documents-path', async () => {
    return app.getPath('documents');
  });

  ipcMain.handle('get-notes-path', async () => {
    const notesPath = path.join(app.getPath('documents'), 'Nova Data');
    if (!fs.existsSync(notesPath)) {
      fs.mkdirSync(notesPath, { recursive: true });
    }
    return notesPath;
  });

  ipcMain.handle('get-nova-data-path', async () => {
    const novaDataPath = path.join(app.getPath('documents'), 'Nova Data');
    if (!fs.existsSync(novaDataPath)) {
      fs.mkdirSync(novaDataPath, { recursive: true });
    }
    return novaDataPath;
  });


  ipcMain.handle('initialize-vault', async () => {
    console.log('IPC: Initializing Vault...');
    try {
      const notesDir = getMarkdownNotesPath();
      if (!fs.existsSync(notesDir)) {
        fs.mkdirSync(notesDir, { recursive: true });
        console.log('IPC: Re-created Nova Data:', notesDir);
      }

      return { notesDir };
    } catch (e) {
      console.error('IPC: Vault Initialization Failed:', e);
      try { return { notesDir: getMarkdownNotesPath() }; } catch (err) { return null; }
    }
  });

  ipcMain.handle('open-vault-folder', async (event, folderName) => {
    try {
      const folderPath = path.join(getVaultPath(), folderName);
      const open = (await import('open')).default;
      await open(folderPath);
      return true;
    } catch (e) { return false; }
  });

  ipcMain.handle('load-imported-folders', async () => {
    try {
      const p = getFolderConfigPath();
      if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
      return [];
    } catch (e) { return []; }
  });

  ipcMain.handle('save-imported-folders', async (event, folders) => {
    try {
      fs.writeFileSync(getFolderConfigPath(), JSON.stringify(folders, null, 2));
      return true;
    } catch (e) { return false; }
  });

  ipcMain.handle('pick-folder', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: 'Selecionar Pasta para Importar'
    });
    if (canceled || filePaths.length === 0) return null;
    return {
      name: path.basename(filePaths[0]),
      path: filePaths[0]
    };
  });

  ipcMain.handle('save-vault-md', async (event, { filename, content }) => {
    try {
      const dir = path.join(getVaultPath(), 'Chats');
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, filename), content);
      return true;
    } catch (e) {
      console.error('save-vault-md error:', e);
      return false;
    }
  });

  const MEMORY_TRIGGER_KEYWORDS = [
    'yaad', 'puran', 'pichl', 'remember', 'last time', 'hafta', 'memory',
    'did we', 'kya humne', 'pehle', 'kya tha', 'batao kal', 'recall',
    'history', 'past', 'before', 'previously', 'kal bhi', 'jo hum'
  ];

  ipcMain.handle('search-vault-memory', async (event, currentPrompt) => {
    try {
      if (!currentPrompt) return "";

      const promptLower = String(currentPrompt).toLowerCase();

      const isMemoryQuery = MEMORY_TRIGGER_KEYWORDS.some(kw => promptLower.includes(kw));
      if (!isMemoryQuery) {
        console.log("🧠 Memory Search SKIPPED (no memory keyword in message)");
        return "";
      }

      const stopWords = new Set(['aur', 'hai', 'ki', 'ka', 'mein', 'ko', 'se', 'tha', 'thi', 'the', 'main', 'mujhe', 'karo', 'koi', 'hi', 'bhi', 'to', 'yeh', 'woh', 'is', 'a', 'an', 'the', 'and', 'or', 'for', 'to', 'in', 'on', 'with', 'by', 'of', 'how', 'what', 'who', 'when', 'where', 'why']);
      
      const keywords = (promptLower.match(/\b\w+\b/g) || []).filter(w => w.length > 2 && !stopWords.has(w));
      
      console.log("🔍 Search Keywords:", keywords);
      
      if (keywords.length === 0) return "";

      const activityJsonPath = path.join(path.dirname(app.getPath('exe')), 'Nova_Vault', 'MyActivity.json');
      const activityJsonAlt = path.join(__dirname, '..', 'Nova_Vault', 'MyActivity.json');
      const jsonPath = fs.existsSync(activityJsonPath) ? activityJsonPath : fs.existsSync(activityJsonAlt) ? activityJsonAlt : null;

      if (!jsonPath) {
        console.warn("🔍 RAG Skip: MyActivity.json not found!");
        return "";
      }

      const rawJson = fs.readFileSync(jsonPath, 'utf8');
      const activities = JSON.parse(rawJson);

      let matchedNodes = [];

      for (const entry of activities) {
          const title = (entry.title || "");
          const htmlContent = (entry.safeHtmlItem || []).map(h => h.html).join(" ");
          
          const searchableText = (title + " " + htmlContent).toLowerCase();
          
          let score = 0;
          for (const kw of keywords) {
              if (searchableText.includes(kw)) score++;
          }

          if (score > 0) {
              const rawText = htmlContent
                .replace(/<[^>]+>/g, ' ')
                .replace(/&quot;/g, '"')
                .replace(/&amp;/g, '&')
                .replace(/\s+/g, ' ')
                .trim();
              
              const cleanSnippet = rawText.length > 400 ? rawText.substring(0, 400) + "..." : rawText;
              matchedNodes.push({ title, snippet: cleanSnippet, score });
          }
      }

      matchedNodes.sort((a, b) => b.score - a.score);
      const top2 = matchedNodes.slice(0, 2);

      if (top2.length > 0) {
          const matchedContext = top2.map(n => `{Title: ${n.title}, Snippet: ${n.snippet}}`).join(" | ");
          console.log("🧠 Retrieved Memory:", matchedContext);
          return matchedContext;
      }

      console.log("🧠 Retrieved Memory: No exact topic match found.");
      return "";

    } catch (err) {
      console.error("🔍 RAG Engine Error:", err);
      return "";
    }
  });

  ipcMain.handle('scan-vault-graph', async () => {
    try {
      const nodes = [];
      const links = [];
      const nodeMap = new Set();

      const addNode = (id, name, group, val, snippet = '', tags = [], date = '', fullText = '') => {
        if (!nodeMap.has(id)) {
          nodes.push({ id, name, group, val, snippet, tags, date, fullText });
          nodeMap.add(id);
        }
      };

      addNode('nova_core', 'Nova Central Memory', 0, 5);

      const TAG_RULES = [
        { tag: 'Code',      keywords: ['code', 'function', 'script', 'program', 'implement'] },
        { tag: 'Error',     keywords: ['error', 'bug', 'fix', 'crash', 'fail', 'issue', 'problem'] },
        { tag: 'AI',        keywords: ['ai', 'gemini', 'model', 'gpt', 'llm', 'neural', 'prompt'] },
        { tag: 'Video',     keywords: ['video', 'youtube', 'stream', 'play', 'watch'] },
        { tag: 'App',       keywords: ['app', 'software', 'electron', 'desktop', 'install', 'launch'] },
        { tag: 'Design',    keywords: ['design', 'ui', 'css', 'style', 'layout', 'color', 'theme'] },
        { tag: 'API',       keywords: ['api', 'endpoint', 'request', 'fetch', 'axios', 'http', 'token'] },
        { tag: 'React',     keywords: ['react', 'component', 'hook', 'state', 'useeffect', 'tsx'] },
        { tag: 'Python',    keywords: ['python', 'pip', 'django', 'flask', 'numpy', 'pandas'] },
        { tag: 'Voice',     keywords: ['voice', 'speech', 'audio', 'mic', 'tts', 'stt', 'elevenlabs'] },
        { tag: 'Vision',    keywords: ['camera', 'screen', 'screenshot', 'image', 'vision', 'face'] },
        { tag: 'WhatsApp',  keywords: ['whatsapp', 'wa', 'message', 'chat', 'send'] },
        { tag: 'System',    keywords: ['volume', 'brightness', 'sleep', 'shutdown', 'battery'] },
        { tag: 'File',      keywords: ['file', 'folder', 'directory', 'path', 'read', 'write'] },
        { tag: 'General',   keywords: [] },
      ];

      const detectTags = (text) => {
        const lower = (text || '').toLowerCase();
        const matched = TAG_RULES
          .filter(r => r.keywords.length > 0 && r.keywords.some(k => lower.includes(k)))
          .map(r => r.tag);
        return matched.length > 0 ? matched : ['General'];
      };

      const stripHtml = (html) => {
        return (html || '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&nbsp;/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      };

      const activityJsonPath = path.join(
        path.dirname(app.getPath('exe')),
        'Nova_Vault', 'MyActivity.json'
      );

      const activityJsonAlt = path.join(
        __dirname, '..', 'Nova_Vault', 'MyActivity.json'
      );

      const jsonPath = fs.existsSync(activityJsonPath) ? activityJsonPath
                     : fs.existsSync(activityJsonAlt)  ? activityJsonAlt
                     : null;

      let jsonEntriesLoaded = 0;

      if (jsonPath) {
        console.log('[scan-vault-graph] Reading MyActivity.json from:', jsonPath);
        const rawJson = fs.readFileSync(jsonPath, 'utf8');
        const activities = JSON.parse(rawJson);

        const SAMPLE_RATE = 0.2;
        const sampled = activities.filter((_, idx) => Math.random() < SAMPLE_RATE || idx < 50);

        sampled.forEach((entry, idx) => {
          const title   = (entry.title || `Chat ${idx + 1}`).trim();
          const dateRaw = entry.time || '';
          const date    = dateRaw ? new Date(dateRaw).toLocaleDateString('en-GB', {
            day: '2-digit', month: 'short', year: 'numeric'
          }) : '';

          const htmlChunks = (entry.safeHtmlItem || [])
            .map(h => stripHtml(h.html))
            .join(' ');
          const snippet = htmlChunks.length > 200
            ? htmlChunks.substring(0, 200) + '...'
            : (htmlChunks || title);

          const tags = detectTags(`${title} ${htmlChunks}`);

          const nodeId = `ga_${idx}_${title.substring(0, 20).replace(/[^a-zA-Z0-9]/g, '_')}`;
          addNode(nodeId, title, 1, 1, snippet, tags, date, htmlChunks || title);
          links.push({ source: 'nova_core', target: nodeId });

          tags.forEach(tag => {
            const tagId = `tag_${tag}`;
            addNode(tagId, `#${tag}`, 3, 2);
            links.push({ source: nodeId, target: tagId });
          });
        });

        jsonEntriesLoaded = sampled.length;
        console.log(`[scan-vault-graph] MyActivity.json: ${activities.length} total → ${sampled.length} sampled`);
      } else {
        console.warn('[scan-vault-graph] MyActivity.json not found at:', activityJsonPath);
      }

      const vaultRoot = getVaultPath();
      const chatsDir  = path.join(vaultRoot, 'Chats');

      const collectMdFiles = (dir) => {
        if (!fs.existsSync(dir)) return [];
        return fs.readdirSync(dir)
          .filter(f => f.endsWith('.md'))
          .map(f => path.join(dir, f));
      };

      const mdFiles = [...collectMdFiles(chatsDir), ...collectMdFiles(vaultRoot)];

      mdFiles.forEach(filePath => {
        const rawContent = fs.readFileSync(filePath, 'utf8');
        const fileName   = path.basename(filePath, '.md');

        let title = fileName.replace(/_/g, ' ');
        let mdTags = [];
        let date = '';

        const fmMatch = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---/);
        if (fmMatch) {
          const fm = fmMatch[1];
          const titleLine = fm.match(/^title:\s*(.+)$/m);
          if (titleLine) title = titleLine[1].replace(/['"]/g, '').trim();

          const dateLine = fm.match(/^date:\s*(.+)$/m);
          if (dateLine) date = dateLine[1].trim();

          const tagsLine = fm.match(/^tags:\s*(.*)$/m);
          if (tagsLine) {
            const tagsRaw = tagsLine[1].trim();
            if (tagsRaw.startsWith('[')) {
              try { mdTags = JSON.parse(tagsRaw).map(t => t.replace(/^#/, '').trim()); } catch(e) {}
            } else if (!tagsRaw) {
              const yamlList = fm.match(/^tags:\s*\n((?:\s+- .+\n?)+)/m);
              if (yamlList) mdTags = yamlList[1].split('\n').map(l => l.replace(/^\s+- /, '').replace(/^#/, '').trim()).filter(Boolean);
            } else {
              mdTags = [tagsRaw.replace(/^#/, '').trim()];
            }
          }
        }

        const wikilinks = [];
        const wikiRe = /\[\[(.*?)\]\]/g;
        let wm;
        while ((wm = wikiRe.exec(rawContent)) !== null) wikilinks.push(wm[1].trim());

        const bodyStart = fmMatch ? rawContent.indexOf('---', 3) + 3 : 0;
        const bodyLines = rawContent.substring(bodyStart).split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
        const snippetRaw = bodyLines.slice(0, 3).join(' ').replace(/\[\[.*?\]\]/g, '').trim();
        const snippet = snippetRaw.length > 150 ? snippetRaw.substring(0, 150) + '...' : snippetRaw;
        
        const fullTextRaw = rawContent.substring(bodyStart).trim();

        const autoTags = mdTags.length > 0 ? mdTags : detectTags(`${title} ${snippet}`);
        const nodeId = `md_${fileName}`;
        addNode(nodeId, title, 4, 1, snippet, autoTags, date, fullTextRaw);
        links.push({ source: 'nova_core', target: nodeId });

        autoTags.forEach(tag => {
          const tagId = `tag_${tag.replace(/\s+/g, '_')}`;
          addNode(tagId, `#${tag}`, 3, 2);
          links.push({ source: nodeId, target: tagId });
        });

        wikilinks.forEach(w => {
          const wikiId = `wiki_${w.replace(/\s+/g, '_')}`;
          addNode(wikiId, w, 2, 2.5);
          links.push({ source: nodeId, target: wikiId });
        });
      });

      nodes.forEach(n => {
        if (n.id === 'nova_core') {
          n.val = Math.min(12, 3 + links.length * 0.05);
          return;
        }
        const connCount = links.filter(l => l.source === n.id || l.target === n.id).length;
        n.val = Math.max(1, Math.min(10, 1 + connCount * 0.5));
      });

      console.log(`[scan-vault-graph] TOTAL → ${nodes.length} nodes, ${links.length} links (JSON: ${jsonEntriesLoaded}, MD: ${mdFiles.length})`);
      return { nodes, links };

    } catch (e) {
      console.error('[scan-vault-graph] Fatal error:', e.message);
      return { nodes: [], links: [] };
    }
  });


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
