const { exec } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const net = require('net');
const { caminhoDoAdb, caminhoDoScrcpy } = require('./android-caminhos');
const { listarAparelhosAdb } = require('./android-adb');
const { conectarWifi, parearPorCodigo, recusarPareamentoPorFio, parearPorFioParaWifi, varrerEConectar } = require('./android-conexao');
const { abrirEspelhoDoAndroid, fecharEspelhoDoAndroid, alternarAjusteDoAndroid, controlarAppDoAndroid } = require('./android-controle');
const { automatizarChromeDoAndroid } = require('./android-navegador');
const { consultarCameraDoAndroid, instalarCameraDoAndroid, iniciarCameraDoAndroid, pararCameraDoAndroid } = require('./android-camera');
const { iniciarTransmissaoMjpeg, enviarQuadroMjpeg, pararTransmissaoMjpeg } = require('./android-mjpeg');
const { injetarFrida, conferirCelularNoAdb, iniciarProcessoDoFrida } = require('./android-frida');
const { lerBancoDoSpoofer, listarModelosPorMarca, gerarImei, gerarHex, gerarMac, gerarSerial, gerarAndroidId, gerarGaid } = require('./android-identidade');
const { aplicarPerfilDeSpoof, gerarPerfilAleatorio, aplicarDoisImeis } = require('./android-spoof');
const { reiniciarOCelular, desfazerOSpoof, lerIdDoGsf, conferirOPerfilAplicado } = require('./android-spoof-manutencao');
const { executarNoIphone, lerFusoDoIphone, argumentosDoScp, copiarComScp, executarIdeviceinstaller } = require('./iphone-comando');
const { rodarNovaproxy, traduzirErroDoNovaproxy, definirProxyDoIphone, limparProxyDoIphone, lerProxyDoIphone, conferirProxyDoIphone } = require('./iphone-proxy');
const {
    listarModelosDoIphone, aplicarModeloDoIphone, limparModeloDoIphone, lerModeloDoIphone, listarIphones, iphonePreparado,
    abrirConsoleDoIphone, fecharConsoleDoIphone, controlarAppDoIphone, abrirEnderecoNoIphone, alternarAjusteDoIphone,
} = require('./iphone-controle');
const {
    localizarPelaSaidaDoProxy, montarImagemDeDesenvolvedor, rodarIdevicesetlocation, aplicarGpsNoIphone, removerGpsDoIphone,
    acrescentarAvisoDePais, definirLocalizacaoFalsa, pararLocalizacaoFalsa,
} = require('./celular-gps');
const {
    lerEstadoDoAjudanteDeFuso, ajudanteDeFusoInstalado, montarPlistDeIdioma, lerIdiomaDoAparelho, enviarComandoAoAjudanteDeFuso,
    esperarEstadoDoAjudanteDeFuso, aplicarFusoNoIphone, reverterFusoDoIphone,
} = require('./iphone-fuso');

class PhysicalMobileService {
    constructor(mainWindow, app) {
        this.mainWindow = mainWindow;
        this.app = app;
        
        this.baseDir = path.join(app ? app.getPath('userData') : process.cwd(), 'physical_mobile');
        this._adbPath = null;
        this._scrcpyPath = null;
        this.isProvisioning = false;
        
        this.runningStreams = new Map();

        if (!fs.existsSync(this.baseDir)) fs.mkdirSync(this.baseDir, { recursive: true });
        try { require('./iphone-ssh').migrateLegacy(); } catch (e) { console.error('[iPhone SSH] migração:', e.message); }

        this.resolveAdbPath();
        this.resolveScrcpyPath();

        if (process.env.NOVA_SMOKE_TEST !== '1') setTimeout(() => this.ensureTools(false), 2000);
    }

    get adbPath() {
        return this.resolveAdbPath();
    }
    set adbPath(val) {
        this._adbPath = val;
    }

    get scrcpyPath() {
        return this.resolveScrcpyPath();
    }
    set scrcpyPath(val) {
        this._scrcpyPath = val;
    }

    resolveAdbPath() {
        const { caminho, lembrar } = caminhoDoAdb(this.baseDir, this._adbPath);
        if (lembrar) this._adbPath = caminho;
        return caminho;
    }

    resolveScrcpyPath() {
        const { caminho, lembrar } = caminhoDoScrcpy(this.baseDir, this._scrcpyPath);
        if (lembrar) this._scrcpyPath = caminho;
        return caminho;
    }

