'use strict';

const fs = require('fs');
const path = require('path');
const { app, ipcMain, dialog, shell, systemPreferences } = require('electron');
const cameraAcesso = require('./services/camera-acesso');

const MENSAGEM_JANELA_INDISPONIVEL = 'Janela do Nova indisponível.';
const MENSAGEM_SEM_IPHONE = 'Selecione um iPhone conectado.';
const MENSAGEM_CONTROLE_DO_IPHONE_NAO_INICIOU = 'O controle do iPhone não iniciou. Feche e reabra o Nova.';
const MENSAGEM_HOOK_ATIVADO = 'Hook de Hardware LSPosed Ativado!';
const TITULO_DA_ESCOLHA_DO_VIDEO_FALSO = 'Selecionar Vídeo ou Foto Falsa para Sequestro de Câmera Celular/PC';
const PREFIXO_DO_IPHONE = 'ios-';
const ACAO_DA_TRANSMISSAO_AO_VIVO = 'com.nova.action.START_LIVE_STREAM';
const PORTA_PADRAO_DA_TRANSMISSAO = 8899;
const PORTA_PADRAO_DO_CONTROLE_DO_IPHONE = 8778;
const PRAZO_DO_CONTROLE_DO_IPHONE_EM_MS = 4000;
const INTERVALO_DO_CONTROLE_DO_IPHONE_EM_MS = 150;
const PRAZO_DA_PORTA_EM_MS = 800;
const PRAZO_DO_ADB_EM_MS = 10000;

const FILTROS_DO_VIDEO_FALSO = [
  { name: 'Video & Photo Files', extensions: ['mp4', 'webm', 'mov', 'avi', 'mkv', 'jpg', 'jpeg', 'png', 'bmp'] },
  { name: 'Video Files', extensions: ['mp4', 'webm', 'mov', 'avi', 'mkv'] },
  { name: 'Image / Photos', extensions: ['jpg', 'jpeg', 'png', 'bmp'] },
  { name: 'All Files', extensions: ['*'] },
];

let contexto = null;

const servicoDoCelular = () => app.physicalMobileService;
const servicoDaPonteDeCamera = () => app.liveCamBridgeService;

const janelaIndisponivel = () => ({ success: false, error: MENSAGEM_JANELA_INDISPONIVEL });
const semIphone = () => ({ success: false, error: MENSAGEM_SEM_IPHONE });
const falhaDoServico = (erro) => ({ success: false, error: erro.message });
const hookAtivado = () => ({ success: true, message: MENSAGEM_HOOK_ATIVADO });

function janelaViva() {
  const janela = contexto.janela();
  return janela && !janela.isDestroyed() ? janela : null;
}

function eventoDaJanelaDoNova(evento) {
  const janela = contexto.janela();
  return Boolean(janela) && evento.sender === janela.webContents;
}

function registrarCamLive() {
  try {
    app.camLiveService = require('./services/cam-live-service').register({
      ipcMain,
      getWindow: () => contexto.janela(),
      userDataDir: app.getPath('userData'),
      getMobileService: servicoDoCelular,
    });
  } catch (e) {
    console.error('[CamLive] falhou ao registrar:', e);
  }
}

function anunciarOIphoneNaInterface(estado, id) {
  const aparelho = (estado.devices || []).find((item) => item.id === id);
  if (!aparelho?.name) return;
  const janela = janelaViva();
  if (janela) janela.webContents.send('nova:iphone-setup-open', { id: String(id), name: aparelho.name });
}

function anunciarOIphoneDepois(id) {
  servicoDoCelular().getStatus().then((estado) => anunciarOIphoneNaInterface(estado, id)).catch(() => { });
}

function abrirAInstalacaoDoIphone(id) {
  const setup = require('./services/iphone-setup/setup');
  const resultado = setup.prompt(contexto.janela(), { id: String(id) });
  anunciarOIphoneDepois(id);
  return resultado;
}

async function iniciarTransmissaoDoCelular(evento, id) {
  if (String(id).startsWith(PREFIXO_DO_IPHONE)) return abrirAInstalacaoDoIphone(id);
  return servicoDoCelular().startStream(id);
}

