'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execSync, spawnSync } = require('child_process');
const { findBundledChromiumExecutable, primeiroCaminhoExistente } = require('./platform-utils');
const { gerarAmbiente, recursosDesligadosDoChrome } = require('./global-spoof-abertura');
const { ehCelular, RESOLUCAO_AUTOMATICA } = require('./global-spoof-identidade');

const TEMPO_DO_PKILL = 5000;
const TEMPO_DO_POWERSHELL = 15000;
const COMANDO_DE_LIMPEZA_NO_WINDOWS = `Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'chrome.exe' -and $_.CommandLine -like '*nova_webcam_hijack*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;

const ORDEM_DE_RESERVA = ['chrome', 'brave', 'vivaldi', 'firefox'];
const NAVEGADORES = new Map([
  ['chrome', {
    metodoDoFarm: 'getChromeExecutablePath',
    candidatos: (base) => [
      path.join(base, 'chrome', 'chrome.exe'),
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      path.join(os.homedir(), 'AppData\\Local\\Google\\Chrome\\Application\\chrome.exe'),
      findBundledChromiumExecutable([base]),
    ],
  }],
  ['brave', {
    metodoDoFarm: 'getBraveExecutablePath',
    candidatos: (base) => [
      path.join(base, 'brave', 'brave.exe'),
      'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
      'C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
      path.join(os.homedir(), 'AppData\\Local\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
    ],
  }],
  ['vivaldi', {
    metodoDoFarm: 'getVivaldiExecutablePath',
    candidatos: (base) => [
      path.join(base, 'vivaldi', 'vivaldi.exe'),
      path.join(os.homedir(), 'AppData\\Local\\Vivaldi\\Application\\vivaldi.exe'),
      'C:\\Program Files\\Vivaldi\\Application\\vivaldi.exe',
      'C:\\Program Files (x86)\\Vivaldi\\Application\\vivaldi.exe',
    ],
  }],
  ['firefox', {
    metodoDoFarm: 'getFirefoxExecutablePath',
    candidatos: (base) => [
      path.join(base, 'firefox', 'firefox.exe'),
      'C:\\Program Files\\Mozilla Firefox\\firefox.exe',
      'C:\\Program Files (x86)\\Mozilla Firefox\\firefox.exe',
      path.join(os.homedir(), 'AppData\\Local\\Mozilla Firefox\\firefox.exe'),
    ],
  }],
]);

const ARGUMENTOS_FIXOS_DO_CHROME = [
  '--window-position=100,100',
  '--disable-notifications',
  '--hide-scrollbars',
  '--lang=en-US',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-blink-features=AutomationControlled',
  '--force-webrtc-ip-handling-policy=default_public_interface_only',
  '--password-store=basic',
  '--use-mock-keychain',
  '--disable-background-mode',
  '--disable-background-networking',
];
const ARGUMENTOS_DE_CELULAR = ['--force-device-scale-factor=1', '--high-dpi-support=1', '--touch-events=enabled', '--enable-touch-drag-drop'];
const PLATAFORMAS_QUE_ABREM_MAXIMIZADAS = new Set(['windows', 'linux']);
const RESOLUCOES_QUE_DEIXAM_MAXIMIZAR = new Set([RESOLUCAO_AUTOMATICA, '1920x1080']);

const PORTA_BASE_DA_DEPURACAO = 9222;
const FAIXA_DE_PORTAS_DA_DEPURACAO = 1000;
const ARQUIVO_DO_AUDIO_DE_AMBIENTE = 'room_ambience.wav';

function matarOrfaosNoMac() {
  const { MAC_CAM_SPOOF_KILL_PATTERN } = require('./paridade-utils');
  const resultado = spawnSync('pkill', ['-f', '--', MAC_CAM_SPOOF_KILL_PATTERN], { timeout: TEMPO_DO_PKILL });
  if (resultado.error || resultado.status > 1) console.error('[GlobalSpoof] Failed to run Chrome cleanup:', resultado.error ? resultado.error.message : `pkill status ${resultado.status}`);
}

function matarOrfaosNoWindows() {
  execSync(`powershell -NoProfile -Command "${COMANDO_DE_LIMPEZA_NO_WINDOWS}"`, { stdio: 'ignore', timeout: TEMPO_DO_POWERSHELL });
  console.info('[GlobalSpoof] Cleaned up orphaned Nova Chrome instances via PowerShell.');
}

function limparChromesOrfaos() {
  try {
    console.info('[GlobalSpoof] Checking for orphaned Nova Chrome processes...');
    if (process.platform === 'darwin') matarOrfaosNoMac();
    else matarOrfaosNoWindows();
  } catch (erro) {
    console.error('[GlobalSpoof] Failed to run Chrome cleanup:', erro.message);
  }
}

function encerrarChrome(spawn, pid) {
  if (process.platform === 'win32') {
    spawn('taskkill', ['/F', '/T', '/PID', String(pid)], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
  } else {
    process.kill(-pid);
  }
}

function pastaDosNavegadores(app) {
  const empacotado = app ? app.isPackaged : false;
  return empacotado ? path.join(process.resourcesPath, 'browsers') : path.join(process.cwd(), 'browsers');
}

function buscarNavegador(servico, nome) {
  const navegador = NAVEGADORES.get(nome);
  if (!navegador) return null;
  const farm = servico.browserFarmService;
  const doFarm = farm ? farm[navegador.metodoDoFarm]() : null;
  if (doFarm && fs.existsSync(doFarm)) return doFarm;
  return primeiroCaminhoExistente(navegador.candidatos(pastaDosNavegadores(servico.app)));
}

function acharNavegador(servico, escolha) {
  if (process.platform === 'darwin') return require('./mac-native').browser(escolha);
  const ordem = [escolha, ...ORDEM_DE_RESERVA.filter((nome) => nome !== escolha)];
  for (const nome of ordem) {
    const achado = buscarNavegador(servico, nome);
    if (achado) return achado;
  }
  return null;
}

function prepararPastaDoPerfil(app, nome) {
  const raiz = path.join(app.getPath('userData'), 'farm_profiles');
  const pasta = path.join(raiz, nome);
  if (!fs.existsSync(raiz)) fs.mkdirSync(raiz, { recursive: true });
  if (!fs.existsSync(pasta)) fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function argumentosBasicosDoChrome(y4mPath, pastaDoPerfil, janela) {
  return [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-video-capture=${y4mPath}`,
    `--user-data-dir=${pastaDoPerfil}`,
    `--window-size=${janela.largura},${janela.altura}`,
    ...ARGUMENTOS_FIXOS_DO_CHROME,
    recursosDesligadosDoChrome(process.platform),
  ];
}

