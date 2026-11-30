'use strict';
const fs = require('fs');
const path = require('path');
const { executarComando, executarComandoComLimite, comandoDoAdb } = require('./android-adb');

const PACOTE_DO_MODULO = 'com.nova.camspoofer';
const NOME_DO_APK = 'nova-cam-spoofer.apk';
const EXTENSOES_DE_FOTO = new Set(['.jpg', '.jpeg', '.png', '.bmp']);
const TEMPO_DA_INSTALACAO = 60000;
const TEMPO_DAS_PASTAS = 10000;
const TEMPO_DA_LIBERACAO = 8000;
const TEMPO_DE_CADA_AVISO = 5000;
const TEMPO_DA_PARADA_COM_SU = 15000;
const TEMPO_DA_PARADA_DIRETA = 10000;
const AVISO_DE_PARADA = 'am broadcast -a com.nova.action.STOP_SPOOF_CAM';
const PASTAS_DA_CAMERA = 'mkdir -p /sdcard/DCIM/Camera1 /sdcard/DCIM/Camera /sdcard/DCIM';
const LIBERAR_PASTAS = 'chmod -R 777 /sdcard/DCIM/Camera1 /sdcard/nova_fake_cam* /sdcard/DCIM/Camera';

const FOTO = {
  tipo: 'IMAGE',
  nome: 'photo',
  principal: '/sdcard/DCIM/Camera1/virtual.jpg',
  doNova: '/sdcard/nova_fake_cam.jpg',
  destinos: [
    '/sdcard/DCIM/Camera1/virtual.bmp',
    '/sdcard/DCIM/Camera1/virtual.jpg',
    '/sdcard/DCIM/Camera1/virtual.png',
    '/sdcard/nova_fake_cam.jpg',
    '/sdcard/DCIM/Camera/virtual.jpg',
  ],
};

const VIDEO = {
  tipo: 'VIDEO',
  nome: 'video',
  principal: '/sdcard/DCIM/Camera1/virtual.mp4',
  doNova: '/sdcard/nova_fake_cam.mp4',
  destinos: [
    '/sdcard/DCIM/Camera1/virtual.mp4',
    '/sdcard/nova_fake_cam.mp4',
    '/sdcard/DCIM/Camera/virtual.mp4',
    '/sdcard/DCIM/virtual.mp4',
  ],
};

const midiaDoArquivo = (arquivo) => (EXTENSOES_DE_FOTO.has(path.extname(arquivo).toLowerCase()) ? FOTO : VIDEO);

const restauradaComSucesso = () => ({ success: true, message: 'Câmera real restaurada com sucesso.' });

const avisosDoModulo = (midia) => [
  `am broadcast -a com.nova.action.START_SPOOF_CAM --es video_path '${midia.doNova}'`,
  `am broadcast -a com.vcam.action.SET_VIDEO --es path '${midia.principal}'`,
  `am broadcast -a com.vcam.action.SET_PICTURE --es path '${midia.principal}'`,
  'am broadcast -a com.vcam.action.ENABLE_VCAM',
  `am broadcast -a com.fakecam.action.START --es path '${midia.principal}'`,
];

function caminhoDoApk() {
  const empacotado = path.join(process.resourcesPath || '', NOME_DO_APK);
  const daPastaDeTrabalho = path.join(process.cwd(), 'resources', NOME_DO_APK);
  const doCodigoFonte = path.join(__dirname, '..', '..', 'resources', NOME_DO_APK);
  return [empacotado, daPastaDeTrabalho, doCodigoFonte].find((caminho) => fs.existsSync(caminho)) || doCodigoFonte;
}

const saidaDizFalha = (saida) => Boolean(saida) && saida.toLowerCase().includes('failure');

function resultadoDaInstalacao({ erro, saida, erroPadrao }) {
  if (erro || saidaDizFalha(saida)) {
    console.error('[CamSpoof] Install failed:', erroPadrao || saida);
    return { success: false, error: erroPadrao || saida || 'APK installation failed.' };
  }
  console.info('[CamSpoof] APK installed successfully:', saida);
  return { success: true, message: 'nova-cam-spoofer instalado com sucesso!' };
}

