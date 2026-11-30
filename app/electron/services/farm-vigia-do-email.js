'use strict';

const { SCRIPT_DETECTAR_EMAIL } = require('./farm-scripts-da-pagina');

const INTERVALO_DA_VIGIA_EM_MS = 2000;
const MENSAGEM_DO_EMAIL_NO_NAVEGADOR = 'Auto-detected login email: ';
const MENSAGEM_DO_EMAIL_NA_JANELA = 'Detected email/login: ';

const statusDaVigia = farm => (farm.isRunning ? 'running' : 'idle');

const emailLido = valor => (typeof valor === 'string' ? valor.trim() : '');

function gravarEmailDetectado(farm, perfil, valor, aviso) {
  const email = emailLido(valor);
  if (!email || perfil.email === email) return;
  perfil.email = email;
  farm.updateProfile(perfil.id, { email });
  farm._log(perfil.id, `${aviso.mensagem}${email}`, 'success');
  farm._updateStatus(perfil.id, aviso.status);
}

async function lerDoContexto(farm, perfil, contexto, vigia) {
  if (contexto.pages().length === 0) {
    clearInterval(vigia);
    return;
  }
  const pagina = contexto.pages()[0];
  if (!pagina) return;
  const detectado = await pagina.evaluate(SCRIPT_DETECTAR_EMAIL);
  gravarEmailDetectado(farm, perfil, detectado, { mensagem: MENSAGEM_DO_EMAIL_NO_NAVEGADOR, status: statusDaVigia(farm) });
}

function vigiarOContexto(farm, perfil, contexto) {
  const vigia = setInterval(async () => {
    try {
      await lerDoContexto(farm, perfil, contexto, vigia);
    } catch {
      clearInterval(vigia);
    }
  }, INTERVALO_DA_VIGIA_EM_MS);
  return vigia;
}

async function lerDaJanela(farm, perfil, janela) {
  try {
    const detectado = await janela.webContents.executeJavaScript(SCRIPT_DETECTAR_EMAIL);
    gravarEmailDetectado(farm, perfil, detectado, { mensagem: MENSAGEM_DO_EMAIL_NA_JANELA, status: statusDaVigia(farm) });
  } catch {}
}

function vigiarAJanela(farm, perfil, janela) {
  const vigia = setInterval(async () => {
    if (janela.isDestroyed()) {
      clearInterval(vigia);
      return;
    }
    await lerDaJanela(farm, perfil, janela);
  }, INTERVALO_DA_VIGIA_EM_MS);
  return vigia;
}

module.exports = { vigiarOContexto, vigiarAJanela, gravarEmailDetectado };