function avisarQueOIphoneTransmite(id) {
  const janela = janelaViva();
  if (janela) janela.webContents.send('physical-mobile:status-updated', { deviceId: String(id), streaming: true });
}

async function prepararOIphone(evento, pedido) {
  if (!eventoDaJanelaDoNova(evento)) return janelaIndisponivel();
  const { id, password } = pedido || {};
  if (!id) return semIphone();
  let resultado;
  try {
    resultado = await require('./services/iphone-setup/setup').prepare(String(id), password, servicoDoCelular());
  } catch (e) {
    return falhaDoServico(e);
  }
  if (resultado?.success) avisarQueOIphoneTransmite(id);
  return resultado;
}

async function abrirOControleDoIphone(evento, id) {
  if (!eventoDaJanelaDoNova(evento)) return janelaIndisponivel();
  if (!id) return semIphone();
  contexto.janela().webContents.send('nova:iphone-console-open', { id: String(id) });
  return { success: true };
}

function portaDoControleDoIphoneAberta(porta) {
  return new Promise((resolver) => {
    const soquete = require('net').connect({ host: '127.0.0.1', port: porta, timeout: PRAZO_DA_PORTA_EM_MS });
    soquete.once('connect', () => { soquete.destroy(); resolver(true); });
    soquete.once('error', () => resolver(false));
    soquete.once('timeout', () => { soquete.destroy(); resolver(false); });
  });
}

async function esperarOControleDoIphone(porta) {
  const limite = Date.now() + PRAZO_DO_CONTROLE_DO_IPHONE_EM_MS;
  while (Date.now() < limite) {
    if (await portaDoControleDoIphoneAberta(porta)) return { success: true, url: `http://127.0.0.1:${porta}/` };
    await new Promise((resolver) => setTimeout(resolver, INTERVALO_DO_CONTROLE_DO_IPHONE_EM_MS));
  }
  return { success: false, error: MENSAGEM_CONTROLE_DO_IPHONE_NAO_INICIOU };
}

async function obterEnderecoDoControleDoIphone() {
  try {
    const ponte = require('./services/ios-bridge');
    const inicio = ponte.isRunning() ? null : ponte.start();
    if (inicio && inicio.ok === false) return { success: false, error: inicio.error };
    return await esperarOControleDoIphone(Number(ponte.PORT) || PORTA_PADRAO_DO_CONTROLE_DO_IPHONE);
  } catch (e) {
    return falhaDoServico(e);
  }
}

const opcoesDoAdb = () => ({ timeout: PRAZO_DO_ADB_EM_MS });
const enderecoDaTransmissao = (porta) => `http://127.0.0.1:${porta}/stream`;

function comandoDoBroadcast(id, porta) {
  const adb = servicoDoCelular().adbPath;
  return `"${adb}" -s ${id} shell am broadcast -a ${ACAO_DA_TRANSMISSAO_AO_VIVO} --es stream_url "${enderecoDaTransmissao(porta)}"`;
}

function comandoDoBroadcastComSu(id, porta) {
  const adb = servicoDoCelular().adbPath;
  return `"${adb}" -s ${id} shell su -c "am broadcast -a ${ACAO_DA_TRANSMISSAO_AO_VIVO} --es stream_url '${enderecoDaTransmissao(porta)}'"`;
}

function dispararOBroadcast(resolver, id, porta) {
  const { exec } = require('child_process');
  exec(comandoDoBroadcast(id, porta), opcoesDoAdb(), (erro) => {
    if (erro) exec(comandoDoBroadcastComSu(id, porta), opcoesDoAdb(), () => resolver(hookAtivado()));
    else resolver(hookAtivado());
  });
}

async function acionarOHookDoLsposed(evento, { id, port }) {
  const porta = port || PORTA_PADRAO_DA_TRANSMISSAO;
  return new Promise((resolver) => dispararOBroadcast(resolver, id, porta));
}

function opcoesDaEscolhaDoVideoFalso() {
  return { title: TITULO_DA_ESCOLHA_DO_VIDEO_FALSO, filters: FILTROS_DO_VIDEO_FALSO, properties: ['openFile'] };
}

