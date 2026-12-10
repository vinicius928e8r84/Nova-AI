const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, dialog, shell, ipcMain } = require('electron');

const FILTRO_DE_MIDIA = [{ name: 'Media Files', extensions: ['mp4', 'mkv', 'avi', 'jpg', 'jpeg', 'png'] }];
const FILTRO_DE_AUDIO_WAV = [{ name: 'Audio Files', extensions: ['wav'] }];
const FILTRO_DE_VIDEOS = [{ name: 'Videos', extensions: ['mp4', 'mkv', 'mov'] }];
const FILTRO_DE_AUDIOS = [{ name: 'Audio', extensions: ['mp3', 'wav', 'aac'] }];
const FILTRO_DE_IMAGENS = [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png'] }];

const FILTROS_POR_TIPO_DE_MIDIA = new Map([['video', FILTRO_DE_VIDEOS], ['audio', FILTRO_DE_AUDIOS]]);

function escolherNaJanelaPrincipal(janelaPrincipal) {
  return async function escolher(evento, opcoes) {
    const janela = janelaPrincipal();
    if (!janela) return null;
    const resultado = await dialog.showOpenDialog(janela, opcoes || { properties: ['openFile'] });
    return resultado.canceled ? null : resultado;
  };
}

function escolherUmArquivoNaJanelaPrincipal(janelaPrincipal, filtros) {
  return async function escolher() {
    const janela = janelaPrincipal();
    if (!janela) return null;
    const resultado = await dialog.showOpenDialog(janela, { properties: ['openFile'], filters: filtros });
    return resultado.canceled ? null : resultado.filePaths[0];
  };
}

async function escolherUmCaminho(opcoes) {
  const resultado = await dialog.showOpenDialog(opcoes);
  if (!resultado.canceled && resultado.filePaths.length > 0) return resultado.filePaths[0];
  return null;
}

async function escolherVariosCaminhos(opcoes) {
  const resultado = await dialog.showOpenDialog(opcoes);
  if (!resultado.canceled && resultado.filePaths.length > 0) return resultado.filePaths;
  return null;
}

function escolherArquivoDeMidia(evento, tipo) {
  const filtros = FILTROS_POR_TIPO_DE_MIDIA.get(tipo) || FILTRO_DE_IMAGENS;
  return escolherUmCaminho({ properties: ['openFile'], filters: filtros });
}

function escolherPasta() {
  return escolherUmCaminho({ properties: ['openDirectory'] });
}

function escolherVariasMidias(evento, tipo) {
  const filtros = tipo === 'video' ? FILTRO_DE_VIDEOS : FILTRO_DE_AUDIOS;
  return escolherVariosCaminhos({ properties: ['openFile', 'multiSelections'], filters: filtros });
}

async function abrirArquivo(evento, caminho) {
  try {
    const erro = await shell.openPath(caminho);
    if (!erro) return true;
    console.error('Failed to open file:', erro);
    return false;
  } catch (erro) {
    console.error('Failed to open file exception:', erro);
    return false;
  }
}

async function apagarArquivo(evento, caminho) {
  try {
    if (fs.existsSync(caminho)) fs.unlinkSync(caminho);
    return true;
  } catch (erro) {
    console.error('Error deleting file:', erro);
    return false;
  }
}

async function salvarVideo(evento, origem, nome) {
  try {
    const { filePath } = await dialog.showSaveDialog(BrowserWindow.getFocusedWindow(), {
      title: 'Salvar Vídeo',
      defaultPath: nome,
      filters: [{ name: 'Videos', extensions: ['mp4'] }],
    });
    if (!filePath) return false;
    fs.copyFileSync(origem, filePath);
    return true;
  } catch (erro) {
    console.error('Failed to save file:', erro);
    return false;
  }
}

async function salvarImagem(evento, { base64Data }) {
  const arquivo = path.join(app.getPath('downloads'), `NOVA_Generated_${Date.now()}.png`);
  fs.writeFileSync(arquivo, Buffer.from(base64Data.replace(/^data:image\/\w+;base64,/, ''), 'base64'));
  return arquivo;
}

function registrarArquivos({ janela }) {
  ipcMain.handle('dialog:open-file', escolherNaJanelaPrincipal(janela));
  ipcMain.handle('open-media-dialog', escolherUmArquivoNaJanelaPrincipal(janela, FILTRO_DE_MIDIA));
  ipcMain.handle('open-audio-dialog', escolherUmArquivoNaJanelaPrincipal(janela, FILTRO_DE_AUDIO_WAV));
  ipcMain.handle('select-media-file', escolherArquivoDeMidia);
  ipcMain.handle('select-directory', escolherPasta);
  ipcMain.handle('select-multiple-media', escolherVariasMidias);
  ipcMain.handle('open-file', abrirArquivo);
  ipcMain.handle('delete-file', apagarArquivo);
  ipcMain.handle('save-file', salvarVideo);
  ipcMain.handle('save-image', salvarImagem);
}

module.exports = { registrarArquivos };
