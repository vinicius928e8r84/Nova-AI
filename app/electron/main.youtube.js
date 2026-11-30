const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, ipcMain, shell } = require('electron');
const pythonRuntime = require('./services/python-runtime');
const { getSecretKeyPath } = require('./main.caminhos');

const PASTA_DO_YOUTUBE = path.join(__dirname, '..', 'youtube_auto');
const ARQUIVO_ENV = path.join(PASTA_DO_YOUTUBE, '.env');
const ARQUIVO_CLIENT_SECRET = path.join(PASTA_DO_YOUTUBE, 'client_secret.json');
const PASTA_DAS_EXPORTACOES = path.join(PASTA_DO_YOUTUBE, 'exports');
const SCRIPT_DO_PIPELINE = path.join(PASTA_DO_YOUTUBE, 'pipeline.py');

const ENV_PADRAO = 'VIDEO_DIR=./videos\nDEFAULT_PRIVACY=private\nDEFAULT_CATEGORY=22\nWHISPER_MODEL=base\n';
const ERRO_AO_CRIAR_A_PASTA = 'Failed to create youtube_auto folder. Permission denied.';
const ERRO_AO_GRAVAR_O_ENV = 'Failed to write .env file. Permission denied.';
const ERRO_NO_JSON_DO_CLIENT_SECRET = 'Invalid JSON format in client_secret.json. Please check your copy-paste.';
const ERRO_AO_GRAVAR_O_CLIENT_SECRET = 'Failed to write client_secret.json. Permission denied.';
const ERRO_SEM_PIPELINE = 'The original installer does not include youtube_auto/pipeline.py.';
const ERRO_SEM_ORIGEM_DO_KLING = 'Arquivo de origem não encontrado.';
const ERRO_SEM_CONTROLADOR_HUMANO = 'Controller not initialized';
const CHAT_PADRAO_DO_DOWNLOAD = 'self';
const TENTATIVA_DO_REENVIO = 2;
const MARCA_DE_METADADOS = '[[METADATA_JSON]]';
const MARCA_DO_VIDEO = '[[VIDEO_PATH]]';
const CANAL_DE_STATUS_DO_PIPELINE = 'youtube-pipeline-status';

const falha = (error) => ({ success: false, error });
const falhaDoServico = (erro) => falha(erro.message);

async function estatisticasDoYtdl() {
  return { totalDownloads: 0 };
}

async function baixarAutomaticamente(evento, { searchQuery, format, type, chatId }) {
  if (!app.ytdlpManager) return false;
  await app.ytdlpManager.smartDownload(searchQuery, format, type, chatId || CHAT_PADRAO_DO_DOWNLOAD);
  return true;
}

async function confirmarDownloadInteligente(evento, mensagem) {
  if (!app.ytdlpManager) return false;
  return await app.ytdlpManager.handleConfirmation(mensagem);
}

async function buscarUrlNoYoutube(evento, consulta) {
  if (!app.agentSwarmController) return null;
  return await app.agentSwarmController.executeVisibleYouTubeDownload(consulta);
}

async function baixarComNovaHuman(evento, { query, attempt = 1 }) {
  if (!app.novaHumanController) return falha(ERRO_SEM_CONTROLADOR_HUMANO);
  return await app.novaHumanController.executeHumanDownload(query, attempt);
}

async function tentarDeNovoComNovaHuman(evento, query) {
  if (!app.novaHumanController) return;
  await app.novaHumanController.executeHumanDownload(query, TENTATIVA_DO_REENVIO);
}

async function iniciarDownloadManual(evento, { url, format, type }) {
  if (!app.ytdlpManager) return false;
  await app.ytdlpManager.manualDownload(url, format, type);
  return true;
}

async function cancelarDownloadManual() {
  if (!app.ytdlpManager) return false;
  return app.ytdlpManager.cancelManualDownload();
}

async function abrirPastaDosDownloads() {
  try {
    const pasta = path.join(os.homedir(), 'Downloads', 'Nova Downloads');
    if (!fs.existsSync(pasta)) fs.mkdirSync(pasta, { recursive: true });
    shell.showItemInFolder(pasta);
    return true;
  } catch (_) {
    return false;
  }
}