async function escolherVideoFalsoDaCamera() {
  const escolha = await dialog.showOpenDialog(contexto.janela(), opcoesDaEscolhaDoVideoFalso());
  if (escolha.canceled || escolha.filePaths.length === 0) return { canceled: true };
  const arquivo = escolha.filePaths[0];
  const estatisticas = fs.statSync(arquivo);
  const nome = path.basename(arquivo);
  servicoDaPonteDeCamera().setSpoofVideo(arquivo, { filename: nome, size: estatisticas.size, lastModified: estatisticas.mtimeMs });
  return { success: true, filePath: arquivo, filename: nome, size: estatisticas.size };
}

async function transmitirComandoDeFalsificacao(evento, comando) {
  servicoDaPonteDeCamera().broadcastSpoofCommand(comando);
  return { success: true };
}

const lerEstadoDoCelular = async () => servicoDoCelular().getStatus();
const conectarCelularPorWifi = async (evento, endereco) => servicoDoCelular().connectWifi(endereco);
const desconectarCelular = async (evento, id) => servicoDoCelular().disconnectDevice(id);
const iniciarTransmissaoDoIphone = async (evento, id) => servicoDoCelular().iosStartStream(id);
const pararTransmissaoDoCelular = async (evento, id) => servicoDoCelular().stopStream(id);
const alternarAjusteDoCelular = async (evento, { id, setting, enable }) => servicoDoCelular().toggleSetting(id, setting, enable);
const controlarAppDoCelular = async (evento, { id, packageName, action }) => servicoDoCelular().controlApp(id, packageName, action);
const automatizarNavegadorDoCelular = async (evento, { id, url, searchText }) => servicoDoCelular().automateBrowser(id, url, searchText);

const definirProxyDoIphone = async (evento, { id, proxy }) => servicoDoCelular().iosProxySet(id, proxy);
const limparProxyDoIphone = async (evento, { id }) => servicoDoCelular().iosProxyClear(id);
const lerProxyDoIphone = async (evento, { id }) => servicoDoCelular().iosProxyStatus(id);
const conferirProxyDoIphone = async (evento, { id }) => servicoDoCelular().iosProxyCheck(id);
const listarModelosDeIphone = async () => servicoDoCelular().getIosModels();
const aplicarModeloDeIphone = async (evento, { deviceId, productType }) => servicoDoCelular().applyIOSModel(deviceId, productType);
const limparModeloDeIphone = async (evento, { deviceId }) => servicoDoCelular().clearIOSModel(deviceId);
const lerModeloDeIphone = async (evento, { deviceId }) => servicoDoCelular().getIOSModel(deviceId);

const parearCelularPeloUsb = async (evento, { id }) => servicoDoCelular().autoPairUsbToWireless(id);
const procurarCelularesNoWifi = async () => servicoDoCelular().scanWifiDevices();
const reiniciarOAdb = async () => servicoDoCelular().restartAdbServer();
const parearCelularSemFio = async (evento, { ip, port, pairingCode }) => servicoDoCelular().pairWirelessDevice(ip, port, pairingCode);
const garantirFerramentasDoCelular = async (evento, forcar) => servicoDoCelular().ensureTools(forcar);

const lerEstadoDaCameraFalsa = async (evento, { id }) => servicoDoCelular().getCamSpoofStatus(id);
const instalarCameraFalsa = async (evento, { id }) => servicoDoCelular().installCamSpoofer(id);
const iniciarCameraFalsa = async (evento, { id, videoPath }) => servicoDoCelular().startCamSpoof(id, videoPath);
const pararCameraFalsa = async (evento, { id }) => servicoDoCelular().stopCamSpoof(id);

const iniciarTransmissaoAoVivo = async (evento, { id, port }) => servicoDoCelular().startLiveStream(id, port || PORTA_PADRAO_DA_TRANSMISSAO);
const enviarQuadroAoVivo = (evento, { frame }) => { servicoDoCelular().pushLiveFrame(frame); };
const pararTransmissaoAoVivo = async (evento, { id }) => servicoDoCelular().stopLiveStream(id);
const injetarFrida = async (evento, { id, app: aplicativo }) => servicoDoCelular().fridaInject(id, aplicativo);

