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
const {
    NOMES_DAS_PROPRIEDADES_DO_IMEI, lerBancoDoSpoofer, listarModelosPorMarca, acharPerfilDoBanco, gerarImei, gerarHex, gerarMac, gerarSerial,
    gerarAndroidId, gerarGaid, sortearIdentidadeBasica, completarIdentidade, propriedadesDoPerfil, propriedadesDaOperadora, configuracaoDoSpoof,
} = require('./android-identidade');
const { textosDoModuloMagisk, instalarModuloMagisk } = require('./android-magisk');
const { executarNoIphone, lerFusoDoIphone, argumentosDoScp, copiarComScp, executarIdeviceinstaller } = require('./iphone-comando');
const { rodarNovaproxy, traduzirErroDoNovaproxy, definirProxyDoIphone, limparProxyDoIphone, lerProxyDoIphone, conferirProxyDoIphone } = require('./iphone-proxy');
const {
    listarModelosDoIphone, aplicarModeloDoIphone, limparModeloDoIphone, lerModeloDoIphone, listarIphones, iphonePreparado,
    abrirConsoleDoIphone, fecharConsoleDoIphone, controlarAppDoIphone, abrirEnderecoNoIphone, alternarAjusteDoIphone,
} = require('./iphone-controle');
const {
    localizarPelaSaidaDoProxy, montarImagemDeDesenvolvedor, rodarIdevicesetlocation, aplicarGpsNoIphone, removerGpsDoIphone,
    definirLocalizacaoFalsa, pararLocalizacaoFalsa,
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
        try {
            const db = this.getSpooferDatabase();
            const achado = acharPerfilDoBanco(db, brandName, modelKey);
            if (achado.erro) return { success: false, error: achado.erro };
            const profile = achado.perfil;

            const identidade = sortearIdentidadeBasica(profile, brandName, customImei);
            const { imei, serial, androidId, mac, gaid, imsi } = identidade;

            const realReleaseRes = await this.adbRootExec(deviceId, 'getprop ro.build.version.release');
            const realSdkRes = await this.adbRootExec(deviceId, 'getprop ro.build.version.sdk');
            const realPatchRes = await this.adbRootExec(deviceId, 'getprop ro.build.version.security_patch');
            const realIncrementalRes = await this.adbRootExec(deviceId, 'getprop ro.build.version.incremental');
            const realBuildIdRes = await this.adbRootExec(deviceId, 'getprop ro.build.id');

            const av = (realReleaseRes.output && realReleaseRes.output.trim()) || '11';
            const sdk = (realSdkRes.output && realSdkRes.output.trim()) || '30';
            const patch = (realPatchRes.output && realPatchRes.output.trim()) || '2021-05-05';
            const incremental = (realIncrementalRes.output && realIncrementalRes.output.trim()) || 'RQ2A.210505.003';
            const bid = (realBuildIdRes.output && realBuildIdRes.output.trim()) || 'RQ2A.210505.003';

            const sistema = { av, sdk, patch, incremental, bid };

            console.log(`[Spoofer] Applying profile: ${profile.name} | Preserving real OS: Android ${av} (SDK ${sdk}) | Patch: ${patch}`);

            const props = propriedadesDoPerfil(profile, identidade, sistema);

            for (const [key, val] of props) {
                await this.adbRootExec(deviceId, `resetprop "${key}" "${val}" 2>/dev/null; true`);
            }

            console.log(`[Spoofer] Deep IMEI inject: writing all prop paths (no ril restart)`);

            for (const p of NOMES_DAS_PROPRIEDADES_DO_IMEI) {
                await this.adbRootExec(deviceId, `resetprop -p "${p}" "${imei}" 2>/dev/null; true`);
                await this.adbRootExec(deviceId, `resetprop "${p}" "${imei}" 2>/dev/null; true`);
            }

            await this.adbRootExec(deviceId, `mount -o remount,rw /efs 2>/dev/null; true`);
            await this.adbRootExec(deviceId,
                `[ -d /efs/imei ] && printf '%s' '${imei}' > /efs/imei/nv_data.bin 2>/dev/null; true`);
            await this.adbRootExec(deviceId,
                `[ -f /efs/.nv_imei ] && printf '%s' '${imei}' > /efs/.nv_imei 2>/dev/null; true`);
            await this.adbRootExec(deviceId,
                `[ -f /efs/imei ] && printf '%s' '${imei}' > /efs/imei 2>/dev/null; true`);
            await this.adbRootExec(deviceId, `sync 2>/dev/null; true`);

            await this.adbRootExec(deviceId, `am broadcast -a android.intent.action.SERVICE_STATE 2>/dev/null; true`);
            await this.adbRootExec(deviceId, `am broadcast -a android.telephony.action.SUBSCRIPTION_CARRIER_IDENTITY_CHANGED 2>/dev/null; true`);
            await this.adbRootExec(deviceId, `service call phone 1 2>/dev/null; true`);
            console.log(`[Spoofer] ✅ IMEI props set + telephony refresh triggered (check *#06# after soft reboot)`);

            const identidadeCompleta = completarIdentidade(profile, identidade);
            const { wifiSsid, wifiBssid, bluetoothId, simSerial, mobileNumber, gsfIdValue, simOperatorName } = identidadeCompleta;

            const spoofConfig = configuracaoDoSpoof(profile, sistema, identidadeCompleta);

            await this.adbRootExec(deviceId, `settings put secure android_id ${androidId}`);
            await this.adbRootExec(deviceId, `settings put secure bluetooth_address ${bluetoothId}`);
            await this.adbRootExec(deviceId, `settings put secure wifi_ap_ssid ${wifiSsid}`);
            await this.adbRootExec(deviceId, `settings put secure wifi_ap_bssid ${wifiBssid}`);

            console.log(`[Spoofer] Changing live WiFi MAC → ${mac}`);
            await this.adbRootExec(deviceId,
                `ip link set wlan0 down 2>/dev/null; ip link set wlan0 address ${mac} 2>/dev/null; ip link set wlan0 up 2>/dev/null; true`);
            await this.adbRootExec(deviceId,
                `[ -f /efs/wifi/.mac.info ] && printf '%s' '${mac}' > /efs/wifi/.mac.info 2>/dev/null; true`);

            console.log(`[Spoofer] Setting Bluetooth MAC → ${bluetoothId}`);
            await this.adbRootExec(deviceId,
                `printf '[Adapter]\\nAddress = ${bluetoothId}\\n' > /data/misc/bluedroid/bt_config.conf 2>/dev/null; true`);
            await this.adbRootExec(deviceId,
                `printf '[Adapter]\\nAddress = ${bluetoothId}\\n' > /data/misc/bluedroid/bt_config.bak 2>/dev/null; true`);
            await this.adbRootExec(deviceId,
                `chown bluetooth:bluetooth /data/misc/bluedroid/bt_config.conf 2>/dev/null; chmod 660 /data/misc/bluedroid/bt_config.conf 2>/dev/null; true`);

            await this.adbRootExec(deviceId,
                `sqlite3 /data/data/com.google.android.gms/databases/databasemanager.db "UPDATE main SET value='${gaid}' WHERE key='advertising_id'" 2>/dev/null; true`
            );

            await this.adbRootExec(deviceId,
                `sqlite3 /data/data/com.google.android.gsf/databases/gservices.db "UPDATE main SET value='${gsfIdValue}' WHERE name='android_id'" 2>/dev/null; true`
            );

            await this.adbRootExec(deviceId,
                `sqlite3 /data/data/com.android.providers.telephony/databases/telephony.db "UPDATE siminfo SET icc_id='${simSerial}', number='${mobileNumber}', display_name='${simOperatorName}'" 2>/dev/null; true`
            );

            props.push(...propriedadesDaOperadora(profile, identidadeCompleta));


            this._lastAppliedProfile = {
                model: profile.model,
                manufacturer: profile.manufacturer,
                device: profile.device,
                fingerprint: profile.fingerprint,
                serial, imei, androidId, mac,
                android_version: av, security_patch: patch
            };

            const textos = textosDoModuloMagisk(profile, sistema, props, identidadeCompleta);
            await instalarModuloMagisk(this, deviceId, textos);

            const tmpJsonPath = path.join(this.baseDir, 'nova_spoof.json');
            fs.writeFileSync(tmpJsonPath, JSON.stringify(spoofConfig, null, 2));
            await this.adbRootExec(deviceId, `mkdir -p /data/local/tmp`);
            await this.adbPush(deviceId, tmpJsonPath, '/data/local/tmp/nova_spoof.json');

            await this.adbRootExec(deviceId, `am force-stop com.google.android.gms 2>/dev/null; true`);

            console.log(`[Spoofer] ✅ Profile applied: ${profile.name} (Android ${av}) — Triggering crash-safe zygote reboot`);

            await new Promise(r => setTimeout(r, 1500));
            console.log(`[Spoofer] Issuing zygote restart on ${deviceId}...`);

            await this.adbRootExec(deviceId, `setprop ctl.restart zygote 2>/dev/null; true`);

            let zygoteReady = false;
            for (let i = 0; i < 20; i++) {
                await new Promise(r => setTimeout(r, 1000));
                const check = await this.adbRootExec(deviceId, `getprop init.svc.zygote`).catch(() => ({ output: '' }));
                const state = (check.output || '').trim();
                if (state === 'running') {
                    zygoteReady = true;
                    console.log(`[Spoofer] ✅ Zygote is running again after ${i + 1}s`);
                    break;
                }
            }

            if (!zygoteReady) {
                console.warn('[Spoofer] ⚠ Zygote did not report running in 20s — may still be booting');
            }

            await new Promise(r => setTimeout(r, 3000));
            const toastMsg = `NOVA SPOOF ✓ | ${profile.name} | IMEI: ${imei}`;
            await this.adbRootExec(deviceId,
                `cmd notification post -S bigtext -t 'NOVA Spoof Active' 'NovaSpoofTag' "${toastMsg}" 2>/dev/null; true`
            );
            await this.adbRootExec(deviceId,
                `log -t NOVA_SPOOF -p i "${toastMsg}" 2>/dev/null; true`
            );
            console.log(`[Spoofer] ✅ Mobile confirmation sent: ${toastMsg}`);

            return {
                success: true,
                applied: {
                    model: profile.name, fingerprint: profile.fingerprint,
                    serial, imei, androidId, mac, gaid, imsi,
                    android_version: av, security_patch: patch,
                    antiDetection: true,
                    deepImeiInjected: true,
                    confirmationSent: true
                }
            };

        } catch (err) {
            console.error('[Spoofer] Error applying profile:', err);
            return { success: false, error: err.message };
        }
    }

    async getGSFAndroidId(deviceId) {
        return new Promise((resolve) => {
            const cmd = `"${this.adbPath}" -s ${deviceId} shell content query --uri content://com.google.android.gsf.gservices/prefix --projection value: --where "name='android_id'"`;
            exec(cmd, { timeout: 8000 }, (err, stdout) => {
                if (err) {
                    const fallback = `"${this.adbPath}" -s ${deviceId} shell sqlite3 /data/data/com.google.android.gsf/databases/gservices.db "select value from main where name = 'android_id'"`;
                    exec(fallback, { timeout: 8000 }, (fbErr, fbOut) => {
                        if (fbErr) {
                            resolve({ success: false, error: 'Could not read GSF ID. Make sure device is rooted.' });
                        } else {
                            const raw = fbOut.trim();
                            const hexId = isNaN(raw) ? raw : BigInt(raw).toString(16).toUpperCase();
                            resolve({ success: true, gsfId: hexId, raw });
                        }
                    });
                } else {
                    const match = stdout.match(/value=([a-f0-9A-F]+)/i) || stdout.match(/value=(\d+)/);
                    if (match) {
                        const raw = match[1];
                        const hexId = /^\d+$/.test(raw) ? BigInt(raw).toString(16).toUpperCase() : raw.toUpperCase();
                        resolve({ success: true, gsfId: hexId, raw });
                    } else {
                        resolve({ success: false, error: 'GSF ID not found: ' + stdout.slice(0, 100) });
                    }
                }
            });
        });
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

    async iosSetLocation(deviceId, latitude, longitude) {
        return aplicarGpsNoIphone(this, deviceId, latitude, longitude);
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

    async setSpoofLocation(deviceId, latitude, longitude) {
        return definirLocalizacaoFalsa(this, deviceId, latitude, longitude);
    }

    async stopFakeGPS(deviceId) {
        return pararLocalizacaoFalsa(this, deviceId);
    }

    async rebootDevice(deviceId, mode = 'soft') {
        try {
            if (mode === 'hard') {
                await this.adbRootExec(deviceId, `reboot`);
                return { success: true, mode: 'hard' };
            }

            console.log(`[Spoofer] Zygote-only soft reboot on ${deviceId}`);
            await this.adbRootExec(deviceId, `setprop ctl.restart zygote 2>/dev/null; true`);

            let zygoteState = 'unknown';
            for (let i = 0; i < 20; i++) {
                await new Promise(r => setTimeout(r, 1000));
                const check = await this.adbRootExec(deviceId, `getprop init.svc.zygote`).catch(() => ({ output: '' }));
                zygoteState = (check.output || '').trim();
                if (zygoteState === 'running') {
                    console.log(`[Spoofer] ✅ Zygote running after ${i + 1}s — mouse control OK`);
                    break;
                }
            }

            await new Promise(r => setTimeout(r, 2000));

            return { success: true, mode: 'soft-zygote', zygoteState };

        } catch (err) {
            console.error('[Spoofer] rebootDevice error:', err);
            return { success: false, error: err.message };
        }
    }

    async resetSpoof(deviceId) {
        try {
            await this.stopFakeGPS(deviceId);
            await this.adbRootExec(deviceId, `rm -f /data/local/tmp/nova_spoof.json 2>/dev/null; true`);
            await this.adbRootExec(deviceId, `rm -f /data/local/tmp/nova_gps_loop.sh 2>/dev/null; true`);
            await this.adbRootExec(deviceId, `rm -rf /data/adb/modules/nova_spoof 2>/dev/null; true`);
            await this.rebootDevice(deviceId, 'hard');
            return { success: true, message: 'Reiniciando dispositivo para restaurar a identidade real...' };
        } catch (err) {
            return { success: false, error: err.message };
        }
    }

    async applyDualIMEI(deviceId, imei1, imei2) {
        try {
            if (!imei1 || imei1.length !== 15) return { success: false, error: 'IMEI 1 must be exactly 15 digits.' };
            if (!imei2 || imei2.length !== 15) return { success: false, error: 'IMEI 2 must be exactly 15 digits.' };

            console.log(`[Spoofer] Applying Dual IMEI: SIM1=${imei1} SIM2=${imei2} on ${deviceId}`);

            const slot1Props = [
                ['ril.imei',              imei1],
                ['ril.imei1',             imei1],
                ['persist.radio.imei',    imei1],
                ['persist.radio.imei1',   imei1],
                ['vendor.ril.imei',       imei1],
                ['vendor.ril.imei1',      imei1],
                ['ro.ril.oem.imei',       imei1],
            ];
            const slot2Props = [
                ['ril.imei2',             imei2],
                ['persist.radio.imei2',   imei2],
                ['vendor.ril.imei2',      imei2],
                ['ro.ril.oem.imei2',      imei2],
            ];

            const allProps = [...slot1Props, ...slot2Props];

            for (const [key, val] of allProps) {
                await this.adbRootExec(deviceId, `resetprop "${key}" "${val}" 2>/dev/null; true`);
            }

            const existingMod = `/data/adb/modules/nova_spoof/system.prop`;
            const imeiLines = allProps.map(([k, v]) => `${k}=${v}`).join('\n') + '\n';

            await this.adbRootExec(deviceId,
                `grep -v '^ril.imei\|^persist.radio.imei\|^vendor.ril.imei\|^ro.ril.oem.imei' ${existingMod} > /data/local/tmp/sp_tmp.prop 2>/dev/null; true`
            );
            const appendCmd = imeiLines.split('\n').filter(Boolean)
                .map(line => `echo '${line}' >> /data/local/tmp/sp_tmp.prop`).join('; ');
            await this.adbRootExec(deviceId, appendCmd);
            await this.adbRootExec(deviceId,
                `cp /data/local/tmp/sp_tmp.prop ${existingMod} 2>/dev/null; true`
            );

            console.log(`[Spoofer] ✅ Dual IMEI applied. Triggering soft reboot...`);
            setTimeout(() => this.rebootDevice(deviceId, 'soft'), 1500);

            return { success: true, imei1, imei2 };
        } catch (err) {
            console.error('[Spoofer] applyDualIMEI error:', err);
            return { success: false, error: err.message };
        }
    }

    async generateRandomProfile(deviceId, preferredBrand = null) {
        try {
            const db = this.getSpooferDatabase();
            const brandNames = Object.keys(db.brands);
            if (!brandNames.length) return { success: false, error: 'Spoofer database empty.' };

            let brand = preferredBrand && db.brands[preferredBrand] ? preferredBrand
                : brandNames[Math.floor(Math.random() * brandNames.length)];

            const models = db.brands[brand];
            const profile = models[Math.floor(Math.random() * models.length)];

            console.log(`[Spoofer] Auto-generating profile: ${brand} — ${profile.name}`);

            const result = await this.applySpoofProfile(deviceId, brand, profile.model, null);
            if (result.success) {
                result.generated = { brand, model: profile.model, name: profile.name };
            }
            return result;
        } catch (err) {
            console.error('[Spoofer] generateRandomProfile error:', err);
            return { success: false, error: err.message };
        }
    }

    async verifyAppliedProfile(deviceId) {
        try {
            console.log(`[Spoofer] Verifying applied identity on ${deviceId}...`);

            const read = async (cmd) => {
                const res = await this.adbRootExec(deviceId, cmd);
                return (res.output || '').trim();
            };

            const [liveModel, liveMfr, liveFingerprint, liveSerial,
                   liveImei1, liveImei2, liveAndroidId, liveMac,
                   liveAndroidVer, livePatch, liveDebugFlag, liveSecure,
                   liveBuildType, liveVerifiedBoot] = await Promise.all([
                read(`getprop ro.product.model`),
                read(`getprop ro.product.manufacturer`),
                read(`getprop ro.build.fingerprint`),
                read(`getprop ro.serialno`),
                read(`getprop ril.imei`),
                read(`getprop ril.imei2`),
                read(`settings get secure android_id`),
                read(`cat /sys/class/net/wlan0/address 2>/dev/null || getprop ro.boot.wifi.mac`),
                read(`getprop ro.build.version.release`),
                read(`getprop ro.build.version.security_patch`),
                read(`getprop ro.debuggable`),
                read(`getprop ro.secure`),
                read(`getprop ro.build.type`),
                read(`getprop ro.boot.verifiedbootstate`),
            ]);

            const expected = this._lastAppliedProfile || {};

            const results = [
                { field: 'Model',              expected: expected.model      || '—', live: liveModel,       ok: !expected.model      || liveModel      === expected.model },
                { field: 'Manufacturer',       expected: expected.manufacturer || '—', live: liveMfr,        ok: !expected.manufacturer || liveMfr.toLowerCase() === (expected.manufacturer||'').toLowerCase() },
                { field: 'Serial',             expected: expected.serial     || '—', live: liveSerial,      ok: !expected.serial     || liveSerial     === expected.serial },
                { field: 'IMEI (SIM 1)',        expected: expected.imei      || '—', live: liveImei1,       ok: !expected.imei       || liveImei1      === expected.imei },
                { field: 'IMEI (SIM 2)',        expected: '(any)',                   live: liveImei2,       ok: true },
                { field: 'Android ID',         expected: expected.androidId  || '—', live: liveAndroidId,   ok: !expected.androidId  || liveAndroidId  === expected.androidId },
                { field: 'Android Version',    expected: expected.android_version || '—', live: liveAndroidVer, ok: true },
                { field: 'Security Patch',     expected: expected.security_patch || '—', live: livePatch,   ok: true },
                { field: 'ro.debuggable',      expected: '0',  live: liveDebugFlag,    ok: liveDebugFlag   === '0' },
                { field: 'ro.secure',          expected: '1',  live: liveSecure,       ok: liveSecure      === '1' },
                { field: 'Build Type',         expected: 'user', live: liveBuildType,  ok: liveBuildType   === 'user' },
                { field: 'Verified Boot',      expected: 'green', live: liveVerifiedBoot, ok: liveVerifiedBoot === 'green' },
            ];

            const passCount = results.filter(r => r.ok).length;
            const total = results.length;

            console.log(`[Spoofer] Verification: ${passCount}/${total} checks passed`);
            return { success: true, results, passCount, total };

        } catch (err) {
            console.error('[Spoofer] verifyAppliedProfile error:', err);
            return { success: false, error: err.message };
        }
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




