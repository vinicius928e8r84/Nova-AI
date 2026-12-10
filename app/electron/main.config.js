const fs = require('fs');
const { ipcMain } = require('electron');
const { getSecretKeyPath, syncConfigurationBackup, restoreConfigurationBackup } = require('./main.caminhos');

const lerJson = (arquivo) => JSON.parse(fs.readFileSync(arquivo, 'utf8'));
const doAmbienteOuNulo = (variavel) => () => process.env[variavel] || null;

function criarLeitor({ caminho, doArquivo, semArquivo, noErro = semArquivo }) {
  return async function ler() {
    try {
      const arquivo = caminho();
      return fs.existsSync(arquivo) ? doArquivo(lerJson(arquivo)) : semArquivo();
    } catch (erro) {
      return noErro(erro);
    }
  };
}

const receitaDaChaveDoGemini = {
  caminho: getSecretKeyPath,
  doArquivo: (dados) => dados.apiKey || dados.geminiKey || process.env.GEMINI_API_KEY || null,
  semArquivo: doAmbienteOuNulo('GEMINI_API_KEY'),
};

const lerChaveDoGemini = criarLeitor(receitaDaChaveDoGemini);

function dadosAtuaisDaChaveDoGemini(arquivo) {
  if (!fs.existsSync(arquivo)) return {};
  try {
    return lerJson(arquivo);
  } catch (erro) {
    return {};
  }
}

async function gravarChaveDoGemini(evento, apiKey) {
  try {
    const arquivo = getSecretKeyPath();
    const dados = dadosAtuaisDaChaveDoGemini(arquivo);
    dados.apiKey = apiKey;
    dados.geminiKey = apiKey;
    dados.updatedAt = Date.now();
    fs.writeFileSync(arquivo, JSON.stringify(dados, null, 2));
    return true;
  } catch (erro) {
    return false;
  }
}

const edicaoLocal = () => ({ plan: 'pro', status: 'active', edition: 'mac-local', activationRequired: false });
const lerEdicaoLocal = async () => edicaoLocal();
const verificarEdicaoLocal = async () => ({ success: true, ...edicaoLocal() });
const guardarLicenca = async () => true;

async function sincronizarBackupDaConfiguracao(evento, { action }) {
  if (action === 'export') return syncConfigurationBackup();
  if (action === 'import') return restoreConfigurationBackup();
  return { success: false, error: 'Invalid action' };
}

function registrarChaves() {
  ipcMain.handle('get-gemini-token', lerChaveDoGemini);
  ipcMain.handle('save-gemini-token', gravarChaveDoGemini);
}

function registrarLicencaEBackup() {
  ipcMain.handle('license:get-status', lerEdicaoLocal);
  ipcMain.handle('license:verify', verificarEdicaoLocal);
  ipcMain.handle('license:save', guardarLicenca);
  ipcMain.handle('sync-configuration-backup', sincronizarBackupDaConfiguracao);
}

function registrarConfiguracao() {
  registrarChaves();
  registrarLicencaEBackup();
}

module.exports = { registrarConfiguracao };