const lerEstadoDaPonteDeCamera = async () => servicoDaPonteDeCamera().getStatus();
const ligarPonteDeCamera = async (evento, porta) => servicoDaPonteDeCamera().startServer(porta || PORTA_PADRAO_DA_TRANSMISSAO);
const desligarPonteDeCamera = async () => servicoDaPonteDeCamera().stopServer();
const enviarQuadroDoPc = (evento, quadro) => { servicoDaPonteDeCamera().pushPcFrame(quadro); };
const definirVideoFalso = async (evento, { filePath, meta }) => servicoDaPonteDeCamera().setSpoofVideo(filePath, meta || {});
const definirIpEscolhido = async (evento, ip) => servicoDaPonteDeCamera().setSelectedIp(ip);

const listarModelosDeAndroid = async () => servicoDoCelular().getSpooferModels();
const aplicarPerfilDeAndroid = async (evento, { deviceId, brand, model, customImei }) => servicoDoCelular().applySpoofProfile(deviceId, brand, model, customImei || null);
const definirLocalizacaoFalsa = async (evento, { deviceId, latitude, longitude, countryCode }) => servicoDoCelular().setSpoofLocation(deviceId, latitude, longitude, countryCode);
const pararGpsFalso = async (evento, { deviceId }) => servicoDoCelular().stopFakeGPS(deviceId);
const localizarPeloProxy = async (evento, { deviceId, proxy }) => servicoDoCelular().geoFromProxy(deviceId, proxy);
const aplicarIdiomaNoIphone = async (evento, { deviceId, timezone, countryCode }) => servicoDoCelular().iosApplyLocale(deviceId, timezone, countryCode);
const reverterIdiomaDoIphone = async (evento, { deviceId }) => servicoDoCelular().iosRevertLocale(deviceId);
const reiniciarCelular = async (evento, { deviceId }) => servicoDoCelular().rebootDevice(deviceId);
const restaurarIdentidadeDoCelular = async (evento, { deviceId }) => servicoDoCelular().resetSpoof(deviceId);
const lerIdDoGsf = async (evento, { deviceId }) => servicoDoCelular().getGSFAndroidId(deviceId);
const gerarPerfilAleatorio = async (evento, { deviceId, preferredBrand }) => servicoDoCelular().generateRandomProfile(deviceId, preferredBrand || null);
const aplicarDoisImeis = async (evento, { deviceId, imei1, imei2 }) => servicoDoCelular().applyDualIMEI(deviceId, imei1, imei2);
const conferirPerfilAplicado = async (evento, { deviceId }) => servicoDoCelular().verifyAppliedProfile(deviceId);

const liberarAsCamerasFisicas = () => cameraAcesso.liberar({ systemPreferences, shell, platform: process.platform });

function registrarControleDoCelular() {
  ipcMain.handle('physical-mobile:get-status', lerEstadoDoCelular);
  ipcMain.handle('physical-mobile:connect-wifi', conectarCelularPorWifi);
  ipcMain.handle('physical-mobile:disconnect', desconectarCelular);
  ipcMain.handle('physical-mobile:start-stream', iniciarTransmissaoDoCelular);
  ipcMain.handle('physical-mobile:iphone-prepare', prepararOIphone);
  ipcMain.handle('physical-mobile:ios-console-open', abrirOControleDoIphone);
  ipcMain.handle('physical-mobile:ios-console-url', obterEnderecoDoControleDoIphone);
  ipcMain.handle('physical-mobile:ios-console', iniciarTransmissaoDoIphone);
  ipcMain.handle('physical-mobile:stop-stream', pararTransmissaoDoCelular);
  ipcMain.handle('physical-mobile:toggle-setting', alternarAjusteDoCelular);
  ipcMain.handle('physical-mobile:control-app', controlarAppDoCelular);
  ipcMain.handle('physical-mobile:automate-browser', automatizarNavegadorDoCelular);
}

function registrarProxyEModeloDoIphone() {
  ipcMain.handle('iphone:proxy:set', definirProxyDoIphone);
  ipcMain.handle('iphone:proxy:clear', limparProxyDoIphone);
  ipcMain.handle('iphone:proxy:status', lerProxyDoIphone);
  ipcMain.handle('iphone:proxy:check', conferirProxyDoIphone);
  ipcMain.handle('spoofer:get-ios-models', listarModelosDeIphone);
  ipcMain.handle('spoofer:apply-ios-model', aplicarModeloDeIphone);
  ipcMain.handle('spoofer:clear-ios-model', limparModeloDeIphone);
  ipcMain.handle('spoofer:get-ios-model', lerModeloDeIphone);
}

