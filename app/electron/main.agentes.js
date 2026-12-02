const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { spawn } = require('child_process');
const { app, ipcMain, dialog } = require('electron');

const MENSAGEM_SEM_ESTUDIO = 'Studio Controller not initialized';
const MENSAGEM_SEM_MOTOR_DO_GEMINI = 'Engine not available';
const MENSAGEM_SEM_SCRIPT_DO_ESTUDIO = 'webui-user.bat not found in selected folder';
const MENSAGEM_DA_PASTA_INVALIDA = 'Invalid Stable Diffusion path';
const ENDERECO_DO_ESTUDIO = 'http://127.0.0.1:7860/sdapi/v1/options';
const MILISSEGUNDOS_ENTRE_CONFERENCIAS_DO_ESTUDIO = 3000;
const CONFERENCIAS_ATE_O_TEMPO_ESGOTAR = 120;

const COMANDO_DO_ESTUDIO_NO_MAC = { programa: '/bin/bash', script: 'webui.sh', argumentos: ['webui.sh', '--api'] };
const COMANDO_DO_ESTUDIO_NO_WINDOWS = {
  programa: 'cmd.exe', script: 'webui-user.bat', argumentos: ['/c', 'webui-user.bat', '--api', '--xformers'],
};

let contexto = null;
let processoDoEstudio = null;
let motorDoGemini = null;

function janelaViva() {
  const janela = contexto.janela();
  return janela && !janela.isDestroyed() ? janela : null;
}

const motorIndisponivel = () => ({ success: false, error: MENSAGEM_SEM_MOTOR_DO_GEMINI });
const falhaDoServico = (erro) => ({ success: false, error: erro.message });

async function executarEdicaoDoEstudio(evento, dados) {
  const controlador = app.novaStudioController;
  if (!controlador) return { success: false, error: MENSAGEM_SEM_ESTUDIO };
  return await controlador.executeEdit(dados);
}

async function escolherPastaDoStableDiffusion() {
  const escolhida = dialog.showOpenDialogSync(contexto.janela(), {
    title: 'Selecionar Pasta do Stable Diffusion',
    properties: ['openDirectory'],
  });
  return escolhida ? escolhida[0] : null;
}

const comandoDoEstudio = () => (process.platform === 'darwin' ? COMANDO_DO_ESTUDIO_NO_MAC : COMANDO_DO_ESTUDIO_NO_WINDOWS);

function problemaDaPastaDoEstudio(pasta) {
  if (!pasta || !fs.existsSync(pasta)) return MENSAGEM_DA_PASTA_INVALIDA;
  if (!fs.existsSync(path.join(pasta, comandoDoEstudio().script))) return MENSAGEM_SEM_SCRIPT_DO_ESTUDIO;
  return null;
}

function subirProcessoDoEstudio(pasta) {
  const comando = comandoDoEstudio();
  processoDoEstudio = spawn(comando.programa, comando.argumentos, { cwd: pasta, detached: true, stdio: 'ignore' });
  processoDoEstudio.unref();
}

function avisarEstadoDoEstudio(espera, status) {
  clearInterval(espera.intervalo);
  contexto.janela().webContents.send('studio:engine-status', { status });
}

async function avisarSeOEstudioSubiu(espera) {
  const resposta = await axios.get(ENDERECO_DO_ESTUDIO, { timeout: 1000 });
  if (resposta.status === 200) avisarEstadoDoEstudio(espera, 'LIVE');
}

async function conferirOEstudio(espera) {
  espera.conferencias++;
  try {
    await avisarSeOEstudioSubiu(espera);
  } catch (e) { }
  if (espera.conferencias > CONFERENCIAS_ATE_O_TEMPO_ESGOTAR) avisarEstadoDoEstudio(espera, 'TIMEOUT');
}

function esperarPeloEstudio() {
  const espera = { conferencias: 0, intervalo: null };
  espera.intervalo = setInterval(() => conferirOEstudio(espera), MILISSEGUNDOS_ENTRE_CONFERENCIAS_DO_ESTUDIO);
}

