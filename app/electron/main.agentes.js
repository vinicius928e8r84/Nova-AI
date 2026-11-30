const fs = require('fs');
const os = require('os');
const path = require('path');
const axios = require('axios');
const { spawn } = require('child_process');
const { app, ipcMain, dialog, shell } = require('electron');
const { getChildAgentModelPath, getChildAgentKeyPath } = require('./main.caminhos');

const MENSAGEM_SEM_ANTIGRAVITY = 'Antigravity Controller not initialized';
const MENSAGEM_SEM_ESTUDIO = 'Studio Controller not initialized';
const MENSAGEM_SEM_MOTOR_DO_GEMINI = 'Engine not available';
const MENSAGEM_SEM_SCRIPT_DO_ESTUDIO = 'webui-user.bat not found in selected folder';
const MENSAGEM_DA_PASTA_INVALIDA = 'Invalid Stable Diffusion path';
const AVISO_DE_COMANDO = 'ui-command-trigger';
const AVISO_DE_ACAO = 'nova-action';
const MODELO_PADRAO_DO_AGENTE_FILHO = 'gemini-3.8-flash';
const TAMANHO_DA_CHAVE_CURTA = 20;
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

const semAntigravity = () => ({ success: false, error: MENSAGEM_SEM_ANTIGRAVITY });
const motorIndisponivel = () => ({ success: false, error: MENSAGEM_SEM_MOTOR_DO_GEMINI });
const falhaDoServico = (erro) => ({ success: false, error: erro.message });

function focarAJanela() {
  const janela = janelaViva();
  if (!janela) return;
  janela.show();
  janela.focus();
}

async function prepararPedidoNoAntigravity(evento, { prompt }) {
  const controlador = app.antigravityController;
  if (!controlador) return semAntigravity();
  return await controlador.preparePrompt(prompt);
}

async function confirmarPedidoNoAntigravity() {
  const controlador = app.antigravityController;
  if (!controlador) return semAntigravity();
  return { success: await controlador.confirmAndExecute() };
}

async function cancelarPedidoNoAntigravity() {
  const controlador = app.antigravityController;
  if (!controlador) return { success: false };
  controlador.pendingPrompt = null;
  controlador.stopMonitoring();
  controlador.log('Pending prompt cancelled by user.');
  controlador.restoreWindow();
  await controlador.minimizeEditor();
  return { success: true };
}

async function minimizarEditorDoAntigravity() {
  const controlador = app.antigravityController;
  if (!controlador) return { success: false };
  controlador.stopMonitoring();
  controlador.restoreWindow();
  return { success: await controlador.minimizeEditor() };
}

function criarAcaoDoEditorDoAntigravity(acao) {
  return async function executarAcaoDoEditor() {
    const controlador = app.antigravityController;
    if (!controlador) return { success: false };
    return { success: await controlador[acao]() };
  };
}

const fecharEditorDoAntigravity = criarAcaoDoEditorDoAntigravity('closeEditor');
const maximizarEditorDoAntigravity = criarAcaoDoEditorDoAntigravity('maximizeEditor');

function alternarMaximizacao(janela) {
  if (janela.isMaximized()) janela.unmaximize();
  else janela.maximize();
}

function mostrarERestaurar(janela) {
  janela.show();
  janela.restore();
}

const comandoDaInterface = (dados) => (janela) => janela.webContents.send(AVISO_DE_COMANDO, dados);
const acaoDaInterface = (dados) => (janela) => janela.webContents.send(AVISO_DE_ACAO, dados);
const sensor = (type, action) => comandoDaInterface({ component: 'sensors', type, action });

function abrirPastaDosDownloadsDoNova() {
  shell.openPath(path.join(os.homedir(), 'Downloads', 'Nova Downloads'));
}