    sendToFrontend(event, data) {
        if (!this.mainWindow || this.mainWindow.isDestroyed()) return;
        try {
            this.mainWindow.webContents.send(event, data);
        } catch (error) {
            console.error('[PhysicalMobile] IPC Send error:', error);
        }
    }

    async ensureTools(force = false) {
        return require('./android-tools').ensureForService(this, force);
    }

    async getConnectedDevices() {
        const adbDevices = await listarAparelhosAdb(this.adbPath);
        const iosDevices = await this.getIosDevices();
        return adbDevices.concat(iosDevices);
    }

    iosSsh(command) {
        return executarNoIphone(command);
    }

    async iosDeviceTimeZone() {
        return lerFusoDoIphone(this);
    }

    iosProxyRun(args, timeoutMs) {
        return rodarNovaproxy(args, timeoutMs);
    }

    iosProxyError(raw) {
        return traduzirErroDoNovaproxy(raw);
    }

    async iosProxySet(deviceId, proxy) {
        return definirProxyDoIphone(deviceId, proxy);
    }

    async iosProxyClear(deviceId) {
        return limparProxyDoIphone(deviceId);
    }

    async iosProxyStatus(deviceId) {
        return lerProxyDoIphone(deviceId);
    }

    async iosProxyCheck(deviceId) {
        return conferirProxyDoIphone(deviceId);
    }

    getIosModels() {
        return listarModelosDoIphone();
    }

    async applyIOSModel(deviceId, productType) {
        return aplicarModeloDoIphone(this, deviceId, productType);
    }

    async clearIOSModel(deviceId) {
        return limparModeloDoIphone(this, deviceId);
    }

    async getIOSModel(deviceId) {
        return lerModeloDoIphone(this, deviceId);
    }

    iosRun(args) {
        return executarIdeviceinstaller(args);
    }

    async getIosDevices() {
        return listarIphones();
    }

    iosPrepared(udid) {
        return iphonePreparado(this.baseDir, udid);
    }

    async iosStartStream(deviceId) {
        return abrirConsoleDoIphone(this, deviceId);
    }

    async iosStopStream(deviceId) {
        return fecharConsoleDoIphone(this, deviceId);
    }

    async iosControlApp(deviceId, packageName, action) {
        return controlarAppDoIphone(this, packageName, action);
    }

    async iosAutomateBrowser(deviceId, url, searchText) {
        return abrirEnderecoNoIphone(this, url, searchText);
    }

    async getStatus() {
        const adbExists = fs.existsSync(this.adbPath);
        const scrcpyExists = fs.existsSync(this.scrcpyPath);
        const devices = await this.getConnectedDevices();

        return {
            needsSetup: !adbExists || !scrcpyExists,
            adbPath: this.adbPath,
            scrcpyPath: this.scrcpyPath,
            devices: devices.map(d => {
                const isIos = String(d.id).startsWith('ios-');
                return {
                    ...d,
                    streaming: this.runningStreams.has(d.id) || (isIos && this.iosPrepared(String(d.id).slice(4)))
                };
            })
        };
    }

    async restartAdbServer() {
        const adb = this.adbPath;
        if (!fs.existsSync(adb)) return { success: false, error: 'ADB not found.' };

        return new Promise((resolve) => {
            exec(`"${adb}" kill-server`, () => {
                setTimeout(() => {
                    exec(`"${adb}" start-server`, (startErr) => {
                        if (startErr) {
                            resolve({ success: false, error: startErr.message });
                        } else {
                            resolve({ success: true, message: 'Servidor ADB reiniciado com sucesso.' });
                        }
                    });
                }, 600);
            });
        });
    }

    async autoPairUsbToWireless(deviceId) {
        const recusa = recusarPareamentoPorFio(deviceId);
        if (recusa) return recusa;
        const adb = this.adbPath;
        if (!fs.existsSync(adb)) return { success: false, error: 'ADB não encontrado.' };
        return parearPorFioParaWifi(adb, deviceId);
    }

    async scanWifiDevices() {
        const adb = this.adbPath;
        if (!fs.existsSync(adb)) return { success: false, error: 'ADB not found.' };
        const { discoveredIps, connectedCount } = await varrerEConectar(adb);
        const connectedDevices = await this.getConnectedDevices();
        return { success: true, discoveredIps, connectedCount, devices: connectedDevices };
    }

    async pairWirelessDevice(ip, port, pairingCode) {
        const adb = this.adbPath;
        if (!fs.existsSync(adb)) return { success: false, error: 'ADB not found.' };
        return parearPorCodigo(adb, ip, port, pairingCode);
    }