function criarPastaDoYoutube() {
  if (fs.existsSync(PASTA_DO_YOUTUBE)) return null;
  try {
    fs.mkdirSync(PASTA_DO_YOUTUBE, { recursive: true });
    return null;
  } catch (_) {
    return falha(ERRO_AO_CRIAR_A_PASTA);
  }
}

function definirNoEnv(conteudo, nome, valor) {
  const linha = `${nome}=${valor}`;
  if (!conteudo.includes(`${nome}=`)) return `${conteudo}\n${linha}`;
  return conteudo.replace(new RegExp(`${nome}=.*`, 'g'), linha);
}

function conteudoDoEnv(valores) {
  const atual = fs.existsSync(ARQUIVO_ENV) ? fs.readFileSync(ARQUIVO_ENV, 'utf8') : ENV_PADRAO;
  return valores
    .filter(([, valor]) => valor !== undefined)
    .reduce((conteudo, [nome, valor]) => definirNoEnv(conteudo, nome, valor), atual);
}

function salvarEnvDoYoutube(geminiKey, selectedVideoPath, selectedThumbnailPath) {
  if (geminiKey === undefined) return null;
  const conteudo = conteudoDoEnv([
    ['GEMINI_API_KEY', geminiKey],
    ['SELECTED_VIDEO_PATH', selectedVideoPath],
    ['SELECTED_THUMBNAIL_PATH', selectedThumbnailPath],
  ]);
  try {
    fs.writeFileSync(ARQUIVO_ENV, conteudo);
    return null;
  } catch (_) {
    return falha(ERRO_AO_GRAVAR_O_ENV);
  }
}

function jsonValido(texto) {
  try {
    JSON.parse(texto);
    return true;
  } catch (_) {
    return false;
  }
}

function salvarClientSecret(clientSecret) {
  if (clientSecret === undefined || clientSecret.trim().length === 0) return null;
  if (!jsonValido(clientSecret)) return falha(ERRO_NO_JSON_DO_CLIENT_SECRET);
  try {
    fs.writeFileSync(ARQUIVO_CLIENT_SECRET, clientSecret);
    return null;
  } catch (_) {
    return falha(ERRO_AO_GRAVAR_O_CLIENT_SECRET);
  }
}

async function salvarConfiguracaoDoYoutube(evento, { geminiKey, clientSecret, selectedVideoPath, selectedThumbnailPath }) {
  try {
    const falhaNaPasta = criarPastaDoYoutube();
    if (falhaNaPasta) return falhaNaPasta;
    const falhaNoEnv = salvarEnvDoYoutube(geminiKey, selectedVideoPath, selectedThumbnailPath);
    if (falhaNoEnv) return falhaNoEnv;
    return salvarClientSecret(clientSecret) || { success: true };
  } catch (e) {
    console.error('Failed to save YouTube settings:', e);
    return falha(`System error: ${e.message}`);
  }
}

function valorDoEnv(conteudo, nome) {
  const achado = conteudo.match(new RegExp(`${nome}=(.*)`));
  return achado ? achado[1].trim() : '';
}

function lerClientSecret() {
  return fs.existsSync(ARQUIVO_CLIENT_SECRET) ? fs.readFileSync(ARQUIVO_CLIENT_SECRET, 'utf8') : '';
}

async function lerConfiguracaoDoYoutube() {
  try {
    const env = fs.existsSync(ARQUIVO_ENV) ? fs.readFileSync(ARQUIVO_ENV, 'utf8') : '';
    return {
      geminiKey: valorDoEnv(env, 'GEMINI_API_KEY'),
      clientSecret: lerClientSecret(),
      selectedVideoPath: valorDoEnv(env, 'SELECTED_VIDEO_PATH'),
      selectedThumbnailPath: valorDoEnv(env, 'SELECTED_THUMBNAIL_PATH'),
    };
  } catch (_) {
    return { geminiKey: '', clientSecret: '' };
  }
}

function ehArquivo(caminho) {
  try {
    return fs.statSync(caminho).isFile();
  } catch (_) {
    return false;
  }
}

function descreverExportacao(nome) {
  const caminho = path.join(PASTA_DAS_EXPORTACOES, nome);
  const estatisticas = fs.statSync(caminho);
  return { name: nome, path: caminho, size: estatisticas.size, created: estatisticas.birthtime.toISOString() };
}

const criadoMaisRecentePrimeiro = (a, b) => new Date(b.created).getTime() - new Date(a.created).getTime();