function tocarVideoDoYoutube(janela, dados) {
  if (!dados.videoId) return;
  janela.webContents.send(AVISO_DE_COMANDO, { component: 'youtube', action: 'play', videoId: dados.videoId });
  console.info('[Main] Nova Player: Playing videoId:', dados.videoId);
}

const ACOES_DO_NOVA_SELF = new Map([
  ['window-minimize', (janela) => janela.minimize()],
  ['window-maximize', alternarMaximizacao],
  ['window-restore', (janela) => janela.restore()],
  ['mic-on', sensor('mic', 'turn_on')],
  ['mic-off', sensor('mic', 'turn_off')],
  ['camera-on', sensor('camera', 'turn_on')],
  ['camera-off', sensor('camera', 'turn_off')],
  ['camera-snapshot', comandoDaInterface({ component: 'camera', action: 'snapshot' })],
  ['mood-detect-on', comandoDaInterface({ component: 'camera', action: 'mood-detect' })],
  ['screen-mirror-on', sensor('screen', 'turn_on')],
  ['screen-mirror-off', sensor('screen', 'turn_off')],
  ['downloader-open', comandoDaInterface({ component: 'downloader', action: 'open' })],
  ['downloader-close', comandoDaInterface({ component: 'downloader', action: 'close' })],
  ['downloader-folder', abrirPastaDosDownloadsDoNova],
  ['chat-open', comandoDaInterface({ component: 'window', action: 'chat_open' })],
  ['chat-close', comandoDaInterface({ component: 'window', action: 'chat_close' })],
  ['chat-clear', acaoDaInterface({ component: 'chat', action: 'clear' })],
  ['agentic-mode-on', acaoDaInterface({ component: 'agentic', action: 'on' })],
  ['agentic-mode-off', acaoDaInterface({ component: 'agentic', action: 'off' })],
  ['voice-male', acaoDaInterface({ component: 'voice', action: 'male' })],
  ['voice-female', acaoDaInterface({ component: 'voice', action: 'female' })],
  ['analytics-open', acaoDaInterface({ component: 'analytics', action: 'open' })],
  ['history-open', acaoDaInterface({ component: 'history', action: 'open' })],
  ['youtube-play', tocarVideoDoYoutube],
]);

function executarAcaoDoNovaSelf(evento, dados) {
  const janela = janelaViva();
  if (!janela) return;
  const acao = ACOES_DO_NOVA_SELF.get(dados.action);
  if (acao) acao(janela, dados);
}

const ACOES_DA_JANELA = new Map([
  ['minimize', (janela) => janela.minimize()],
  ['maximize', alternarMaximizacao],
  ['fullscreen', (janela) => janela.setFullScreen(!janela.isFullScreen())],
  ['restore', mostrarERestaurar],
  ['close', (janela) => janela.close()],
]);

async function executarComandoDaInterface(evento, pedido) {
  const janela = janelaViva();
  if (!janela) return false;
  if (pedido.component === 'window') {
    const acao = ACOES_DA_JANELA.get(pedido.action);
    if (acao) acao(janela);
  }
  janela.webContents.send(AVISO_DE_COMANDO, pedido);
  return true;
}

function registrarLogDoSistemaNaInterface(evento, { text }) {
  const janela = janelaViva();
  if (!janela) return;
  const hora = new Date().toLocaleTimeString([], { hour12: false });
  janela.webContents.send('swarm:log', { agent: 'nova', text: `[${hora}] [NOVA] → ${text}` });
}

async function mudarEstadoDoAgenteDoEnxame(evento, { agentId, status, progress }) {
  const enxame = app.agentSwarmController;
  if (!enxame) return false;
  enxame.setStatus(agentId, status, progress);
  return true;
}

async function registrarLogDoAgenteDoEnxame(evento, { agent, text }) {
  const enxame = app.agentSwarmController;
  if (!enxame) return false;
  enxame.log(agent, text);
  return true;
}

