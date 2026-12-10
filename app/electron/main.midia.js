const path = require('path');
const { app, ipcMain, shell, desktopCapturer } = require('electron');
const RtmpServerService = require('./services/rtmp-server');

const PREFIXO_DE_CAMERA_SEM_DRIVER = 'NO_DRIVER:';
const GUIA_DO_DRIVER_DA_CAMERA = 'https://github.com/CatxFish/obs-virtual-cam/releases/tag/2.0.4';
const SERVICO_NAO_INICIADO = 'Service not initialized';

let contexto = null;

const camera = () => contexto.cameraVirtual();
const falhaDoServico = (erro) => ({ success: false, error: erro.message });

function caminhoDoPreloadFurtivo(evento) {
  evento.returnValue = path.join(__dirname, 'google-stealth-preload.js');
}

function criarPassoDeTransmissao(passo) {
  return async function executarPasso() {
    try {
      await passo();
      return { success: true };
    } catch (err) {
      return falhaDoServico(err);
    }
  };
}

const iniciarTransmissaoRtmp = criarPassoDeTransmissao(() => RtmpServerService.startBroadcast(app.physicalMobileService?.adbPath));
const pararTransmissaoRtmp = criarPassoDeTransmissao(() => RtmpServerService.stopBroadcast());

function receberPedacoDeVideoRtmp(evento, buffer) {
  RtmpServerService.receiveVideoChunk(buffer);
}

const resumirFonteDoGravador = (fonte) => ({ id: fonte.id, name: fonte.name, thumbnail: fonte.thumbnail.toDataURL() });

async function listarFontesDoGravador() {
  try {
    const fontes = await desktopCapturer.getSources({ types: ['window', 'screen'], fetchWindowIcons: true });
    return fontes.map(resumirFonteDoGravador);
  } catch (e) {
    console.error('[Main] get-sources failed:', e);
    return [];
  }
}

function abrirGuiaDoDriverDaCamera() {
  shell.openExternal(GUIA_DO_DRIVER_DA_CAMERA);
  return { success: true };
}

const ACOES_DA_CAMERA_VIRTUAL = new Map([
  ['detect', (cam) => cam.detectDriver()],
  ['list-profiles', (cam) => cam.listProfiles()],
  ['hijack', (cam, { buffer, settings }) => cam.startHijack(buffer, settings)],
  ['restore', (cam) => cam.stopHijack()],
  ['status', (cam) => cam.getStatus()],
  ['install-guide', abrirGuiaDoDriverDaCamera],
]);

function falhaDoComandoDaCamera(err) {
  console.error('[Main:GlobalSpoof] Command failed:', err.message);
  const semDriver = err.message && err.message.startsWith(PREFIXO_DE_CAMERA_SEM_DRIVER);
  return {
    error: semDriver ? err.message.replace('NO_DRIVER: ', '') : err.message,
    noDriver: semDriver,
  };
}

async function controlarCameraVirtual(evento, payload) {
  const cam = camera();
  if (!cam) return { error: 'Virtual Camera Service not initialized' };
  const { action } = payload;
  try {
    const acao = ACOES_DA_CAMERA_VIRTUAL.get(action);
    if (!acao) return { error: `Unsupported action: ${action}` };
    return await acao(cam, payload);
  } catch (err) {
    return falhaDoComandoDaCamera(err);
  }
}

async function atualizarRegionalDoNavegador(regional) {
  try {
    const { browserService } = require('./services/browser-manager');
    if (browserService && typeof browserService.updateRegional === 'function') {
      await browserService.updateRegional(regional);
    }
  } catch (err) {
    console.error('[Main] Failed to update browserService regional:', err.message);
  }
}

async function atualizarRegionalDaCamera(evento, regional) {
  const cam = camera();
  if (!cam) return { success: false, error: SERVICO_NAO_INICIADO };
  try {
    const resultado = await cam.updateRegional(regional);
    await atualizarRegionalDoNavegador(regional);
    return resultado;
  } catch (err) {
    return falhaDoServico(err);
  }
}

async function atualizarTransformacaoDaCamera() {
  return { success: Boolean(camera()) };
}

function registrarMidia(contextoDoMain) {
  contexto = contextoDoMain;

  ipcMain.on('get-stealth-preload-path', caminhoDoPreloadFurtivo);
  ipcMain.handle('rtmp:start-broadcast', iniciarTransmissaoRtmp);
  ipcMain.handle('rtmp:stop-broadcast', pararTransmissaoRtmp);
  ipcMain.on('rtmp:video-chunk', receberPedacoDeVideoRtmp);
  ipcMain.handle('screen-recorder:get-sources', listarFontesDoGravador);
  ipcMain.handle('virtual-cam:control', controlarCameraVirtual);
  ipcMain.handle('virtual-cam:update-regional', atualizarRegionalDaCamera);
  ipcMain.handle('virtual-cam:update-transform', atualizarTransformacaoDaCamera);
}

module.exports = { registrarMidia };