async function consultarCameraDoAndroid(servico, deviceId) {
  const adb = servico.adbPath;
  if (!fs.existsSync(adb)) return { installed: false, active: false, error: 'ADB missing.' };
  const { saida } = await executarComando(comandoDoAdb(adb, deviceId, `shell pm list packages ${PACOTE_DO_MODULO}`));
  return { installed: saida && saida.includes(PACOTE_DO_MODULO), active: false };
}

async function instalarCameraDoAndroid(servico, deviceId) {
  const adb = servico.adbPath;
  if (!fs.existsSync(adb)) return { success: false, error: 'ADB not found. Please install ADB tools first.' };
  const apk = caminhoDoApk();
  if (!fs.existsSync(apk)) {
    return { success: false, error: `APK not found at: ${apk}. Please compile the Android module first using the provided PowerShell script.` };
  }
  console.info(`[CamSpoof] Installing ${NOME_DO_APK} on device ${deviceId}...`);
  const comando = comandoDoAdb(adb, deviceId, `install -r -g "${apk}"`);
  return resultadoDaInstalacao(await executarComandoComLimite(comando, TEMPO_DA_INSTALACAO));
}

async function empurrarMidia(servico, deviceId, arquivo, midia) {
  for (const destino of midia.destinos) {
    console.info(`[CamSpoof] Pushing to ${destino}...`);
    await servico.adbPush(deviceId, arquivo, destino).catch(() => {});
  }
}

async function mandarAviso(adb, deviceId, aviso) {
  const comSu = await executarComandoComLimite(comandoDoAdb(adb, deviceId, `shell su -c "${aviso}"`), TEMPO_DE_CADA_AVISO);
  if (comSu.erro) await executarComandoComLimite(comandoDoAdb(adb, deviceId, `shell ${aviso}`), TEMPO_DE_CADA_AVISO);
}

async function prepararOAparelho(servico, deviceId, arquivo, midia) {
  const adb = servico.adbPath;
  await executarComandoComLimite(comandoDoAdb(adb, deviceId, `shell "${PASTAS_DA_CAMERA}"`), TEMPO_DAS_PASTAS);
  await empurrarMidia(servico, deviceId, arquivo, midia);
  await executarComandoComLimite(comandoDoAdb(adb, deviceId, `shell "${LIBERAR_PASTAS}"`), TEMPO_DA_LIBERACAO);
  for (const aviso of avisosDoModulo(midia)) await mandarAviso(adb, deviceId, aviso);
}

async function iniciarCameraDoAndroid(servico, deviceId, videoPath) {
  try {
    if (!fs.existsSync(servico.adbPath)) return { success: false, error: 'ADB not found. Please connect device.' };
    if (!videoPath || !fs.existsSync(videoPath)) return { success: false, error: `Media file not found: ${videoPath}` };
    const midia = midiaDoArquivo(videoPath);
    console.info(`[CamSpoof] Preparing ${midia.tipo} camera hijack for device ${deviceId}...`);
    await prepararOAparelho(servico, deviceId, videoPath, midia);
    console.info(`[CamSpoof] ✅ Camera spoof activated successfully for device ${deviceId}!`);
    return {
      success: true,
      message: `Hardware Camera Hijacked! Open ANY app (WhatsApp, Camera, Instagram, Chrome, KYC) — your ${midia.nome} will play live!`,
    };
  } catch (err) {
    console.error('[CamSpoof] startCamSpoof error:', err);
    return { success: false, error: err.message };
  }
}

async function pararCameraDoAndroid(servico, deviceId) {
  const adb = servico.adbPath;
  if (!fs.existsSync(adb)) return { success: false, error: 'ADB not found.' };
  console.info(`[CamSpoof] Sending STOP broadcast to device ${deviceId}...`);
  const comSu = await executarComandoComLimite(comandoDoAdb(adb, deviceId, `shell su -c "${AVISO_DE_PARADA}"`), TEMPO_DA_PARADA_COM_SU);
  if (!comSu.erro) return restauradaComSucesso();
  const direto = await executarComandoComLimite(comandoDoAdb(adb, deviceId, `shell ${AVISO_DE_PARADA}`), TEMPO_DA_PARADA_DIRETA);
  return direto.erro ? { success: false, error: 'Stop broadcast failed.' } : restauradaComSucesso();
}

module.exports = { consultarCameraDoAndroid, instalarCameraDoAndroid, iniciarCameraDoAndroid, pararCameraDoAndroid };