function abreMaximizada(perfil) {
  const pedeMaximizar = perfil.windowMode === 'maximized' || PLATAFORMAS_QUE_ABREM_MAXIMIZADAS.has(perfil.platform);
  return pedeMaximizar && (!perfil.screenResolution || RESOLUCOES_QUE_DEIXAM_MAXIMIZAR.has(perfil.screenResolution));
}

function argumentosDoPerfil(perfil, userAgent, servidorDoProxy) {
  const argumentos = [];
  if (servidorDoProxy) argumentos.push(`--proxy-server=${servidorDoProxy}`);
  if (userAgent) argumentos.push(`--user-agent=${userAgent}`);
  if (ehCelular(perfil)) argumentos.push(...ARGUMENTOS_DE_CELULAR);
  if (abreMaximizada(perfil)) argumentos.push('--start-maximized');
  return argumentos;
}

function argumentosDoAudioDeAmbiente(arquivo) {
  return ['-f', 'lavfi', '-i', 'anoisesrc=a=0.01:c=white:r=48000', '-t', '15', '-ac', '1', '-ar', '48000', arquivo];
}

async function arquivoDeAudio(servico, audioPedido) {
  if (audioPedido) return audioPedido;
  const ambiente = path.join(servico.tempDir, ARQUIVO_DO_AUDIO_DE_AMBIENTE);
  if (!fs.existsSync(ambiente)) await gerarAmbiente(spawn, servico.ffmpegPath, argumentosDoAudioDeAmbiente(ambiente));
  return ambiente;
}

function comandoDoPlayerNoWindows(arquivo) {
  return `$wmp = New-Object -ComObject wmplayer.ocx; $wmp.URL = '${arquivo.replace(/'/g, "''")}'; $wmp.settings.setMode('loop', $true); $wmp.controls.play(); while($wmp.playState -ne 1){ Start-Sleep -Seconds 1 }`;
}

function abrirPlayer(arquivo) {
  if (process.platform === 'darwin') return spawn('/usr/bin/afplay', [arquivo]);
  return spawn('powershell', ['-WindowStyle', 'Hidden', '-Command', comandoDoPlayerNoWindows(arquivo)], { windowsHide: true, detached: false, stdio: 'ignore' });
}

function tocarAudio(servico, arquivo) {
  try {
    servico.ffplayProcess = abrirPlayer(arquivo);
    servico.ffplayProcess.on('error', () => {});
  } catch {}
}

async function iniciarAudioFalso(servico, audioPedido) {
  const arquivo = await arquivoDeAudio(servico, audioPedido);
  if (!fs.existsSync(arquivo)) return [];
  tocarAudio(servico, arquivo);
  return [`--use-file-for-fake-audio-capture=${arquivo}`];
}

const portaDeDepuracao = () => PORTA_BASE_DA_DEPURACAO + Math.floor(Math.random() * FAIXA_DE_PORTAS_DA_DEPURACAO);

function abrirChrome(servico, caminho, argumentos) {
  servico.chromeProcess = spawn(caminho, argumentos, { detached: true, stdio: 'ignore', windowsHide: false, env: { ...process.env, ATTACH_DEBUGGER: 'true' } });
  servico.chromeProcess.unref();
  servico.chromePid = servico.chromeProcess.pid;
}

module.exports = {
  limparChromesOrfaos, encerrarChrome, acharNavegador, prepararPastaDoPerfil, argumentosBasicosDoChrome, argumentosDoPerfil,
  iniciarAudioFalso, portaDeDepuracao, abrirChrome,
};
