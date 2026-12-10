'use strict';
const fs = require('fs');
const { spawn } = require('child_process');
const { executarComando, comandoDoAdb } = require('./android-adb');

const EVENTO_DE_STATUS = 'physical-mobile:status-updated';
const AVISO_JA_TRANSMITINDO = 'Já transmitindo';
const ERRO_SEM_SCRCPY = 'Scrcpy stream client not found.';
const ERRO_SEM_ADB = 'ADB missing.';
const ERRO_AJUSTE_NAO_SUPORTADO = 'Unsupported setting.';
const AJUSTES_DO_ANDROID = new Set(['wifi', 'bluetooth']);
const CATEGORIA_DO_LAUNCHER = 'android.intent.category.LAUNCHER';
const COMANDOS_DOS_APPS = new Map([
  ['start', (pacote) => `shell monkey -p ${pacote} -c ${CATEGORIA_DO_LAUNCHER} 1`],
  ['stop', (pacote) => `shell su -c "am force-stop ${pacote}"`],
  ['clear', (pacote) => `shell su -c "pm clear ${pacote}"`],
]);
const COMANDOS_DO_APARELHO = new Map([
  ['reboot', 'reboot'],
  ['shutdown', 'shell reboot -p'],
]);
const ACOES_COM_PLANO_SEM_ROOT = new Set(['stop', 'clear']);

function argumentosDoScrcpy(deviceId) {
  return [
    '-s', deviceId,
    '--window-title', `Nova Phone Control - [${deviceId}]`,
    '--stay-awake',
    '--no-audio',
    '--video-codec=h264',
    '--max-size', '1024',
    '--video-bit-rate', '4M',
    '--max-fps', '60',
    '--tunnel-host=127.0.0.1',
  ];
}

function opcoesDoScrcpy(servico) {
  if (process.platform !== 'darwin') return { windowsHide: false };
  return { windowsHide: false, env: { ...process.env, ADB: servico.adbPath } };
}

function aoFecharOScrcpy(servico, deviceId, codigo) {
  console.info(`[PhysicalMobile] Scrcpy stream for ${deviceId} closed with code ${codigo}`);
  servico.runningStreams.delete(deviceId);
  servico.sendToFrontend(EVENTO_DE_STATUS, { deviceId, streaming: false });
}

function acompanharOScrcpy(servico, deviceId, processo) {
  processo.stdout?.on('data', (d) => console.info(`[Scrcpy] ${d}`));
  processo.stderr?.on('data', (d) => console.warn(`[Scrcpy Err] ${d}`));
  processo.on('close', (codigo) => aoFecharOScrcpy(servico, deviceId, codigo));
}

async function abrirEspelhoDoAndroid(servico, deviceId) {
  if (servico.runningStreams.has(deviceId)) return { success: true, message: AVISO_JA_TRANSMITINDO };
  const scrcpy = servico.scrcpyPath;
  if (!fs.existsSync(scrcpy)) return { success: false, error: ERRO_SEM_SCRCPY };
  const argumentos = argumentosDoScrcpy(deviceId);
  console.info(`[PhysicalMobile] Spawning Scrcpy v4.1 (Stable): ${scrcpy} with args:`, argumentos);
  const processo = spawn(scrcpy, argumentos, opcoesDoScrcpy(servico));
  servico.runningStreams.set(deviceId, processo);
  acompanharOScrcpy(servico, deviceId, processo);
  servico.sendToFrontend(EVENTO_DE_STATUS, { deviceId, streaming: true });
  return { success: true };
}

function matarSemFalhar(processo) {
  try {
    processo.kill();
  } catch (erro) {}
}

async function fecharEspelhoDoAndroid(servico, deviceId) {
  const processo = servico.runningStreams.get(deviceId);
  if (processo) {
    matarSemFalhar(processo);
    servico.runningStreams.delete(deviceId);
  }
  return { success: true };
}

async function alternarSemRoot(adb, deviceId, ajuste, acao) {
  const { erro, erroPadrao } = await executarComando(comandoDoAdb(adb, deviceId, `shell svc ${ajuste} ${acao}`));
  if (!erro) return { success: true };
  console.error('[PhysicalMobile] Fallback settings command failed:', erroPadrao);
  return { success: false, error: erroPadrao };
}

async function alternarAjusteDoAndroid(servico, deviceId, ajuste, ligar) {
  const adb = servico.adbPath;
  if (!fs.existsSync(adb)) return { success: false, error: ERRO_SEM_ADB };
  if (!AJUSTES_DO_ANDROID.has(ajuste)) return { success: false, error: ERRO_AJUSTE_NAO_SUPORTADO };
  const acao = ligar ? 'enable' : 'disable';
  const comando = comandoDoAdb(adb, deviceId, `shell su -c "svc ${ajuste} ${acao}"`);
  console.info(`[PhysicalMobile] Executing settings toggle: ${comando}`);
  const { erro } = await executarComando(comando);
  return erro ? alternarSemRoot(adb, deviceId, ajuste, acao) : { success: true };
}

async function pararAppSemRoot(adb, deviceId, pacote) {
  const { erro } = await executarComando(comandoDoAdb(adb, deviceId, `shell am force-stop ${pacote}`));
  return { success: !erro };
}

function restoDoComandoDoAndroid(pacote, acao) {
  const montarShell = COMANDOS_DOS_APPS.get(acao);
  return montarShell ? montarShell(pacote) : COMANDOS_DO_APARELHO.get(acao);
}

async function controlarAppDoAndroid(servico, deviceId, pacote, acao) {
  const adb = servico.adbPath;
  if (!fs.existsSync(adb)) return { success: false, error: ERRO_SEM_ADB };
  const resto = restoDoComandoDoAndroid(pacote, acao);
  if (!resto) return { success: false, error: `Ação desconhecida: ${acao}` };
  const comando = comandoDoAdb(adb, deviceId, resto);
  console.info(`[PhysicalMobile] Executing app control: ${comando}`);
  const { erro } = await executarComando(comando);
  if (erro && ACOES_COM_PLANO_SEM_ROOT.has(acao)) return pararAppSemRoot(adb, deviceId, pacote);
  return { success: !erro };
}

module.exports = { abrirEspelhoDoAndroid, fecharEspelhoDoAndroid, alternarAjusteDoAndroid, controlarAppDoAndroid };
