'use strict';
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { executarComandoComLimite, comandoDoAdb } = require('./android-adb');

const PACOTES_DOS_APPS = {
  tiktok: 'com.zhiliaoapp.musically',
  whatsapp: 'com.whatsapp',
  instagram: 'com.instagram.android',
  snapchat: 'com.snapchat.android',
  chrome: 'com.android.chrome',
  telegram: 'org.telegram.messenger',
  zoom: 'us.zoom.videomeetings',
};

const SERVIDOR_NO_APARELHO = '/data/local/tmp/frida-server';
const PORTA_DO_FRIDA = 27042;
const EVENTO_DE_LOG = 'physical-mobile:frida-log';
const ERRO_SEM_RECURSOS = 'Frida script not found. Resources missing.';
const ESPERA_DO_SERVIDOR = 2000;
const TEMPO_DO_ENVIO = 30000;
const TEMPO_DA_LIBERACAO = 10000;
const TEMPO_DA_SUBIDA = 15000;
const TEMPO_DO_ENCAMINHAMENTO = 10000;
const TEMPO_DO_ESTADO = 10000;

const subirOServidor = `shell "su -c 'pkill frida-server 2>/dev/null; sleep 1; nohup ${SERVIDOR_NO_APARELHO} &'"`;

function pastaDoFrida(servico) {
  const empacotado = servico.app && servico.app.isPackaged;
  return empacotado ? path.join(process.resourcesPath, 'frida') : path.join(__dirname, '../../resources/frida');
}

function conferirCelularNoAdb(adb, deviceId) {
  if (!fs.existsSync(adb)) return Promise.resolve('ADB não encontrado.');
  return new Promise((resolve) => {
    execFile(adb, ['-s', String(deviceId), 'get-state'], { timeout: TEMPO_DO_ESTADO }, (err, stdout) => {
      const conectado = !err && String(stdout).trim() === 'device';
      resolve(conectado ? null : `Celular ${deviceId} não está conectado pelo ADB.`);
    });
  });
}

function iniciarProcessoDoFrida(argumentos) {
  const processo = spawn('frida', argumentos, { detached: false, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((resolve) => {
    processo.once('spawn', () => resolve({ processo }));
    processo.on('error', (err) => {
      console.error('[Frida] spawn:', err.message);
      resolve({ erro: err.code === 'ENOENT' ? 'Frida não encontrado neste computador.' : err.message });
    });
  });
}

async function enviarOServidor(adb, deviceId, servidor) {
  console.info('[Frida] Pushing frida-server to phone...');
  await executarComandoComLimite(comandoDoAdb(adb, deviceId, `push "${servidor}" ${SERVIDOR_NO_APARELHO}`), TEMPO_DO_ENVIO);
  await executarComandoComLimite(comandoDoAdb(adb, deviceId, `shell "su -c 'chmod +x ${SERVIDOR_NO_APARELHO}'"`), TEMPO_DA_LIBERACAO);
}

async function prepararOAparelho(adb, deviceId, servidor) {
  if (fs.existsSync(servidor)) await enviarOServidor(adb, deviceId, servidor);
  await executarComandoComLimite(comandoDoAdb(adb, deviceId, subirOServidor), TEMPO_DA_SUBIDA);
  console.info('[Frida] frida-server started on phone');
  await new Promise((resolve) => setTimeout(resolve, ESPERA_DO_SERVIDOR));
  await executarComandoComLimite(comandoDoAdb(adb, deviceId, `forward tcp:${PORTA_DO_FRIDA} tcp:${PORTA_DO_FRIDA}`), TEMPO_DO_ENCAMINHAMENTO);
}

function avisarATela(servico, mensagem) {
  const janela = servico.mainWindow;
  if (janela && !janela.isDestroyed()) janela.webContents.send(EVENTO_DE_LOG, mensagem);
}

function acompanharOFrida(servico, processo) {
  processo.stdout.on('data', (dados) => {
    const mensagem = dados.toString().trim();
    console.info('[Frida]', mensagem);
    avisarATela(servico, mensagem);
  });
  processo.stderr.on('data', (dados) => console.warn('[Frida stderr]', dados.toString().trim()));
  processo.on('exit', (codigo) => console.info(`[Frida] Process exited: ${codigo}`));
}

async function injetarFrida(servico, deviceId, appName) {
  try {
    const pacote = PACOTES_DOS_APPS[appName] || appName;
    const pasta = pastaDoFrida(servico);
    const script = path.join(pasta, 'nova_camera_inject.js');
    if (!fs.existsSync(script)) return { success: false, error: ERRO_SEM_RECURSOS };
    const adb = servico.adbPath;
    const faltaDoCelular = await servico.faltaDoCelularAndroid(adb, deviceId);
    if (faltaDoCelular) return { success: false, error: faltaDoCelular };
    await prepararOAparelho(adb, deviceId, path.join(pasta, 'frida-server'));
    console.info(`[Frida] Injecting into ${pacote}...`);
    const { processo, erro } = await servico.iniciarFrida(['-U', '-f', pacote, '-l', script, '--runtime=v8']);
    if (erro) return { success: false, error: erro };
    acompanharOFrida(servico, processo);
    servico._fridaProcess = processo;
    return { success: true, message: `⚡ Frida injected into ${appName} (${pacote}). Camera replaced!`, package: pacote };
  } catch (err) {
    console.error('[Frida] fridaInject error:', err);
    return { success: false, error: err.message };
  }
}

module.exports = { injetarFrida, conferirCelularNoAdb, iniciarProcessoDoFrida };
