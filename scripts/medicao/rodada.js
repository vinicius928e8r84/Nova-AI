'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const INTERVALO_DA_ESPERA = 100;
const FOLGA_DEPOIS_DO_LIMITE = 5000;
const EM_WINDOWS = process.platform === 'win32';

const esperar = milissegundos => new Promise(resolve => setTimeout(resolve, milissegundos));
const comBarras = caminho => caminho.split(path.sep).join('/');

function ambienteDaRodada({ pasta, gancho, app, tempoLimite }) {
  const casa = path.join(pasta, 'casa');
  fs.mkdirSync(casa, { recursive: true });
  return {
    ...process.env,
    HOME: casa,
    USERPROFILE: casa,
    APPDATA: path.join(casa, 'AppData', 'Roaming'),
    LOCALAPPDATA: path.join(casa, 'AppData', 'Local'),
    TMPDIR: casa,
    TEMP: casa,
    TMP: casa,
    NODE_OPTIONS: `--require "${comBarras(gancho)}"`,
    NOVA_MEDICAO_APP: app,
    NOVA_MEDICAO_DADOS: path.join(pasta, 'dados'),
    NOVA_MEDICAO_SAIDA: path.join(pasta, 'saida.json'),
    NOVA_MEDICAO_LIMITE: String(tempoLimite),
  };
}

function lerSaida(arquivo) {
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch (erro) {
    return null;
  }
}

function encerrarArvore(filho) {
  if (EM_WINDOWS) spawnSync('taskkill', ['/PID', String(filho.pid), '/T', '/F'], { windowsHide: true });
  else {
    try { process.kill(-filho.pid, 'SIGKILL'); } catch (erro) { filho.kill('SIGKILL'); }
  }
}

async function esperarOResultado(arquivo, limite) {
  const fim = Date.now() + limite;
  while (Date.now() < fim) {
    const saida = lerSaida(arquivo);
    if (saida && saida.concluida) return saida;
    await esperar(INTERVALO_DA_ESPERA);
  }
  return lerSaida(arquivo);
}

function aguardarOFim(filho) {
  return new Promise(resolve => {
    if (filho.exitCode !== null) resolve();
    else filho.once('exit', resolve);
  });
}

async function executarRodada({ eletron, app, argumentos, gancho, tempoLimite }) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-medicao-'));
  const registro = fs.openSync(path.join(pasta, 'saida-do-app.txt'), 'w');
  const ambiente = ambienteDaRodada({ pasta, gancho, app, tempoLimite });
  const filho = spawn(eletron, argumentos, { env: ambiente, detached: !EM_WINDOWS, stdio: ['ignore', registro, registro] });
  let resultado = null;
  try {
    resultado = await esperarOResultado(ambiente.NOVA_MEDICAO_SAIDA, tempoLimite + FOLGA_DEPOIS_DO_LIMITE);
  } finally {
    encerrarArvore(filho);
    await aguardarOFim(filho);
    fs.closeSync(registro);
  }
  if (!resultado || !resultado.concluida) throw new Error(`a abertura não terminou em ${tempoLimite} ms (veja ${pasta})`);
  fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 5 });
  return resultado;
}

module.exports = { executarRodada, ambienteDaRodada };