    async connectWifi(ipAddress) {
        const adb = this.adbPath;
        if (!fs.existsSync(adb)) {
            return { success: false, error: 'ADB tools missing.' };
        }
        return conectarWifi(adb, ipAddress);
    }

    async disconnectDevice(deviceId) {
        if (String(deviceId).startsWith('ios-')) return { success: false, error: 'iPhone é conexão USB — desconecte o cabo para desconectar.' };
        const adb = this.adbPath;
        if (!fs.existsSync(adb)) return { success: false };

        return new Promise((resolve) => {
            exec(`"${adb}" disconnect ${deviceId}`, (err, stdout) => {
                console.log(`[PhysicalMobile] Disconnected device ${deviceId}`);
                resolve({ success: true });
            });
        });
    }

    async startStream(deviceId) {
        if (String(deviceId).startsWith('ios-')) return this.iosStartStream(deviceId);
        return abrirEspelhoDoAndroid(this, deviceId);
    }

    async stopStream(deviceId) {
        if (String(deviceId).startsWith('ios-')) return this.iosStopStream(deviceId);
        return fecharEspelhoDoAndroid(this, deviceId);
    }

    async iosToggleSetting(deviceId, setting, enable) {
        return alternarAjusteDoIphone(this, setting, enable);
    }

    async toggleSetting(deviceId, setting, enable) {
        if (String(deviceId).startsWith('ios-')) return this.iosToggleSetting(deviceId, setting, enable);
        return alternarAjusteDoAndroid(this, deviceId, setting, enable);
    }

    async controlApp(deviceId, packageName, action) {
        if (String(deviceId).startsWith('ios-')) return this.iosControlApp(deviceId, packageName, action);
        return controlarAppDoAndroid(this, deviceId, packageName, action);
    }

    async automateBrowser(deviceId, url, searchText) {
        if (String(deviceId).startsWith('ios-')) return this.iosAutomateBrowser(deviceId, url, searchText);
        return automatizarChromeDoAndroid(this, deviceId, url, searchText);
    }

    getSpooferDatabase() {
        return lerBancoDoSpoofer();
    }

    getSpooferModels() {
        return listarModelosPorMarca(this.getSpooferDatabase());
    }

    generateIMEI(prefix) {
        return gerarImei(prefix);
    }

    randomHex(length) {
        return gerarHex(length);
    }

    generateMAC() {
        return gerarMac();
    }

    generateSerial(prefix) {
        return gerarSerial(prefix);
    }

    generateAndroidId() {
        return gerarAndroidId();
    }

    generateGAID() {
        return gerarGaid();
    }

    adbRootExec(deviceId, shellCmd) {
        return new Promise((resolve) => {
            const cmd = `"${this.adbPath}" -s ${deviceId} shell su -c "${shellCmd}"`;
            exec(cmd, { timeout: 10000 }, (err, stdout, stderr) => {
                if (err) {
                    const fallback = `"${this.adbPath}" -s ${deviceId} shell ${shellCmd}`;
                    exec(fallback, { timeout: 10000 }, (fbErr, fbOut) => {
                        resolve({ success: !fbErr, output: fbOut });
                    });
                } else {
                    resolve({ success: true, output: stdout });
                }
            });
        });
    }

    adbPush(deviceId, localPath, remotePath) {
        return new Promise((resolve) => {
            exec(`"${this.adbPath}" -s ${deviceId} push "${localPath}" ${remotePath}`, (err) => {
                resolve({ success: !err });
            });
        });
    }

    async applySpoofProfile(deviceId, brandName, modelKey, customImei = null) {
        return aplicarPerfilDeSpoof(this, deviceId, { marca: brandName, modelo: modelKey, imeiEscolhido: customImei });
    }

    async getGSFAndroidId(deviceId) {
        return lerIdDoGsf(this, deviceId);
    }

    async geoFromProxy(deviceId, proxy) {
        return localizarPelaSaidaDoProxy(this, deviceId, proxy);
    }

    idevicesetlocationPath() {
        return require('./tool-paths').gpsTool('idevicesetlocation');
    }

    pymobiledevice3Path() {
        return require('./tool-paths').gpsTool('pymobiledevice3');
    }

    mountDeveloperImage(udid) {
        return montarImagemDeDesenvolvedor(this, udid);
    }

    runIdevicesetlocation(udid, args, timeout) {
        return rodarIdevicesetlocation(this, udid, args, timeout);
    }