function registrarPareamentoSemFio() {
  ipcMain.handle('physical-mobile:auto-pair-wireless', parearCelularPeloUsb);
  ipcMain.handle('physical-mobile:scan-wifi-devices', procurarCelularesNoWifi);
  ipcMain.handle('physical-mobile:restart-adb', reiniciarOAdb);
  ipcMain.handle('physical-mobile:pair-wireless', parearCelularSemFio);
  ipcMain.handle('physical-mobile:ensure-tools', garantirFerramentasDoCelular);
}

function registrarCameraFalsaDoCelular() {
  ipcMain.handle('physical-mobile:get-cam-spoof-status', lerEstadoDaCameraFalsa);
  ipcMain.handle('physical-mobile:install-cam-spoofer', instalarCameraFalsa);
  ipcMain.handle('physical-mobile:start-cam-spoof', iniciarCameraFalsa);
  ipcMain.handle('physical-mobile:stop-cam-spoof', pararCameraFalsa);
}

function registrarTransmissaoAoVivo() {
  ipcMain.handle('physical-mobile:start-live-stream', iniciarTransmissaoAoVivo);
  ipcMain.on('physical-mobile:push-live-frame', enviarQuadroAoVivo);
  ipcMain.handle('physical-mobile:stop-live-stream', pararTransmissaoAoVivo);
  ipcMain.handle('physical-mobile:frida-inject', injetarFrida);
  ipcMain.handle('physical-mobile:trigger-lsposed-broadcast', acionarOHookDoLsposed);
}

function registrarPonteDeCamera() {
  ipcMain.handle('live-cam-bridge:get-status', lerEstadoDaPonteDeCamera);
  ipcMain.handle('live-cam-bridge:start-server', ligarPonteDeCamera);
  ipcMain.handle('live-cam-bridge:stop-server', desligarPonteDeCamera);
  ipcMain.on('live-cam-bridge:push-pc-frame', enviarQuadroDoPc);
  ipcMain.handle('live-cam-bridge:set-spoof-video', definirVideoFalso);
  ipcMain.handle('live-cam-bridge:set-selected-ip', definirIpEscolhido);
  ipcMain.handle('live-cam-bridge:broadcast-spoof-cmd', transmitirComandoDeFalsificacao);
  ipcMain.handle('live-cam-bridge:select-spoof-video', escolherVideoFalsoDaCamera);
}

function registrarIdentidadeDoCelular() {
  ipcMain.handle('spoofer:get-models', listarModelosDeAndroid);
  ipcMain.handle('spoofer:apply-profile', aplicarPerfilDeAndroid);
  ipcMain.handle('spoofer:set-location', definirLocalizacaoFalsa);
  ipcMain.handle('spoofer:stop-gps', pararGpsFalso);
  ipcMain.handle('spoofer:geo-from-proxy', localizarPeloProxy);
  ipcMain.handle('spoofer:apply-locale', aplicarIdiomaNoIphone);
  ipcMain.handle('spoofer:revert-locale', reverterIdiomaDoIphone);
  ipcMain.handle('spoofer:reboot-device', reiniciarCelular);
  ipcMain.handle('spoofer:reset', restaurarIdentidadeDoCelular);
  ipcMain.handle('spoofer:get-gsf-id', lerIdDoGsf);
  ipcMain.handle('spoofer:generate-random', gerarPerfilAleatorio);
  ipcMain.handle('spoofer:apply-dual-imei', aplicarDoisImeis);
  ipcMain.handle('spoofer:verify-profile', conferirPerfilAplicado);
}

function registrarCelular(contextoDoMain) {
  contexto = contextoDoMain;
  registrarCamLive();
  registrarControleDoCelular();
  registrarProxyEModeloDoIphone();
  registrarPareamentoSemFio();
  registrarCameraFalsaDoCelular();
  registrarTransmissaoAoVivo();
  registrarPonteDeCamera();
  registrarIdentidadeDoCelular();
  ipcMain.handle('enable-physical-cameras', liberarAsCamerasFisicas);
}

module.exports = { registrarCelular };