async function listarArquivosExportados() {
  try {
    if (!fs.existsSync(PASTA_DAS_EXPORTACOES)) {
      fs.mkdirSync(PASTA_DAS_EXPORTACOES, { recursive: true });
      return [];
    }
    return fs.readdirSync(PASTA_DAS_EXPORTACOES)
      .filter((nome) => ehArquivo(path.join(PASTA_DAS_EXPORTACOES, nome)))
      .map(descreverExportacao)
      .sort(criadoMaisRecentePrimeiro);
  } catch (e) {
    console.error('Error fetching exported files:', e);
    return [];
  }
}

function destinoSemSobrescrever(pasta, origem) {
  const nome = path.basename(origem);
  const extensao = path.extname(nome);
  const base = path.basename(origem, extensao);
  let destino = path.join(pasta, nome);
  for (let tentativa = 2; fs.existsSync(destino); tentativa++) destino = path.join(pasta, `${base}-${tentativa}${extensao}`);
  return destino;
}

async function salvarVideoDoKling(evento, pedido = {}) {
  try {
    const origem = String(pedido.sourcePath || '').replace(/^file:\/*/, '/');
    if (!origem || !fs.existsSync(origem)) return falha(ERRO_SEM_ORIGEM_DO_KLING);
    const destino = destinoSemSobrescrever(app.getPath('downloads'), origem);
    fs.copyFileSync(origem, destino);
    shell.showItemInFolder(destino);
    return { success: true, path: destino };
  } catch (err) {
    console.error('[Main] Kling save video error:', err);
    return falhaDoServico(err);
  }
}

function avisarProgressoDoKling(evento, progresso) {
  if (evento?.sender && !evento.sender.isDestroyed()) evento.sender.send('kling:progress', progresso);
}

function criarConversorDeImagemEmVideo(servico) {
  return async function converterImagemEmVideo(evento, pedido = {}) {
    try {
      console.info('[Main] Kling Picture-to-Video conversion requested:', pedido.prompt);
      return await servico.convertPictureToVideo({ ...pedido, onProgress: (progresso) => avisarProgressoDoKling(evento, progresso) });
    } catch (err) {
      console.error('[Main] Kling video conversion error:', err);
      return falhaDoServico(err);
    }
  };
}

function chaveDoGeminiDoPipeline() {
  const doAmbiente = process.env.GEMINI_API_KEY || '';
  try {
    const arquivo = getSecretKeyPath();
    if (!fs.existsSync(arquivo)) return doAmbiente;
    const segredo = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    return segredo.apiKey || segredo.geminiKey || doAmbiente;
  } catch (_) {
    return doAmbiente;
  }
}

function pedidoDoPipeline(args) {
  const { phase, uploadMode, videoPath, thumbnailPath, hints, metadata } = args;
  return { phase: phase || 'full', uploadMode: uploadMode || 'existing', videoPath, thumbnailPath, hints, metadata };
}

function gravarArgumentosDoPipeline(pedido) {
  const argumentos = { ...pedido, geminiApiKey: chaveDoGeminiDoPipeline() };
  const arquivo = path.join(os.tmpdir(), `nova_yt_args_${Date.now()}.json`);
  fs.writeFileSync(arquivo, JSON.stringify(argumentos), 'utf8');
  return arquivo;
}

function lerMetadadosDaLinha(linha, resultado) {
  try {
    resultado.metadata = JSON.parse(linha.split(MARCA_DE_METADADOS)[1].trim());
  } catch (e) {
    console.error('Failed to parse metadata JSON', e);
  }
}

function lerCaminhoDoVideoDaLinha(linha, resultado) {
  resultado.videoPath = linha.split(MARCA_DO_VIDEO)[1].trim();
}

function repassarStatusDaLinha(linha, evento) {
  try {
    const status = JSON.parse(linha.trim());
    if (status.status && status.message) evento.sender.send(CANAL_DE_STATUS_DO_PIPELINE, status);
  } catch (_) {}
}

function interpretarLinhaDoPipeline(linha, evento, resultado) {
  if (!linha.trim()) return;
  if (linha.includes(MARCA_DE_METADADOS)) return lerMetadadosDaLinha(linha, resultado);
  if (linha.includes(MARCA_DO_VIDEO)) return lerCaminhoDoVideoDaLinha(linha, resultado);
  repassarStatusDaLinha(linha, evento);
}

function criarLeitorDaSaidaDoPipeline(evento, resultado) {
  return function lerSaidaDoPipeline(data) {
    const saida = data.toString();
    console.info(`[YouTube Auto]: ${saida}`);
    for (const linha of saida.split('\n')) interpretarLinhaDoPipeline(linha, evento, resultado);
  };
}

function registrarErroDoPython(data) {
  console.error(`[YouTube Auto Error]: ${data}`);
}

function criarAvisoDeFalhaDoPipeline(evento, resolver) {
  return function avisarFalhaDoPipeline(err) {
    console.error(`[YouTube Auto Spawn Error]: ${err}`);
    evento.sender.send(CANAL_DE_STATUS_DO_PIPELINE, { status: 'error', message: `Spawn Error: ${err.message}` });
    resolver(falhaDoServico(err));
  };
}

function respostaDoPipeline(codigo, resultado) {
  if (codigo === 0) return { success: true, metadata: resultado.metadata, videoPath: resultado.videoPath };
  return falha(`Process exited with code ${codigo}`);
}

function criarFechamentoDoPipeline(arquivoDeArgumentos, resultado, resolver) {
  return function fecharPipeline(codigo) {
    try { fs.unlinkSync(arquivoDeArgumentos); } catch (_) {}
    resolver(respostaDoPipeline(codigo, resultado));
  };
}

function ligarProcessoDoPipeline(processo, evento, arquivoDeArgumentos, resolver) {
  const resultado = { metadata: null, videoPath: null };
  processo.stdout.on('data', criarLeitorDaSaidaDoPipeline(evento, resultado));
  processo.stderr.on('data', registrarErroDoPython);
  processo.on('error', criarAvisoDeFalhaDoPipeline(evento, resolver));
  processo.on('close', criarFechamentoDoPipeline(arquivoDeArgumentos, resultado, resolver));
}

function iniciarPipelineDoYoutube(evento, args, resolver) {
  const pedido = pedidoDoPipeline(args);
  if (!fs.existsSync(SCRIPT_DO_PIPELINE)) return resolver(falha(ERRO_SEM_PIPELINE));
  const arquivoDeArgumentos = gravarArgumentosDoPipeline(pedido);
  const { exec } = require('child_process');
  const comando = `"${pythonRuntime.python()}" "${SCRIPT_DO_PIPELINE}" --args-file "${arquivoDeArgumentos}"`;
  const processo = exec(comando, { cwd: PASTA_DO_YOUTUBE, windowsHide: true });
  ligarProcessoDoPipeline(processo, evento, arquivoDeArgumentos, resolver);
}

async function rodarPipelineDoYoutube(evento, args = {}) {
  return new Promise((resolver) => {
    try {
      iniciarPipelineDoYoutube(evento, args, resolver);
    } catch (e) {
      console.error('Failed to run YouTube pipeline:', e);
      resolver(falhaDoServico(e));
    }
  });
}

function registrarYoutube() {
  ipcMain.handle('get-ytdl-stats', estatisticasDoYtdl);
  ipcMain.handle('start-autonomous-download', baixarAutomaticamente);
  ipcMain.handle('smart-ytdl-check-confirm', confirmarDownloadInteligente);
  ipcMain.handle('fetch-youtube-url', buscarUrlNoYoutube);
  ipcMain.handle('direct-nova-download', baixarComNovaHuman);
  ipcMain.on('retry-human-download', tentarDeNovoComNovaHuman);
  ipcMain.handle('save-youtube-settings', salvarConfiguracaoDoYoutube);
  ipcMain.handle('get-youtube-settings', lerConfiguracaoDoYoutube);
  ipcMain.handle('get-exported-files', listarArquivosExportados);

  const KlingVideoService = require('./services/kling-video-service');
  const servicoDoKling = new KlingVideoService(app);
  ipcMain.handle('kling:save-video', salvarVideoDoKling);
  ipcMain.handle('kling:convert-picture-to-video', criarConversorDeImagemEmVideo(servicoDoKling));

  ipcMain.handle('run-youtube-pipeline', rodarPipelineDoYoutube);
  ipcMain.handle('start-manual-download', iniciarDownloadManual);
  ipcMain.handle('cancel-manual-download', cancelarDownloadManual);
  ipcMain.handle('open-downloader-folder', abrirPastaDosDownloads);
}

module.exports = { registrarYoutube };