    async iosSetLocation(deviceId, latitude, longitude, paisDaSaida) {
        const resposta = await aplicarGpsNoIphone(this, deviceId, latitude, longitude);
        return acrescentarAvisoDePais(resposta, { latitude, longitude }, paisDaSaida);
    }

    async iosStopLocation(deviceId) {
        return removerGpsDoIphone(this, deviceId);
    }

    iosLocaleStatus() {
        return lerEstadoDoAjudanteDeFuso(this);
    }

    async iosLocaleHelperReady() {
        return ajudanteDeFusoInstalado(this);
    }

    iosScp(args) {
        return copiarComScp(args);
    }

    iosScpBase(remote, local, direction) {
        return argumentosDoScp(remote, local, direction);
    }

    async iosBuildLocalePlist(language, locale) {
        return montarPlistDeIdioma(this, language, locale);
    }

    async iosSendLocaleCommand(fields) {
        return enviarComandoAoAjudanteDeFuso(this, fields);
    }

    async iosWaitLocaleStatus(timeoutMs) {
        return esperarEstadoDoAjudanteDeFuso(this, timeoutMs);
    }

    async iosPlistLanguage() {
        return lerIdiomaDoAparelho(this);
    }

    async iosApplyLocale(deviceId, timezone) {
        return aplicarFusoNoIphone(this, deviceId, timezone);
    }

    async iosRevertLocale(deviceId) {
        return reverterFusoDoIphone(this, deviceId);
    }

    async setSpoofLocation(deviceId, latitude, longitude, paisDaSaida) {
        return definirLocalizacaoFalsa(this, deviceId, { latitude, longitude, paisDaSaida });
    }

    async stopFakeGPS(deviceId) {
        return pararLocalizacaoFalsa(this, deviceId);
    }

    async rebootDevice(deviceId, mode = 'soft') {
        return reiniciarOCelular(this, deviceId, mode);
    }

    async resetSpoof(deviceId) {
        return desfazerOSpoof(this, deviceId);
    }

    async applyDualIMEI(deviceId, imei1, imei2) {
        return aplicarDoisImeis(this, deviceId, imei1, imei2);
    }

    async generateRandomProfile(deviceId, preferredBrand = null) {
        return gerarPerfilAleatorio(this, deviceId, preferredBrand);
    }

    async verifyAppliedProfile(deviceId) {
        return conferirOPerfilAplicado(this, deviceId);
    }

    iosCamera() {
        if (!this._iosCamera) this._iosCamera = new (require('./ios-camera'))(this);
        return this._iosCamera;
    }

    async getCamSpoofStatus(deviceId) {
        if (String(deviceId).startsWith('ios-')) return this.iosCamera().status();
        return consultarCameraDoAndroid(this, deviceId);
    }

    async installCamSpoofer(deviceId) {
        if (String(deviceId).startsWith('ios-')) return this.iosCamera().install();
        return instalarCameraDoAndroid(this, deviceId);
    }

    async startCamSpoof(deviceId, videoPath) {
        if (String(deviceId).startsWith('ios-')) return this.iosCamera().startCamSpoof(videoPath);
        return iniciarCameraDoAndroid(this, deviceId, videoPath);
    }

    async stopCamSpoof(deviceId) {
        if (String(deviceId).startsWith('ios-')) return this.iosCamera().stopCamSpoof();
        return pararCameraDoAndroid(this, deviceId);
    }

    async startLiveStream(deviceId, port = 8899) {
        if (String(deviceId).startsWith('ios-')) return this.iosCamera().start();
        return iniciarTransmissaoMjpeg(this, deviceId, port);
    }

    pushLiveFrame(base64jpeg) {
        if (this._iosCamera && this._iosCamera.server) this._iosCamera.pushFrame(base64jpeg);
        enviarQuadroMjpeg(this, base64jpeg);
    }

    async stopLiveStream(deviceId) {
        if (String(deviceId).startsWith('ios-')) return this.iosCamera().stop();
        return pararTransmissaoMjpeg(this, deviceId);
    }

    async fridaInject(deviceId, appName) {
        return injetarFrida(this, deviceId, appName);
    }

    faltaDoCelularAndroid(adb, deviceId) {
        return conferirCelularNoAdb(adb, deviceId);
    }

    iniciarFrida(argumentos) {
        return iniciarProcessoDoFrida(argumentos);
    }
}

module.exports = PhysicalMobileService;




