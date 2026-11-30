'use strict';

const { BrowserWindow, session, app, ipcMain, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { chromium, firefox } = require('playwright');
const crypto = require('crypto');
const os = require('os');
const { completarEspecificacoes, tamanhoDaJanela, idiomaDoPais, proximoNumeroDePerfil, perfilPadrao, perfilAdicionado } = require('./farm-perfil');
const { executavelDoNavegador } = require('./farm-navegadores');
const si = require('systeminformation');
const { SCRIPT_FURTIVO, SCRIPT_DETECTAR_EMAIL, SCRIPT_FECHAR_AVISOS } = require('./farm-scripts-da-pagina');
const { executarAcao, janelaDaPagina } = require('./farm-acoes');
const { scriptDeDisfarce } = require('./farm-disfarce');

function detectPlatform(url) {
  if (!url) return 'unknown';
  if (url.includes('youtube.com') || url.includes('youtu.be')) return 'youtube';
  if (url.includes('tiktok.com')) return 'tiktok';
  if (url.includes('instagram.com')) return 'instagram';
  if (url.includes('twitter.com') || url.includes('x.com')) return 'twitter';
  return 'unknown';
}

function getLoginUrl(platform) {
  const map = {
    youtube: 'https://accounts.google.com/signin',
    tiktok: 'https://www.tiktok.com/login',
    instagram: 'https://www.instagram.com/accounts/login/',
    twitter: 'https://x.com/i/flow/login',
  };
  return map[platform] || 'https://accounts.google.com/signin';
}

function parseProxy(proxyStr) {
  if (!proxyStr) return null;
  const str = proxyStr.trim();
  if (!str) return null;

  let host = '';
  let port = '';
  let username = '';
  let password = '';
  let protocol = 'http';

  let cleanStr = str;
  const protoMatch = str.match(/^([a-zA-Z0-9]+):\/\/(.*)$/);
  if (protoMatch) {
    protocol = protoMatch[1].toLowerCase();
    cleanStr = protoMatch[2];
  }

  if (cleanStr.includes('@')) {
    const parts = cleanStr.split('@');
    const authParts = parts[0].split(':');
    const hostParts = parts[1].split(':');

    username = authParts[0];
    password = authParts[1] || '';
    host = hostParts[0];
    port = hostParts[1] || '';
  } else {
    const parts = cleanStr.split(':');
    if (parts.length === 4) {
      host = parts[0];
      port = parts[1];
      username = parts[2];
      password = parts[3];
    } else if (parts.length === 2) {
      host = parts[0];
      port = parts[1];
    } else {
      host = cleanStr;
    }
  }

  return {
    protocol,
    host,
    port,
    username,
    password,
    proxyRules: `${protocol}://${host}${port ? ':' + port : ''}`
  };
}

class BrowserFarmService {
  constructor(mainWindow) {
    this.mainWindow = mainWindow;
    this.profileWindows = new Map();
    this.playwrightContexts = new Map();
    this.launchingProfiles = new Set();
    this.activeRunProfiles = new Set();
    this.profiles = [];
    this.isRunning = false;
    this.shouldStop = false;
  }

  _getProfileWindowSize(profile) {
    return tamanhoDaJanela(profile);
  }

  _profilesPath() {
    return path.join(app.getPath('userData'), 'farm_profiles.json');
  }



  getChromeExecutablePath() {
    return executavelDoNavegador('chrome');
  }

  getBraveExecutablePath() {
    return executavelDoNavegador('brave');
  }

  getVivaldiExecutablePath() {
    return executavelDoNavegador('vivaldi');
  }

  getFirefoxExecutablePath() {
    return executavelDoNavegador('firefox');
  }

  loadProfiles() {
    try {
      const p = this._profilesPath();
      let modified = false;
      if (fs.existsSync(p)) {
        this.profiles = JSON.parse(fs.readFileSync(p, 'utf8'));
        for (const prof of this.profiles) {
          const before = JSON.stringify(prof);
          completarEspecificacoes(prof);
          const after = JSON.stringify(prof);
          if (before !== after) {
            modified = true;
          }
        }
      } else {
        this.profiles = this._makeDefaultProfiles(6);
        modified = true;
      }
      if (modified) {
        this._saveProfiles();
      }
    } catch (e) {
      console.error('[Farm] loadProfiles error:', e);
      this.profiles = this._makeDefaultProfiles(6);
      this._saveProfiles();
    }
    return this.profiles;
  }

  _saveProfiles() {
    try {
      fs.writeFileSync(this._profilesPath(), JSON.stringify(this.profiles, null, 2));
    } catch (e) {
      console.error('[Farm] saveProfiles error:', e);
    }
  }

  _makeDefaultProfiles(count) {
    return Array.from({ length: count }, (_, i) => perfilPadrao(i));
  }

  addProfile(name = '', browser = 'aloha') {
    const p = perfilAdicionado(proximoNumeroDePerfil(this.profiles), name, browser, this.profiles.length);
    this.profiles.push(p);
    this._saveProfiles();
    return p;
  }

  updateProfile(profileId, patch) {
    const idx = this.profiles.findIndex(p => p.id === profileId);
    if (idx === -1) return { success: false, error: 'Not found' };
    this.profiles[idx] = { ...this.profiles[idx], ...patch };
    this._saveProfiles();
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('farm:profile-update', {
        profileId,
        ...patch
      });
    }
    return { success: true, profile: this.profiles[idx] };
  }

  deleteProfile(profileId) {
    const win = this.profileWindows.get(profileId);
    if (win && !win.isDestroyed()) win.close();
    this.profileWindows.delete(profileId);

    const context = this.playwrightContexts.get(profileId);
    if (context) {
      context.close().catch(() => {});
      this.playwrightContexts.delete(profileId);
    }

    this.profiles = this.profiles.filter(p => p.id !== profileId);
    this._saveProfiles();
    return { success: true };
  }

  async openLoginBrowser(profileId, platform) {
    const profile = this.profiles.find(p => p.id === profileId);
    if (!profile) return { success: false, error: 'Profile not found' };

    if (this.launchingProfiles.has(profileId)) {
      this._log(profileId, `Already launching browser, ignoring duplicate request.`, 'warn');
      return { success: true };
    }
    this.launchingProfiles.add(profileId);

    try {
      const existingPlaywright = this.playwrightContexts.get(profileId);
      if (existingPlaywright) {
        try {
          const pages = existingPlaywright.pages();
          if (pages.length > 0) {
            await pages[0].bringToFront();
            return { success: true };
          }
        } catch (e) {
          this.playwrightContexts.delete(profileId);
        }
      }

      const existing = this.profileWindows.get(profileId);
      if (existing && !existing.isDestroyed()) {
        existing.focus();
        return { success: true };
      }

      let exePath = null;
      let playLauncher = chromium;
      const browserChoice = profile.browser || 'chrome';

      if (browserChoice === 'chrome') {
        exePath = this.getChromeExecutablePath();
      } else if (browserChoice === 'brave') {
        exePath = this.getBraveExecutablePath();
      } else if (browserChoice === 'vivaldi') {
        exePath = this.getVivaldiExecutablePath();
      } else if (browserChoice === 'firefox') {
        exePath = this.getFirefoxExecutablePath();
        playLauncher = firefox;
      }

      if (exePath) {
        if (this.activeRunProfiles.size > 0 && !this.activeRunProfiles.has(profileId)) {
          return {
            success: false,
            error: 'Another profile login browser is already open. Please close it first.'
          };
        }
        this.activeRunProfiles.add(profileId);

        this._log(profileId, `Launching ${browserChoice.toUpperCase()} Browser for login...`, 'info');
        const userDataDir = path.join(app.getPath('userData'), 'farm_profiles', profileId);
        let lastError = null;

        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            if (fs.existsSync(userDataDir)) {
              try {
                const files = fs.readdirSync(userDataDir);
                for (const file of files) {
                  if (file.startsWith('Singleton')) {
                    fs.unlinkSync(path.join(userDataDir, file));
                  }
                }
              } catch (e) {}
            }
            if (attempt === 2) {
              this._log(profileId, `Attempt 2: Clearing corrupted profile directory...`, 'warn');
              try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
              await this._sleep(3000);
            }
            if (attempt === 3) {
              this._log(profileId, `Attempt 3: Final retry with fresh profile...`, 'warn');
              try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
              await this._sleep(3500);
            }

            let timezoneVal = profile.timezone === 'optimal' ? 'UTC' : (profile.timezone || 'UTC');
            let localeVal   = profile.locale   === 'optimal' ? 'en-US' : (profile.locale   || 'en-US');
            let latVal = (profile.latitude  !== undefined && profile.latitude  !== null) ? profile.latitude  : 0;
            let lngVal = (profile.longitude !== undefined && profile.longitude !== null) ? profile.longitude : 0;
            if (profile.timezone === 'optimal' || profile.locale === 'optimal') {
              this._log(profileId, `Fetching optimal timezone/locale via proxy...`, 'info');
              const geo = await this.getOptimalGeoDetails(profile);
              if (geo) {
                if (profile.timezone === 'optimal') timezoneVal = geo.timezone;
                if (profile.locale   === 'optimal') localeVal   = geo.locale;
                latVal = geo.lat; lngVal = geo.lng;
                this._log(profileId, `Geo-Sync: TZ=${timezoneVal} Locale=${localeVal} Country=${geo.country}`, 'success');
              }
            }

            const sizeCfg = this._getProfileWindowSize(profile);
            const plt = profile.platform || 'windows';
            const isMobilePlt = (plt === 'android' || plt === 'ios');
            let windowArgs = [];

            if (sizeCfg.maximized) {
              windowArgs.push('--start-maximized');
            } else {
              windowArgs.push(`--window-size=${sizeCfg.width},${sizeCfg.height}`);
            }

            this._log(profileId, `[Launch] Platform=${plt} Mode=${profile.windowMode || 'default'} Size=${sizeCfg.maximized ? 'Maximized' : `${sizeCfg.width}x${sizeCfg.height}`}`, 'info');

            const parsed = parseProxy(profile.proxy);
            const proxyOpts = parsed ? {
              server: parsed.proxyRules,
              ...(parsed.username ? { username: parsed.username, password: parsed.password } : {})
            } : undefined;

            const extraArgs = [
              '--no-first-run',
              '--no-default-browser-check',
              '--force-webrtc-ip-handling-policy=default_public_interface_only',
              '--lang=en-US',
              ...windowArgs
            ];

            if (profile.hardwareAcceleration === 'disable') {
              extraArgs.push('--disable-gpu');
              extraArgs.push('--disable-software-rasterizer');
            }

            if (profile.disableTlsFeatures === 'open') {
              extraArgs.push('--ssl-version-min=tls1.2');
            }

            const viewportArg = (sizeCfg.maximized && !isMobilePlt)
              ? null
              : { width: sizeCfg.width, height: sizeCfg.height };

            this._log(profileId, `Starting ${browserChoice.toUpperCase()} via Playwright launchPersistentContext...`, 'info');
            const context = await playLauncher.launchPersistentContext(userDataDir, {
              executablePath: exePath,
              headless: false,
              slowMo: 400,
              viewport: viewportArg,
              userAgent: profile.ua,
              proxy: proxyOpts,
              timezoneId: timezoneVal,
              locale: localeVal,
              geolocation: { latitude: latVal, longitude: lngVal, accuracy: 1 },
              permissions: ['geolocation'],
              args: extraArgs,
              ignoreDefaultArgs: ['--enable-automation'],
            });

            const spoofScript = this.getStealthSpoofScript(profile);
            await context.addInitScript(spoofScript).catch(() => {});
            await context.addInitScript(SCRIPT_FURTIVO).catch(() => {});

            this.playwrightContexts.set(profileId, context);

            let pages = context.pages();
            let page  = pages[0] || await context.newPage();

            const loginUrl = profile.email
              ? `https://accounts.google.com/signin`
              : getLoginUrl(platform || 'youtube');

            this._log(profileId, `Navigating to ${loginUrl}`, 'info');
            await page.goto(loginUrl, { timeout: 15000, waitUntil: 'domcontentloaded' }).catch(() => {});

            const checkEmailInterval = setInterval(async () => {
              try {
                if (context.pages().length === 0) { clearInterval(checkEmailInterval); return; }
                const activePage = context.pages()[0];
                if (!activePage) return;
                const detectedEmail = await activePage.evaluate(SCRIPT_DETECTAR_EMAIL);
                if (detectedEmail && typeof detectedEmail === 'string' && detectedEmail.trim()) {
                  const trimmed = detectedEmail.trim();
                  if (profile.email !== trimmed) {
                     profile.email = trimmed;
                     this.updateProfile(profileId, { email: trimmed });
                     this._log(profileId, `Auto-detected login email: ${trimmed}`, 'success');
                     this._updateStatus(profileId, this.isRunning ? 'running' : 'idle');
                  }
                }
              } catch (e) { clearInterval(checkEmailInterval); }
            }, 2000);

            context.on('close', () => {
              clearInterval(checkEmailInterval);
              this.playwrightContexts.delete(profileId);
              this.activeRunProfiles.delete(profileId);
              this._updateStatus(profileId, 'idle');
              this._log(profileId, 'Login browser closed — session saved ✓', 'success');
            });

            return { success: true };
          } catch (err) {
            lastError = err;
            this._log(profileId, `Attempt ${attempt}/3 failed: ${err.message}`, 'warn');
          }
        }
        this.activeRunProfiles.delete(profileId);
        return { success: false, error: `Failed to launch ${browserChoice.toUpperCase()} Browser: ${lastError?.message}` };
      }

      const ses = session.fromPartition(`persist:farm_${profileId}`, { cache: true });
      ses.setUserAgent(profile.ua);

      ses.removeAllListeners('login');
      const parsed = parseProxy(profile.proxy);
      if (parsed) {
        try {
          await ses.setProxy({ proxyRules: parsed.proxyRules });
          if (parsed.username) {
            ses.on('login', (event, details, authInfo, callback) => {
              if (authInfo.isProxy) {
                event.preventDefault();
                callback(parsed.username, parsed.password);
              }
            });
          }
        } catch (e) {
          this._log(profileId, `Proxy config error: ${e.message}`, 'error');
        }
      }

      const loginUrl = profile.email
        ? `https://accounts.google.com/signin`
        : getLoginUrl(platform || 'youtube');

      const sizeCfg = this._getProfileWindowSize(profile);
      const win = new BrowserWindow({
        width: sizeCfg.width,
        height: sizeCfg.height,
        title: `Nova Farm Login — ${profile.name}`,
        webPreferences: {
          session: ses,
          nodeIntegration: false,
          contextIsolation: true,
          webSecurity: false,
        },
        autoHideMenuBar: true,
      });

      if (sizeCfg.maximized) {
        win.maximize();
      }

      win.webContents.setUserAgent(profile.ua);

      win.webContents.on('did-navigate', () => {
        win.webContents.executeJavaScript(SCRIPT_FURTIVO).catch(() => {});
      });
      win.webContents.on('did-finish-load', () => {
        win.webContents.executeJavaScript(SCRIPT_FURTIVO).catch(() => {});
      });

      win.loadURL(loginUrl);
      this.profileWindows.set(profileId, win);

      this._log(profileId, `Browser opened for login at ${loginUrl}`, 'info');

      const checkEmailInterval = setInterval(async () => {
        if (win.isDestroyed()) {
          clearInterval(checkEmailInterval);
          return;
        }
        try {
          const detectedEmail = await win.webContents.executeJavaScript(SCRIPT_DETECTAR_EMAIL);
          if (detectedEmail && typeof detectedEmail === 'string' && detectedEmail.trim()) {
            const trimmed = detectedEmail.trim();
            if (profile.email !== trimmed) {
              profile.email = trimmed;
              this.updateProfile(profileId, { email: trimmed });
              this._log(profileId, `Detected email/login: ${trimmed}`, 'success');
              this._updateStatus(profileId, this.isRunning ? 'running' : 'idle');
            }
          }
        } catch (e) {}
      }, 2000);

      win.on('closed', () => {
        clearInterval(checkEmailInterval);
        this.profileWindows.delete(profileId);
        this._updateStatus(profileId, 'idle');
        this._log(profileId, 'Login browser closed — session saved', 'success');
      });

      return { success: true };
    } finally {
      this.launchingProfiles.delete(profileId);
    }
  }

  async checkProxy(profileId) {
    const profile = this.profiles.find(p => p.id === profileId);
    if (!profile) return { ok: false, error: 'Not found' };
    if (!profile.proxy || !profile.proxy.trim()) return { ok: false, error: 'No proxy configured' };
    try {
      const ses = session.fromPartition(`persist:farm_${profileId}`);
      ses.removeAllListeners('login');
      const parsed = parseProxy(profile.proxy);
      if (!parsed) return { ok: false, error: 'Invalid proxy format' };

      await ses.setProxy({ proxyRules: parsed.proxyRules });
      if (parsed.username) {
        ses.on('login', (event, details, authInfo, callback) => {
          if (authInfo.isProxy) {
            event.preventDefault();
            callback(parsed.username, parsed.password);
          }
        });
      }

      const { net } = require('electron');
      return new Promise((resolve) => {
        const req = net.request({
          method: 'GET',
          url: 'https://clients3.google.com/generate_204',
          session: ses,
          redirect: 'follow'
        });

        let finished = false;
        const finish = (result) => {
          if (finished) return;
          finished = true;
          resolve(result);
        };

        req.on('response', (res) => {
          if (res.statusCode >= 200 && res.statusCode < 400) {
            finish({ ok: true });
          } else {
            finish({ ok: false, error: `Bad status code: ${res.statusCode}` });
          }
        });

        req.on('error', (err) => {
          finish({ ok: false, error: err.message || 'Connection failed' });
        });

        req.setTimeout(5000, () => {
          req.abort();
          finish({ ok: false, error: 'Connection timeout' });
        });

        req.end();
      });
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  async runFarm({ profileIds, targetUrl, action, batchSize, launchDelay, actionDelay, commentText }) {
    this.stopFarm();
    await this._sleep(1000);

    this.isRunning = true;
    this.shouldStop = false;
    this.currentRunId = Math.random().toString();
    const runId = this.currentRunId;

    const toRun = profileIds && profileIds.length > 0
      ? this.profiles.filter(p => profileIds.includes(p.id))
      : this.profiles;

    if (toRun.length === 0) {
      this._log('SYSTEM', '❌ No profiles selected! Please select at least one profile.', 'error');
      this.isRunning = false;
      return;
    }

    if (!targetUrl || targetUrl.trim() === '') {
      this._log('SYSTEM', '❌ No target URL set! Please enter a URL in the Target URL field.', 'error');
      this.isRunning = false;
      return;
    }

    const totalBatches = Math.ceil(toRun.length / batchSize);
    this._log('SYSTEM', `🚀 Farm started — ${toRun.length} profiles | ${totalBatches} batches | Action: ${action.toUpperCase()} | URL: ${targetUrl}`, 'info');

    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('farm:started', { total: toRun.length, batches: totalBatches });
    }

    try {
      for (let bi = 0; bi < totalBatches; bi++) {
        if (this.shouldStop || this.currentRunId !== runId) break;
        const batch = toRun.slice(bi * batchSize, (bi + 1) * batchSize);
        this._log('SYSTEM', `═══ BATCH ${bi + 1}/${totalBatches} — ${batch.length} profiles ═══`, 'info');

        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('farm:batch-start', { batchNo: bi + 1, totalBatches });
        }

        const promises = batch.map(async (profile, idx) => {
          if (this.shouldStop || this.currentRunId !== runId) return;
          await this._sleep(idx * launchDelay * 1000);
          if (this.shouldStop || this.currentRunId !== runId) return;
          await this._runSingleProfile(profile, targetUrl, action, actionDelay, commentText, runId);
        });

        await Promise.all(promises);

        if (this.shouldStop || this.currentRunId !== runId) break;
        this._log('SYSTEM', `═══ BATCH ${bi + 1} COMPLETE — RAM freed ═══`, 'success');

        if (bi < totalBatches - 1 && !this.shouldStop && this.currentRunId === runId) {
          this._log('SYSTEM', `⏱ Next batch in ${launchDelay}s...`, 'info');
          await this._sleep(launchDelay * 1000);
        }
      }

      if (this.currentRunId === runId) {
        const msg = this.shouldStop ? '⏹ Farm stopped by user' : '🏁 Farm complete!';
        this._log('SYSTEM', msg, this.shouldStop ? 'warn' : 'success');
      }
    } catch (err) {
      if (this.currentRunId === runId) {
        this._log('SYSTEM', `❌ Farm crashed: ${err.message}`, 'error');
      }
      console.error('[Farm] Unhandled error in runFarm:', err);
    } finally {
      if (this.currentRunId === runId) {
        this.isRunning = false;
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('farm:completed', { stopped: this.shouldStop });
        }
      }
    }
  }

  async _runSingleProfile(profile, targetUrl, action, actionDelay, commentText, runId) {
    if (this.shouldStop || this.currentRunId !== runId) return;
    this._log(profile.id, `🌐 Launching browser...`, 'info');
    this._updateStatus(profile.id, 'running');

    let exePath = null;
    let playLauncher = chromium;
    const browserChoice = profile.browser || 'chrome';

    if (browserChoice === 'chrome') {
      exePath = this.getChromeExecutablePath();
    } else if (browserChoice === 'brave') {
      exePath = this.getBraveExecutablePath();
    } else if (browserChoice === 'vivaldi') {
      exePath = this.getVivaldiExecutablePath();
    } else if (browserChoice === 'firefox') {
      exePath = this.getFirefoxExecutablePath();
      playLauncher = firefox;
    }

    if (exePath) {
      this.activeRunProfiles.add(profile.id);

      const userDataDir = path.join(app.getPath('userData'), 'farm_profiles', profile.id);
      let lastError = null;
      let context = null;

      try {
        for (let attempt = 1; attempt <= 3; attempt++) {
          if (this.shouldStop || this.currentRunId !== runId) return;
          try {
            if (fs.existsSync(userDataDir)) {
              try {
                const files = fs.readdirSync(userDataDir);
                for (const file of files) {
                  if (file.startsWith('Singleton')) {
                    fs.unlinkSync(path.join(userDataDir, file));
                  }
                }
              } catch (e) {}
            }
            if (attempt === 2) {
              this._log(profile.id, `Attempt 2: Clearing corrupted profile dir...`, 'warn');
              try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
              await this._sleep(3000);
            }
            if (attempt === 3) {
              this._log(profile.id, `Attempt 3: Final retry with fresh profile...`, 'warn');
              try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
              await this._sleep(3500);
            }

            if (this.shouldStop || this.currentRunId !== runId) return;

            let timezoneVal = profile.timezone === 'optimal' ? 'UTC' : (profile.timezone || 'UTC');
            let localeVal   = profile.locale   === 'optimal' ? 'en-US' : (profile.locale   || 'en-US');
            let latVal = (profile.latitude  !== undefined && profile.latitude  !== null) ? profile.latitude  : 0;
            let lngVal = (profile.longitude !== undefined && profile.longitude !== null) ? profile.longitude : 0;
            if (profile.timezone === 'optimal' || profile.locale === 'optimal') {
              this._log(profile.id, `Fetching optimal geo-sync...`, 'info');
              const geo = await this.getOptimalGeoDetails(profile);
              if (geo) {
                if (profile.timezone === 'optimal') timezoneVal = geo.timezone;
                if (profile.locale   === 'optimal') localeVal   = geo.locale;
                latVal = geo.lat; lngVal = geo.lng;
                this._log(profile.id, `Geo-Sync: TZ=${timezoneVal} Locale=${localeVal} Country=${geo.country}`, 'success');
              }
            }

            if (this.shouldStop || this.currentRunId !== runId) return;

            const sizeCfg = this._getProfileWindowSize(profile);
            const plt2 = profile.platform || 'windows';
            const isMobilePlt2 = (plt2 === 'android' || plt2 === 'ios');
            let windowArgs = [];

            if (sizeCfg.maximized) {
              windowArgs.push('--start-maximized');
            } else {
              windowArgs.push(`--window-size=${sizeCfg.width},${sizeCfg.height}`);
            }

            this._log(profile.id, `[Launch] Platform=${plt2} Mode=${profile.windowMode || 'default'} Size=${sizeCfg.maximized ? 'Maximized' : `${sizeCfg.width}x${sizeCfg.height}`}`, 'info');

            const parsed = parseProxy(profile.proxy);
            const proxyOpts = parsed ? {
              server: parsed.proxyRules,
              ...(parsed.username ? { username: parsed.username, password: parsed.password } : {})
            } : undefined;

            const extraArgs = [
              '--no-first-run',
              '--no-default-browser-check',
              '--force-webrtc-ip-handling-policy=default_public_interface_only',
              '--lang=en-US',
              ...windowArgs
            ];

            if (profile.hardwareAcceleration === 'disable') {
              extraArgs.push('--disable-gpu');
              extraArgs.push('--disable-software-rasterizer');
            }

            if (profile.disableTlsFeatures === 'open') {
              extraArgs.push('--ssl-version-min=tls1.2');
            }

            const viewportArg2 = (sizeCfg.maximized && !isMobilePlt2)
              ? null
              : { width: sizeCfg.width, height: sizeCfg.height };

            this._log(profile.id, `Launching ${browserChoice.toUpperCase()} via launchPersistentContext...`, 'info');
            context = await playLauncher.launchPersistentContext(userDataDir, {
              executablePath: exePath,
              headless: false,
              slowMo: 400,
              viewport: viewportArg2,
              userAgent: profile.ua,
              proxy: proxyOpts,
              timezoneId: timezoneVal,
              locale: localeVal,
              geolocation: { latitude: latVal, longitude: lngVal, accuracy: 1 },
              permissions: ['geolocation'],
              args: extraArgs,
              ignoreDefaultArgs: ['--enable-automation'],
            });
            break;
          } catch (err) {
            lastError = err;
            this._log(profile.id, `Attempt ${attempt}/3 failed: ${err.message}`, 'warn');
          }
        }

        if (!context) {
          this._log(profile.id, `❌ ${browserChoice.toUpperCase()} failed after retries: ${lastError?.message}`, 'error');
          this._updateStatus(profile.id, 'error');
          return;
        }

        if (this.shouldStop || this.currentRunId !== runId) {
          await context.close().catch(() => {});
          return;
        }

        const spoofScript = this.getStealthSpoofScript(profile);
        await context.addInitScript(spoofScript).catch(() => {});
        await context.addInitScript(SCRIPT_FURTIVO).catch(() => {});

        this.playwrightContexts.set(profile.id, context);

        let pages = context.pages();
        let page  = pages[0] || await context.newPage();

        this._log(profile.id, `📍 Navigating → ${targetUrl}`, 'info');

        try {
          await page.goto(targetUrl, { timeout: 15000, waitUntil: 'domcontentloaded' });
        } catch (e) {
          this._log(profile.id, `⚠️ Page load timeout — proceeding anyway...`, 'warn');
        }

        if (this.shouldStop || this.currentRunId !== runId) {
          await context.close().catch(() => {});
          this.playwrightContexts.delete(profile.id);
          return;
        }

        this._log(profile.id, `✓ Page loaded — human delay ${actionDelay}s...`, 'info');

        const dismissPopups = async () => {
          try { await page.evaluate(SCRIPT_FECHAR_AVISOS); } catch (e) {}
        };

        await dismissPopups();
        await this._sleep(2000);
        await dismissPopups();

        if (this.shouldStop || this.currentRunId !== runId) {
          await context.close().catch(() => {});
          this.playwrightContexts.delete(profile.id);
          return;
        }

        try {
          const detectedEmail = await page.evaluate(SCRIPT_DETECTAR_EMAIL);
          if (detectedEmail && typeof detectedEmail === 'string' && detectedEmail.trim()) {
            const trimmed = detectedEmail.trim();
            if (profile.email !== trimmed) {
              profile.email = trimmed;
              this.updateProfile(profile.id, { email: trimmed });
              this._log(profile.id, `Detected email: ${trimmed}`, 'success');
              this._updateStatus(profile.id, 'running');
            }
          }
        } catch (e) {}

        await this._sleep(1500);
        await page.evaluate(() => {
          window.scrollBy({ top: Math.floor(Math.random() * 300) + 100, behavior: 'smooth' });
        }).catch(() => {});

        if (actionDelay > 5) {
          await this._sleep((actionDelay - 4) * 1000);
          await dismissPopups();
          await this._sleep(4000);
        } else {
          await this._sleep(actionDelay * 1000);
        }
        await dismissPopups();

        if (this.shouldStop || this.currentRunId !== runId) {
          await context.close().catch(() => {});
          this.playwrightContexts.delete(profile.id);
          return;
        }

        const result = await executarAcao(this, janelaDaPagina(page), { acao: action, comentario: commentText, perfilId: profile.id, plataforma: detectPlatform(targetUrl) });

        if (result.success) {
          this._log(profile.id, `✅ ${action.toUpperCase()} done!`, 'success');
          this._updateStatus(profile.id, 'success');
        } else {
          this._log(profile.id, `❌ Failed: ${result.error}`, 'error');
          this._updateStatus(profile.id, 'error');
        }

        await this._sleep(3000);
        await context.close().catch(() => {});
        this.playwrightContexts.delete(profile.id);
        this._log(profile.id, `🔒 Browser closed — session saved`, 'info');
        return;
      } catch (err) {
        this._log(profile.id, `⚠️ Error during run: ${err.message}`, 'error');
        this._updateStatus(profile.id, 'error');
        if (context) await context.close().catch(() => {});
        this.playwrightContexts.delete(profile.id);
        return;
      } finally {
        this.activeRunProfiles.delete(profile.id);
      }
    }

    const ses = session.fromPartition(`persist:farm_${profile.id}`, { cache: true });
    ses.setUserAgent(profile.ua);

    ses.removeAllListeners('login');
    const parsed = parseProxy(profile.proxy);
    if (parsed) {
      try {
        await ses.setProxy({ proxyRules: parsed.proxyRules });
        if (parsed.username) {
          ses.on('login', (event, details, authInfo, callback) => {
            if (authInfo.isProxy) {
              event.preventDefault();
              callback(parsed.username, parsed.password);
            }
          });
        }
      } catch (e) {
        this._log(profile.id, `Proxy config error: ${e.message}`, 'error');
      }
    }

    const sizeCfg = this._getProfileWindowSize(profile);
    const win = new BrowserWindow({
      width: sizeCfg.width,
      height: sizeCfg.height,
      title: `[Farm Running] ${profile.name}`,
      webPreferences: {
        session: ses,
        nodeIntegration: false,
        contextIsolation: true,
        webSecurity: false,
      },
      autoHideMenuBar: true,
      show: true,
    });

    if (sizeCfg.maximized) {
      win.maximize();
    }

    win.webContents.setUserAgent(profile.ua);
    this.profileWindows.set(profile.id, win);

    try {
      if (this.shouldStop || this.currentRunId !== runId) {
        win.close();
        return;
      }

      win.webContents.on('did-navigate', () => {
        win.webContents.executeJavaScript(SCRIPT_FURTIVO).catch(() => {});
      });
      win.webContents.on('did-finish-load', () => {
        win.webContents.executeJavaScript(SCRIPT_FURTIVO).catch(() => {});
      });

      this._log(profile.id, `📍 Navigating → ${targetUrl}`, 'info');

      await new Promise((resolve) => {
        const t = setTimeout(() => {
          this._log(profile.id, `⚠️ Page load took too long, stopping load and proceeding...`, 'warn');
          try {
            win.webContents.stop();
          } catch (e) {}
          resolve();
        }, 12000);

        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          clearTimeout(t);
          resolve();
        };

        win.webContents.once('dom-ready', finish);
        win.webContents.once('did-finish-load', finish);
        win.loadURL(targetUrl).catch(() => {
          finish();
        });
      });

      if (this.shouldStop || this.currentRunId !== runId) {
        win.close();
        return;
      }

      this._log(profile.id, `✓ Page loaded — human delay ${actionDelay}s...`, 'info');

      const dismissPopups = () => win.webContents.executeJavaScript(SCRIPT_FECHAR_AVISOS).catch(() => {});

      await dismissPopups();
      await this._sleep(2000);
      await dismissPopups();

      try {
        const detectedEmail = await win.webContents.executeJavaScript(SCRIPT_DETECTAR_EMAIL);
        if (detectedEmail && typeof detectedEmail === 'string' && detectedEmail.trim()) {
          const trimmed = detectedEmail.trim();
          if (profile.email !== trimmed) {
            profile.email = trimmed;
            this.updateProfile(profile.id, { email: trimmed });
            this._log(profile.id, `Detected email/login: ${trimmed}`, 'success');
            this._updateStatus(profile.id, 'running');
          }
        }
      } catch (e) {}

      await this._sleep(1500);
      win.webContents.executeJavaScript(`window.scrollBy({ top: ${Math.floor(Math.random() * 300) + 100}, behavior: 'smooth' })`).catch(() => {});

      if (actionDelay > 5) {
        await this._sleep((actionDelay - 4) * 1000);
        await dismissPopups();
        await this._sleep(4000);
      } else {
        await this._sleep(actionDelay * 1000);
      }
      await dismissPopups();

      if (this.shouldStop || this.currentRunId !== runId) { win.close(); return; }

      const result = await executarAcao(this, win, { acao: action, comentario: commentText, perfilId: profile.id, plataforma: detectPlatform(targetUrl) });

      if (result.success) {
        this._log(profile.id, `✅ ${action.toUpperCase()} done!`, 'success');
        this._updateStatus(profile.id, 'success');
      } else {
        this._log(profile.id, `❌ Failed: ${result.error}`, 'error');
        this._updateStatus(profile.id, 'error');
      }

    } catch (err) {
      this._log(profile.id, `❌ Error: ${err.message}`, 'error');
      this._updateStatus(profile.id, 'error');
    }

    await this._sleep(3000);
    if (!win.isDestroyed()) { win.close(); }
    this.profileWindows.delete(profile.id);
    this._log(profile.id, `🔒 Browser closed — session saved`, 'info');
  }

  stopFarm() {
    this.shouldStop = true;
    this.isRunning = false;
    for (const [id, win] of this.profileWindows.entries()) {
      if (!win.isDestroyed()) win.close();
    }
    this.profileWindows.clear();

    for (const [id, context] of this.playwrightContexts.entries()) {
      context.close().catch(() => {});
    }
    this.playwrightContexts.clear();
  }

  async _getEncryptionKey() {
    let machineId = 'nova-farm-default-id';
    try {
      const uuidData = await si.uuid();
      machineId = uuidData.os || uuidData.hardware || machineId;
    } catch (e) {
      machineId = os.hostname() + '-' + os.platform();
    }
    return crypto.createHash('sha256').update(machineId + 'nova_farm_secure_salt_786').digest();
  }

  async _encrypt(plainText) {
    try {
      const key = await this._getEncryptionKey();
      const iv = crypto.randomBytes(16);
      const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
      let encrypted = cipher.update(plainText, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      return iv.toString('hex') + ':' + encrypted;
    } catch (e) {
      console.error('[Farm Backup Encryption Error]:', e);
      return null;
    }
  }

  async _decrypt(cipherText) {
    try {
      const key = await this._getEncryptionKey();
      const parts = cipherText.split(':');
      if (parts.length !== 2) return null;
      const iv = Buffer.from(parts[0], 'hex');
      const encryptedText = parts[1];
      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    } catch (e) {
      console.error('[Farm Backup Decryption Error]:', e);
      return null;
    }
  }

  async getOptimalGeoDetails(profile) {
    const ses = session.fromPartition(`persist:farm_geo_${profile.id}`);
    const parsed = parseProxy(profile.proxy);
    if (parsed) {
      try {
        await ses.setProxy({ proxyRules: parsed.proxyRules });
        if (parsed.username) {
          ses.on('login', (event, details, authInfo, callback) => {
            if (authInfo.isProxy) {
              event.preventDefault();
              callback(parsed.username, parsed.password);
            }
          });
        }
      } catch (e) {}
    }
    return new Promise((resolve) => {
      const req = net.request({
        method: 'GET',
        url: 'http://ip-api.com/json',
        session: ses
      });
      req.on('response', (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          try {
            const data = JSON.parse(body);
            if (data && data.status === 'success') {
              resolve({
                timezone: data.timezone || 'UTC',
                lat: data.lat || 0,
                lng: data.lon || 0,
                country: data.countryCode || 'US',
                locale: idiomaDoPais(data.countryCode)
              });
              return;
            }
          } catch (e) {}
          resolve(null);
        });
      });
      req.on('error', () => resolve(null));
      req.end();
      setTimeout(() => resolve(null), 3000);
    });
  }

  getStealthSpoofScript(profile) {
    return scriptDeDisfarce(profile);
  }

  async backupProfiles() {
    try {
      const vaultDir = path.join(app.getPath('documents'), 'Nova_Vault');
      if (!fs.existsSync(vaultDir)) fs.mkdirSync(vaultDir, { recursive: true });
      const backupPath = path.join(vaultDir, `farm_backup_${Date.now()}.nvm`);
      
      const plainText = JSON.stringify(this.profiles, null, 2);
      const encrypted = await this._encrypt(plainText);
      if (!encrypted) throw new Error('Encryption failed');
      
      fs.writeFileSync(backupPath, encrypted, 'utf8');
      return { success: true, path: backupPath };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  async restoreProfiles(data) {
    try {
      let encryptedContent = '';
      if (typeof data === 'string' && fs.existsSync(data)) {
        encryptedContent = fs.readFileSync(data, 'utf8');
      } else {
        encryptedContent = String(data);
      }
      
      const decrypted = await this._decrypt(encryptedContent);
      if (!decrypted) throw new Error('Decryption failed. File might be tampered or from another machine.');
      
      const parsed = JSON.parse(decrypted);
      const arr = Array.isArray(parsed) ? parsed : parsed.profiles || [];
      this.profiles = arr;
      this._saveProfiles();
      return { success: true, count: arr.length };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  _updateStatus(profileId, status) {
    const idx = this.profiles.findIndex(p => p.id === profileId);
    let email = undefined;
    if (idx !== -1) {
      this.profiles[idx].status = status;
      if (['success', 'error'].includes(status)) {
        this.profiles[idx].lastRun = new Date().toLocaleString();
      }
      email = this.profiles[idx].email;
      this._saveProfiles();
    }
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('farm:profile-update', {
        profileId,
        status,
        lastRun: ['success', 'error'].includes(status) ? new Date().toLocaleString() : undefined,
        email: email,
      });
    }
  }

  _log(profileId, msg, type = 'info') {
    const entry = {
      ts: new Date().toLocaleTimeString(),
      profileId,
      msg,
      type,
    };
    console.log(`[Farm][${profileId}] ${msg}`);
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('farm:log', entry);
    }
  }

  _sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  registerIPC() {
    ipcMain.handle('farm:load-profiles', () => this.loadProfiles());

    ipcMain.handle('farm:add-profile', (e, { name, browser } = {}) => this.addProfile(name, browser));

    ipcMain.handle('farm:update-profile', (e, { profileId, patch }) =>
      this.updateProfile(profileId, patch)
    );

    ipcMain.handle('farm:delete-profile', (e, profileId) =>
      this.deleteProfile(profileId)
    );

    ipcMain.handle('farm:open-login-browser', async (e, { profileId, platform }) =>
      this.openLoginBrowser(profileId, platform)
    );

    ipcMain.handle('farm:check-proxy', async (e, profileId) =>
      this.checkProxy(profileId)
    );

    ipcMain.handle('farm:run', async (e, config) => {
      try {
        this.runFarm(config).catch(err => {
          console.error('[Farm IPC] runFarm error:', err);
        });
        return { success: true };
      } catch (err) {
        return { success: false, error: err.message };
      }
    });

    ipcMain.handle('farm:stop', () => {
      this.stopFarm();
      return { success: true };
    });

    ipcMain.handle('farm:backup', () => this.backupProfiles());

    ipcMain.handle('farm:restore', (e, data) => this.restoreProfiles(data));

    console.log('[BrowserFarmService] IPC handlers registered.');
  }
}

module.exports = BrowserFarmService;
