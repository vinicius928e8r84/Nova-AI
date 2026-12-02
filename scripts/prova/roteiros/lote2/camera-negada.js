'use strict';

const { execFileSync } = require('child_process');

const RAIZ_DA_PROVA = 'HKCU\\Software\\NovaProva414';
const CHAVE_DA_PROVA = `${RAIZ_DA_PROVA}\\NonPackaged`;
const AJUSTES_DA_CAMERA = 'ms-settings:privacy-webcam';

const regDoWindows = (...argumentos) => execFileSync('reg', argumentos, { windowsHide: true, stdio: 'pipe' });

function negarNaChaveDaProva(reg = regDoWindows) {
  reg('add', CHAVE_DA_PROVA, '/v', 'Value', '/t', 'REG_SZ', '/d', 'Deny', '/f');
  return CHAVE_DA_PROVA;
}

function apagarAChaveDaProva(reg = regDoWindows) {
  try {
    reg('delete', RAIZ_DA_PROVA, '/f');
    return null;
  } catch (erro) {
    return erro.message;
  }
}

async function pedirComAChaveDaProva({ camera, chave, systemPreferences }) {
  const abertos = [];
  const shell = { openExternal: async endereco => { abertos.push(endereco); } };
  const lerAjusteDosAppsDeDesktop = () => camera.lerAjuste({ chave });
  const resposta = await camera.liberar({ systemPreferences, shell, platform: 'win32', lerAjusteDosAppsDeDesktop });
  return { resposta, abertos };
}

const negouEAbriuOsAjustes = ({ resposta, abertos }) => resposta.success === false && resposta.estado === 'denied' && JSON.stringify(abertos) === JSON.stringify([AJUSTES_DA_CAMERA]);

function avaliarANegada(negada) {
  if (!negada) return { ok: false, detalhe: 'o app não pediu a câmera com a chave de prova negada' };
  return { ok: negouEAbriuOsAjustes(negada), detalhe: JSON.stringify(negada) };
}

module.exports = { AJUSTES_DA_CAMERA, CHAVE_DA_PROVA, RAIZ_DA_PROVA, apagarAChaveDaProva, avaliarANegada, negarNaChaveDaProva, pedirComAChaveDaProva };