async function subirOMotorDoEstudio(evento, pasta) {
  const problema = problemaDaPastaDoEstudio(pasta);
  if (problema) return { success: false, error: problema };
  try {
    subirProcessoDoEstudio(pasta);
    esperarPeloEstudio();
    return { success: true };
  } catch (e) {
    return falhaDoServico(e);
  }
}

async function lerEstadoDoMotorDoEstudio() {
  try {
    const resposta = await axios.get(ENDERECO_DO_ESTUDIO, { timeout: 500 });
    return { status: resposta.status === 200 ? 'LIVE' : 'OFFLINE' };
  } catch (e) {
    return { status: 'OFFLINE' };
  }
}

function abrirOEstudioNaInterface(evento, valor) {
  const janela = janelaViva();
  if (janela) janela.webContents.send('open-studio', valor);
}

const modelosDaContaDoGemini = () => ({
  models: motorDoGemini.AVAILABLE_MODELS,
  selectedModel: motorDoGemini.getSelectedModel(),
});

const estadoDaContaDoGemini = () => ({ ...motorDoGemini.getAuthStatus(), ...modelosDaContaDoGemini() });
const estadoDaContaDoGeminiSemLogin = () => ({ isLoggedIn: false, email: null, ...modelosDaContaDoGemini() });

function avisarMudancaDaContaDoGemini(montarEstado) {
  const janela = janelaViva();
  if (janela) janela.webContents.send('gemini-account:status-changed', montarEstado());
}

async function lerEstadoDaContaDoGemini() {
  if (!motorDoGemini) return { isLoggedIn: false, email: null, models: [], selectedModel: null };
  return estadoDaContaDoGemini();
}

async function entrarNaContaDoGemini() {
  if (!motorDoGemini) return motorIndisponivel();
  try {
    const resultado = await motorDoGemini.openGoogleLoginWindow(contexto.janela());
    avisarMudancaDaContaDoGemini(estadoDaContaDoGemini);
    return resultado;
  } catch (e) {
    return falhaDoServico(e);
  }
}

async function sairDaContaDoGemini() {
  if (!motorDoGemini) return motorIndisponivel();
  const resultado = await motorDoGemini.logoutSession();
  avisarMudancaDaContaDoGemini(estadoDaContaDoGeminiSemLogin);
  return resultado;
}

async function escolherModeloDoGemini(evento, modelo) {
  if (!motorDoGemini) return false;
  motorDoGemini.setSelectedModel(modelo);
  return true;
}

async function enviarMensagemAoGemini(evento, mensagem) {
  if (!motorDoGemini) return motorIndisponivel();
  try {
    return await motorDoGemini.sendMessage(mensagem);
  } catch (e) {
    return falhaDoServico(e);
  }
}

function carregarMotorDoGemini() {
  try {
    return require('./services/gemini-browser-engine');
  } catch (e) {
    console.warn('[Main] GeminiBrowserEngine not available:', e.message);
    return null;
  }
}

function registrarEstudio() {
  ipcMain.handle('studio:execute-edit', executarEdicaoDoEstudio);
  ipcMain.handle('studio:select-sd-path', escolherPastaDoStableDiffusion);
  ipcMain.handle('studio:boot-engine', subirOMotorDoEstudio);
  ipcMain.handle('studio:get-engine-status', lerEstadoDoMotorDoEstudio);
  ipcMain.on('studio:open', abrirOEstudioNaInterface);
}

function registrarContaDoGemini() {
  motorDoGemini = carregarMotorDoGemini();
  ipcMain.handle('gemini-account:status', lerEstadoDaContaDoGemini);
  ipcMain.handle('gemini-account:login', entrarNaContaDoGemini);
  ipcMain.handle('gemini-account:logout', sairDaContaDoGemini);
  ipcMain.handle('gemini-account:set-model', escolherModeloDoGemini);
  ipcMain.handle('gemini-account:send-message', enviarMensagemAoGemini);
}

function registrarAgentes(contextoDoMain) {
  contexto = contextoDoMain;
  registrarEstudio();
  registrarContaDoGemini();
}

module.exports = { registrarAgentes };
