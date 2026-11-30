'use strict';

const { spawn } = require('child_process');
const toolPaths = require('./tool-paths');
const path  = require('path');
const fs    = require('fs');
const os    = require('os');
const { encerrarChrome } = require('./global-spoof-abertura');
const { ligarCdp, pararVigiaDeEmail, fecharCdp } = require('./global-spoof-cdp');
const { caminhoDosPerfis, ehNomeLivre, criarPerfilDeNomeLivre, carregarPerfilSalvo, criarPerfilTemporario, listarPerfis } = require('./global-spoof-perfil');
const { resolverIdentidade, lerProxy, ehCelular, tamanhoDaJanela, tamanhoDaCamera } = require('./global-spoof-identidade');
const { gerarY4M, converterClipe } = require('./global-spoof-y4m');
const { prepararProxyDoChrome, fecharRepasseDoProxy } = require('./global-spoof-proxy');
const { valoresDoDisfarce, montarScriptDaPagina, gravarExtensao } = require('./global-spoof-pagina');
const {
    limparChromesOrfaos, acharNavegador, prepararPastaDoPerfil, argumentosBasicosDoChrome, argumentosDoPerfil,
    iniciarAudioFalso, portaDeDepuracao, abrirChrome,
} = require('./global-spoof-chrome');

function resolverPerfilDaAbertura(servico, settings) {
    const device    = settings.device || { id: 'desktop', ua: '', res: '1920,1080', dpr: 1 };
    const targetUrl = (settings.url || '').trim();
    let profileName = settings.profile || 'Default';
    const pPath = caminhoDosPerfis(servico.app);
    if (ehNomeLivre(profileName)) profileName = criarPerfilDeNomeLivre(servico, profileName, device, settings);

    const perfilSalvo = carregarPerfilSalvo(servico.app, profileName);
    if (perfilSalvo && perfilSalvo.ua) device.ua = perfilSalvo.ua;
    const activeProfile = perfilSalvo || criarPerfilTemporario(device);
    return { device, targetUrl, profileName, pPath, activeProfile };
}

async function montarAbertura(servico, contexto) {
    const { settings, device, activeProfile, proxy, janela, camera, identidade, isMobile, profileDir } = contexto;
    const argumentosDoAudio = await iniciarAudioFalso(servico, settings.audioPath);
    const chromeArgs = [
        ...argumentosBasicosDoChrome(servico.y4mPath, profileDir, janela),
        ...argumentosDoPerfil(activeProfile, device.ua, proxy.servidor),
        'about:blank',
        ...argumentosDoAudio,
    ];

    const script = montarScriptDaPagina(valoresDoDisfarce({ perfil: activeProfile, device, celular: isMobile, identidade, camera }));
    const extDir = gravarExtensao(servico.tempDir, script);
    chromeArgs.push(`--load-extension=${extDir}`);
    chromeArgs.push(`--disable-extensions-except=${extDir}`);

    const debugPort = portaDeDepuracao();
    chromeArgs.push(`--remote-debugging-port=${debugPort}`);
    return { chromeArgs, script, debugPort };
}

class GlobalSpoofService {
    constructor(mainWindow, app, browserFarmService) {
        this.mainWindow = mainWindow;
        this.app        = app;
        this.browserFarmService = browserFarmService;

        this.ffmpegPath     = toolPaths.ffmpeg() || 'ffmpeg';
        this.tempDir        = path.join(os.tmpdir(), 'nova_webcam_hijack');
        this.y4mPath        = path.join(this.tempDir, 'fake_cam.y4m');

        this.isHijacking    = false;
        this.activeMode     = null;
        this.activeDeviceName = null;
        this.chromePid      = null;
        this.chromeProcess  = null;
        this.ffmpegProcess  = null;
        this.ffplayProcess  = null;

        this.registrySpoofed     = false;
        this.isInstallingDriver  = false;

        this.currentDevice   = null;
        this.currentRegional = null;
        this.activeSessions  = new Set();
        this.cdpClient       = null;
        this.repasseDoProxy  = null;

        if (!fs.existsSync(this.tempDir)) fs.mkdirSync(this.tempDir, { recursive: true });

        console.log('[GlobalSpoof] v4.0 — Native Y4M Hijack Engine initialized.');
    }

    async detectDriver() {
        const chromePath = this._findChrome();
        if (!chromePath) {
            return { mode: 'none', deviceName: null, vcamExePath: null };
        }
        return {
            mode: 'chrome-y4m',
            deviceName: 'Chrome Y4M Injector',
            vcamExePath: chromePath,
        };
    }

