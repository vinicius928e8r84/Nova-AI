'use strict';

const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const { completarEspecificacoes, tamanhoDaJanela, proximoNumeroDePerfil, perfilPadrao, perfilAdicionado } = require('./farm-perfil');
const { executavelDoNavegador } = require('./farm-navegadores');
const si = require('systeminformation');
const { scriptDeDisfarce } = require('./farm-disfarce');
const { verificarProxy, consultarGeoOtimo } = require('./farm-rede');
const { abrirLogin } = require('./farm-login');
const { pedidoDaCorrida, rodarCorrida } = require('./farm-corrida');
const { rodarPerfil } = require('./farm-passagem');

const STATUS_DE_FIM_DE_CORRIDA = ['success', 'error'];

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

  openLoginBrowser(profileId, platform) {
    return abrirLogin(this, profileId, platform);
  }

  checkProxy(profileId) {
    return verificarProxy(this.profiles.find(p => p.id === profileId));
  }

  corridaInterrompida(runId) {
    return this.shouldStop || this.currentRunId !== runId;
  }

  async runFarm(pedido) {
    return rodarCorrida(this, pedidoDaCorrida(pedido));
  }

  _runSingleProfile(perfil, pedido, runId) {
    return rodarPerfil(this, perfil, pedido, runId);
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

  getOptimalGeoDetails(profile) {
    return consultarGeoOtimo(profile);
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
    const perfil = this.profiles.find(p => p.id === profileId);
    if (perfil) this._gravarOStatus(perfil, status);
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('farm:profile-update', {
        profileId,
        status,
        lastRun: STATUS_DE_FIM_DE_CORRIDA.includes(status) ? new Date().toLocaleString() : undefined,
        email: perfil?.email,
      });
    }
  }

  _gravarOStatus(perfil, status) {
    perfil.status = status;
    if (STATUS_DE_FIM_DE_CORRIDA.includes(status)) perfil.lastRun = new Date().toLocaleString();
    this._saveProfiles();
  }

  _avisarAJanela(canal, dados) {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) this.mainWindow.webContents.send(canal, dados);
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
