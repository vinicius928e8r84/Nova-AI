'use strict';

const { lerAjusteDosAppsDaAreaDeTrabalho, appsDaAreaDeTrabalhoNegados } = require('./camera-ajuste-desktop');

const AJUSTES = {
  darwin: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera',
  win32: 'ms-settings:privacy-webcam',
};

const sistemaPodePerguntar = (estado, platform) => estado === 'not-determined' && platform === 'darwin';

async function perguntarAoSistema(systemPreferences) {
  const concedido = await systemPreferences.askForMediaAccess('camera');
  return { success: concedido, estado: concedido ? 'granted' : 'denied' };
}

async function abrirAjustesDaCamera(shell, platform) {
  if (AJUSTES[platform]) await shell.openExternal(AJUSTES[platform]);
}

async function estadoDaCamera({ systemPreferences, platform, lerAjusteDosAppsDeDesktop }) {
  const estado = systemPreferences.getMediaAccessStatus('camera');
  if (estado !== 'granted' || platform !== 'win32') return estado;
  return await appsDaAreaDeTrabalhoNegados(lerAjusteDosAppsDeDesktop) ? 'denied' : estado;
}

async function liberar({ systemPreferences, shell, platform, lerAjusteDosAppsDeDesktop = lerAjusteDosAppsDaAreaDeTrabalho }) {
  const estado = await estadoDaCamera({ systemPreferences, platform, lerAjusteDosAppsDeDesktop });
  if (estado === 'granted') return { success: true, estado };
  if (sistemaPodePerguntar(estado, platform)) return perguntarAoSistema(systemPreferences);
  await abrirAjustesDaCamera(shell, platform);
  return { success: false, estado };
}

module.exports = { liberar };