    async startHijack(buffer, settings = {}) {
        if (this.isHijacking) {
            return { success: false, error: 'Already hijacking.' };
        }

        limparChromesOrfaos();

        const { device, targetUrl, profileName, pPath, activeProfile } = resolverPerfilDaAbertura(this, settings);

        const browserChoice = activeProfile.browser || 'chrome';
        const chromePath = this._findChrome(browserChoice);
        if (!chromePath) {
            return {
                success: false,
                error: `${browserChoice.toUpperCase()} Browser not found. Please install it or check your browsers folder.`,
                noDriver: true,
            };
        }

        const isMobile = ehCelular(activeProfile);

        const profileDir = prepararPastaDoPerfil(this.app, profileName);

        const regional    = settings.regional || {};
        this.currentDevice   = device;
        this.currentRegional = regional;

        const identidade = await resolverIdentidade(regional, activeProfile, this.browserFarmService);

        const janela = tamanhoDaJanela(activeProfile);
        const camera = tamanhoDaCamera(activeProfile, janela);

        const falhaDoClipe = await converterClipe(this, buffer, settings.rotate || 0, camera);
        if (falhaDoClipe) return falhaDoClipe;

        const { proxy, falha: falhaDoProxy } = await prepararProxyDoChrome(this, lerProxy(activeProfile.proxy));
        if (falhaDoProxy) return falhaDoProxy;

        const { chromeArgs, script, debugPort } = await montarAbertura(this, { settings, device, activeProfile, proxy, janela, camera, identidade, isMobile, profileDir });

        abrirChrome(this, chromePath, chromeArgs);

        ligarCdp(this, debugPort, {
            perfil: { id: profileName, arquivo: pPath },
            proxy,
            aparelho: { device, celular: isMobile },
            identidade,
            script,
            urlPedida: targetUrl,
        });

        this.isHijacking      = true;
        this.activeMode       = 'chrome-y4m';
        this.activeDeviceName = 'Chrome Y4M Injector';

        this._emitStatus();
        console.log(`[GlobalSpoof] Chrome launched PID=${this.chromePid}`);

        return {
            success: true,
            mode: 'chrome-y4m',
            deviceName: 'Chrome Y4M Injector',
            message: 'Chrome alterado aberto! A câmera agora usa o vídeo Y4M como fonte nativa.',
        };
    }

    async stopHijack() {
        if (!this.isHijacking) {
            return { success: true, message: 'Não ativo.' };
        }

        console.log('[GlobalSpoof] Stopping Chrome Y4M Hijack...');

        pararVigiaDeEmail(this);

        if (this.chromePid) {
            try {
                encerrarChrome(spawn, this.chromePid);
            } catch (_) {}
            this.chromePid     = null;
            this.chromeProcess = null;
        }

        if (this.ffplayProcess) {
            try {
                this.ffplayProcess.kill();
                console.log('[GlobalSpoof] Local audio playback stopped.');
            } catch (_) {}
            this.ffplayProcess = null;
        }

        fecharCdp(this);
        fecharRepasseDoProxy(this);

        try {
            if (fs.existsSync(this.y4mPath)) fs.unlinkSync(this.y4mPath);
        } catch (_) {}

        this.activeSessions.clear();
        this.isHijacking      = false;
        this.activeMode       = null;
        this.activeDeviceName = null;

        this._emitStatus();
        return { success: true, message: 'Sequestro Y4M do Chrome parado. Arquivo Y4M excluído.' };
    }

    listProfiles() {
        return listarPerfis(this.app);
    }

    _generateY4M(inputPath, rotateDeg = 0, deviceRes = '1080,1920') {
        return gerarY4M(this, inputPath, rotateDeg);
    }

    _findChrome(browserChoice = 'chrome') {
        return acharNavegador(this, browserChoice);
    }

    async spoofRegistryName() {
        return { success: true, message: 'Falsificação de registro não necessária no modo Y4M do Chrome.' };
    }

    async revertRegistryName() { }
    async installOBSVirtualCam() {
        return { success: false, message: 'Driver OBS não necessário. Usando modo Y4M do Chrome.' };
    }

    async broadcastTransform(zoom, rotate, mirror) {
    }

    async updateRegional(regional) {
        this.currentRegional = regional;
        return { success: true };
    }

    writeChunk(buffer) {
    }

    _emitStatus() {
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
            this.mainWindow.webContents.send('virtual-cam:status', {
                isActive:     this.isHijacking,
                mode:         this.activeMode,
                deviceName:   this.activeDeviceName,
                pid:          this.chromePid,
            });
        }
    }

    _emitInstallStatus(phase, message, progress) {
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
            this.mainWindow.webContents.send('virtual-cam:install-progress', {
                phase, message, progress,
            });
        }
    }

    _sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

    getStatus() {
        return {
            isActive:           this.isHijacking,
            mode:               this.activeMode,
            deviceName:         this.activeDeviceName,
            pid:                this.chromePid,
            isInstallingDriver: this.isInstallingDriver,
        };
    }
}

module.exports = GlobalSpoofService;
