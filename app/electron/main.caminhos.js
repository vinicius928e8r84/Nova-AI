const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const ARQUIVOS_DA_MIGRACAO = ['secret_key.json'];

const ARQUIVOS_DO_BACKUP = ['secret_key.json'];

const naPastaDoUsuario = (arquivo) => () => path.join(app.getPath('userData'), arquivo);

const getSecretKeyPath = naPastaDoUsuario('secret_key.json');
const getBackupConfigPath = () => path.join(process.cwd(), 'config_bak_C.dat');

function copiarArquivoDoPerfilAntigo(antigo, novo, file) {
  const src = path.join(antigo, file);
  const dest = path.join(novo, file);
  if (!fs.existsSync(src) || fs.existsSync(dest)) return;
  console.info(`[Migration] Copying ${file} to new profile...`);
  fs.copyFileSync(src, dest);
}

function migrarPerfil() {
  const novo = app.getPath('userData');
  const antigo = path.join(path.dirname(novo), 'Stonic AI');
  if (!fs.existsSync(antigo) || antigo === novo) return;
  ARQUIVOS_DA_MIGRACAO.forEach(file => copiarArquivoDoPerfilAntigo(antigo, novo, file));
}

const migrateStonicToNova = () => {
  try {
    migrarPerfil();
  } catch (error) {
    console.error('[Migration] Failed:', error);
  }
};

function empacotarArquivo(userData, file, backupData) {
  const p = path.join(userData, file);
  if (!fs.existsSync(p)) return;
  try {
    backupData[file] = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) { console.error(`Failed to pack ${file}:`, e); }
}

const syncConfigurationBackup = () => {
  try {
    const userData = app.getPath('userData');
    const backupPath = getBackupConfigPath();
    const backupData = {};
    ARQUIVOS_DO_BACKUP.forEach(file => empacotarArquivo(userData, file, backupData));
    fs.writeFileSync(backupPath, JSON.stringify(backupData, null, 2));
    return { success: true, count: Object.keys(backupData).length };
  } catch (error) {
    console.error('Backup failed:', error);
    return { success: false, error: error.message };
  }
};

const restoreConfigurationBackup = () => {
  try {
    const backupPath = getBackupConfigPath();
    if (!fs.existsSync(backupPath)) return { success: false, error: 'Backup file not found' };

    const backupData = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    const userData = app.getPath('userData');
    const arquivos = Object.keys(backupData);
    arquivos.forEach(file => fs.writeFileSync(path.join(userData, file), JSON.stringify(backupData[file], null, 2)));
    return { success: true, count: arquivos.length };
  } catch (error) {
    console.error('Restore failed:', error);
    return { success: false, error: error.message };
  }
};

module.exports = {
  getSecretKeyPath,
  migrateStonicToNova, syncConfigurationBackup, restoreConfigurationBackup,
};