const lerJson = (caminho) => JSON.parse(fs.readFileSync(caminho, 'utf8'));
const ehChaveDedicada = (chave) => chave && chave.length > TAMANHO_DA_CHAVE_CURTA;

function lerModeloDoAgenteFilho(configuracao) {
  const caminho = getChildAgentModelPath();
  if (!fs.existsSync(caminho)) return;
  configuracao.model = lerJson(caminho).model || MODELO_PADRAO_DO_AGENTE_FILHO;
}

function lerChaveDoAgenteFilho(configuracao) {
  const caminho = getChildAgentKeyPath();
  if (!fs.existsSync(caminho)) return;
  const { apiKey } = lerJson(caminho);
  if (!ehChaveDedicada(apiKey)) return;
  configuracao.apiKey = apiKey;
  console.info('[Swarm] Using dedicated child-agent API key.');
}

const primeiraChaveDaGroq = (dados) => dados.apiKey || dados.groqKey || dados.key || '';

function lerChaveDaGroq(configuracao) {
  const caminho = path.join(app.getPath('userData'), 'groq_key.json');
  if (!fs.existsSync(caminho)) return;
  configuracao.groqKey = primeiraChaveDaGroq(lerJson(caminho));
  if (configuracao.groqKey) console.info('[Swarm] Groq fallback key loaded.');
}

function lerConfiguracaoDoAgenteFilho(chaveDoPedido) {
  const configuracao = { model: MODELO_PADRAO_DO_AGENTE_FILHO, apiKey: chaveDoPedido, groqKey: '' };
  try {
    lerModeloDoAgenteFilho(configuracao);
    lerChaveDoAgenteFilho(configuracao);
    lerChaveDaGroq(configuracao);
  } catch (e) { }
  return configuracao;
}

async function executarFluxoDoEnxame(evento, { command, apiKey, isDelegated }) {
  try {
    const enxame = contexto.enxame();
    if (!enxame) {
      console.warn('[Swarm] Controller not initialized yet.');
      return { handled: false };
    }
    const configuracao = lerConfiguracaoDoAgenteFilho(apiKey);
    const opcoes = { model: configuracao.model, groqKey: configuracao.groqKey };
    return await enxame.executeWorkflow(command, configuracao.apiKey, isDelegated, opcoes);
  } catch (e) {
    console.error('[Swarm] Error:', e);
    return { handled: false, error: e.message };
  }
}

function cancelarEnxame() {
  const enxame = contexto.enxame();
  if (enxame) enxame.cancel();
}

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

function registrarInterface() {
  ipcMain.handle('focus-app', focarAJanela);
  ipcMain.on('nova-self', executarAcaoDoNovaSelf);
  ipcMain.handle('execute-ui-command', executarComandoDaInterface);
  ipcMain.on('trigger-system-log', registrarLogDoSistemaNaInterface);
}

function registrarAntigravity() {
  ipcMain.handle('antigravity:prepare', prepararPedidoNoAntigravity);
  ipcMain.handle('antigravity:confirm', confirmarPedidoNoAntigravity);
  ipcMain.handle('antigravity:cancel', cancelarPedidoNoAntigravity);
  ipcMain.handle('antigravity:close', fecharEditorDoAntigravity);
  ipcMain.handle('antigravity:minimize', minimizarEditorDoAntigravity);
  ipcMain.handle('antigravity:maximize', maximizarEditorDoAntigravity);
}

function registrarEnxame() {
  ipcMain.handle('trigger-swarm-status', mudarEstadoDoAgenteDoEnxame);
  ipcMain.handle('trigger-swarm-log', registrarLogDoAgenteDoEnxame);
  ipcMain.handle('trigger-swarm', executarFluxoDoEnxame);
  ipcMain.on('cancel-swarm', cancelarEnxame);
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
  registrarInterface();
  registrarAntigravity();
  registrarEnxame();
  registrarEstudio();
  registrarContaDoGemini();
}

module.exports = { registrarAgentes };
