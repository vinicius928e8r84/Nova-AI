'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const CASA = os.userInfo().homedir;
const HOMEBREW = '/opt/homebrew/bin';
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const PASTA_DA_AUTOMACAO = process.env.IPHONE_AUTO_DIR || path.join(CASA, '.local', 'share', 'iphone-auto');
const AUTOMACAO = path.join(PASTA_DA_AUTOMACAO, 'iphone.sh');
const QUADRO = fs.readFileSync(path.join(RAIZ, 'test', 'cam-live', 'fixtures', 'tiny.jpg'));
const PCM_DE_100_MS = Buffer.alloc(48000 / 10 * 2 * 2);
const SEGUNDOS_DO_LOG = 480;
const VOLTAS_DA_ROTA = 3;
const ESPERA_DE_CADA_MODO_MS = 10000;
const ESPERA_DA_FOTO_MS = 5000;
const DISPARADOR = ['tap', 621, 2037];
const DESLIZAR_PARA_A_ESQUERDA = ['swipe', 750, 1000, 450, 1000];
const DESLIZAR_PARA_A_DIREITA = ['swipe', 450, 1000, 750, 1000];
const MODOS = [
  ['retrato', DESLIZAR_PARA_A_ESQUERDA],
  ['quadrada', DESLIZAR_PARA_A_ESQUERDA],
  ['de volta ao retrato', DESLIZAR_PARA_A_DIREITA],
  ['foto', DESLIZAR_PARA_A_DIREITA],
  ['vídeo', DESLIZAR_PARA_A_DIREITA],
  ['câmera lenta', DESLIZAR_PARA_A_DIREITA],
  ['de volta ao vídeo', DESLIZAR_PARA_A_ESQUERDA],
  ['de volta à foto', DESLIZAR_PARA_A_ESQUERDA],
  ['troca de câmera', ['tap', 1127, 2037]]
];
const CONTROLE_EM_OBSERVE = 'printf "%s" "{\\"mode\\":\\"observe\\"}" > /var/tmp/obs-graph-bridge-control.json';
const COMANDO_DO_MEDIASERVERD = "ps -ax -o pid=,command= | grep 'sbin/mediaserverd$'";
const COMANDO_DA_CAMERA = "ps -ax -o pid=,command= | grep 'Camera.app/Camera$'";

const doApp = nome => require(path.join(SERVICOS, nome));
const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
const falhas = [];

function conferir(nome, passou, detalhe) {
  if (!passou) falhas.push(nome);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

const naoDeu = (oQue, motivo) => console.log(`NÃO DEU | ${oQue} | ${motivo}`);

function prepararOAmbiente() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aparelho-497-'));
  const chaves = path.join(pasta, 'dados', 'iphone-ssh');
  fs.mkdirSync(chaves, { recursive: true });
  fs.symlinkSync(path.join(CASA, '.ssh', 'id_ed25519'), path.join(chaves, 'id_iphone'));
  fs.copyFileSync(path.join(CASA, '.ssh', 'known_hosts_iphone'), path.join(chaves, 'known_hosts'));
  const ferramentas = path.join(pasta, 'recursos', 'ios-tools', 'bin');
  fs.mkdirSync(ferramentas, { recursive: true });
  for (const nome of FERRAMENTAS_USB) fs.symlinkSync(path.join(HOMEBREW, nome), path.join(ferramentas, nome));
  process.env.NOVA_USER_DATA = path.join(pasta, 'dados');
  process.env.NOVA_SMOKE_TEST = '1';
  process.resourcesPath = path.join(pasta, 'recursos');
  return pasta;
}

function montarOServico() {
  const PhysicalMobileService = doApp('physicalMobileService');
  const { CamLiveIphone } = doApp('cam-live-iphone');
  const celular = new PhysicalMobileService(null, { getPath: () => process.env.NOVA_USER_DATA });
  const camLive = new CamLiveIphone({ getMobileService: () => celular, ffmpegPath: path.join(HOMEBREW, 'ffmpeg') });
  celular.camLiveIphone = camLive;
  return { celular, camLive, camera: celular.iosCamera() };
}

function alimentarAFonte(camLive) {
  const quadros = setInterval(() => camLive.frame(QUADRO), 33);
  const audio = setInterval(() => camLive.pcm({ data: PCM_DE_100_MS, sampleRate: 48000 }), 100);
  return () => { clearInterval(quadros); clearInterval(audio); };
}

const ambienteDoGesto = () => ({
  ...process.env,
  HOME: CASA,
  IPHONE_SSH_HOST: '127.0.0.1',
  IPHONE_SSH_IDENTITY: path.join(CASA, '.ssh', 'id_ed25519'),
  IPHONE_SSH_KNOWN_HOSTS: path.join(CASA, '.ssh', 'known_hosts_iphone')
});
const gesto = (...argumentos) => execFileSync('bash', [AUTOMACAO, ...argumentos], { stdio: 'ignore', env: ambienteDoGesto(), cwd: PASTA_DA_AUTOMACAO });
const automacaoInstalada = () => fs.existsSync(AUTOMACAO) && fs.existsSync(path.join(PASTA_DA_AUTOMACAO, 'venv', 'bin', 'python'));

const noAparelho = comando => execFileSync('ssh', [
  '-p', '2222', '-i', path.join(CASA, '.ssh', 'id_ed25519'), '-o', 'IdentitiesOnly=yes',
  '-o', `UserKnownHostsFile=${path.join(CASA, '.ssh', 'known_hosts_iphone')}`, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5',
  'mobile@127.0.0.1', `PATH=/var/jb/usr/bin:/var/jb/bin:/usr/bin:/bin:/usr/sbin:/sbin; ${comando}`
]).toString().trim();

function pidDe(comando) {
  try { return noAparelho(comando).split(/\s+/)[0] || null; } catch { return null; }
}

const pidDoMediaserverd = () => pidDe(COMANDO_DO_MEDIASERVERD);
const lerEstado = () => JSON.parse(noAparelho('cat /var/tmp/obs-graph-bridge-status.json'));

function acordarEAbrirACamera() {
  try { noAparelho('killall Camera'); } catch {}
  gesto('abrir', 'com.apple.springboard');
  gesto('abrir', 'com.apple.springboard');
  gesto('abrir', 'com.apple.camera');
}

const contarFotosDoAparelho = () => Number(noAparelho('ls /var/mobile/Media/DCIM/*/ 2>/dev/null | wc -l'));

async function fotoSaiDaCamera() {
  const antes = contarFotosDoAparelho();
  gesto(...DISPARADOR);
  await esperar(ESPERA_DA_FOTO_MS);
  const depois = contarFotosDoAparelho();
  return { antes, depois };
}

async function percorrerAsVoltas(pidInicial) {
  const pids = new Set([pidInicial]);
  for (let volta = 1; volta <= VOLTAS_DA_ROTA; volta++) {
    for (const [nome, gestoDoModo] of MODOS) {
      gesto(...gestoDoModo);
      await esperar(ESPERA_DE_CADA_MODO_MS);
      const pid = pidDoMediaserverd();
      pids.add(pid);
      conferir(`volta ${volta}, modo ${nome}: mediaserverd`, pids.size === 1, `pid ${pid}, pids vistos desde antes da Camera ${[...pids].join(', ')}`);
    }
  }
  return pids;
}

const linhasDoLog = arquivo => fs.readFileSync(arquivo, 'utf8').split('\n').filter(Boolean);
const contarNoLog = (linhas, expressao) => linhas.filter(linha => expressao.test(linha)).length;

const PROIBIDOS_NO_LOG = [
  ['nenhum "Parent of shared pool output" no log do aparelho', /Parent of shared pool output should have a prepared pool/],
  ['nenhum "Output can\'t be nil" no log do aparelho', /Output can't be nil/],
  ['nenhum "Passthrough outputs are supposed to have a non-nil format" no log do aparelho', /Passthrough outputs are supposed to have a non-nil format/],
  ['o mediaserverd não abortou por exceção', /mediaserverd.*Terminating app due to uncaught exception/]
];

function conferirOLog(arquivo) {
  const linhas = linhasDoLog(arquivo);
  conferir('o log do aparelho não está vazio', linhas.length > 0, `${linhas.length} linha(s)`);
  for (const [nome, expressao] of PROIBIDOS_NO_LOG) {
    const ocorrencias = contarNoLog(linhas, expressao);
    conferir(nome, ocorrencias === 0, `${ocorrencias} ocorrência(s)`);
  }
}

function abrirOLog(pasta) {
  const arquivo = path.join(pasta, 'syslog.txt');
  const processo = spawn('bash', [AUTOMACAO, 'log', String(SEGUNDOS_DO_LOG)], { stdio: ['ignore', fs.openSync(arquivo, 'w'), 'ignore'], env: ambienteDoGesto(), cwd: PASTA_DA_AUTOMACAO });
  return { arquivo, processo };
}

async function ligarAInjecao(servico) {
  const [aparelho = {}] = await servico.celular.getIosDevices();
  const partida = await servico.camLive.start({ target: 'iphone', sampleRate: 48000, fps: 30, deviceId: aparelho.id });
  if (!partida.ok) return { motivo: `o Nova não abriu a transmissão: ${partida.error || 'sem motivo'}` };
  const pararAFonte = alimentarAFonte(servico.camLive);
  await esperar(3000);
  const ligada = await servico.camera.setCameraInjection(true);
  if (!ligada.success) return { pararAFonte, motivo: `a injeção não ligou: ${ligada.error || 'sem motivo'}` };
  return { pararAFonte };
}

async function percorrerARota() {
  const pidInicial = pidDoMediaserverd();
  conferir('o mediaserverd tem pid antes de abrir a Camera', pidInicial !== null, `pid ${pidInicial}`);
  acordarEAbrirACamera();
  await esperar(8000);
  const estado = lerEstado();
  conferir('a ponte pegou o grafo da Camera', Number(estado.graphStarts) >= 1, `graphStarts=${estado.graphStarts}`);
  const pids = await percorrerAsVoltas(pidInicial);
  const final = lerEstado();
  console.log(`estado final da ponte: faulted=${final.faulted} graphStarts=${final.graphStarts} graphsReleased=${final.graphsReleased} fetchFailures=${final.fetchFailures}`);
  conferir('o mediaserverd é o mesmo de antes da Camera até o fim', pids.size === 1, `pids vistos: ${[...pids].join(', ')}`);
  conferir('a Camera segue aberta', pidDe(COMANDO_DA_CAMERA) !== null, `pid ${pidDe(COMANDO_DA_CAMERA)}`);
  const fotos = await fotoSaiDaCamera();
  conferir('a Camera ainda tira foto depois da troca de modo', fotos.depois > fotos.antes, `arquivos em DCIM: ${fotos.antes} antes, ${fotos.depois} depois`);
}

async function encerrar(servico, log, pararAFonte) {
  pararAFonte();
  try { await servico.camera.setCameraInjection(false); } catch {}
  try { await servico.camLive.stop(); await servico.camera.stop(); } catch {}
  try { noAparelho(CONTROLE_EM_OBSERVE); } catch {}
  log.processo.kill();
  await esperar(1000);
}

async function principal() {
  if (!automacaoInstalada()) return naoDeu('troca de modo com a injeção ligada', `a automação do iPhone não está em ${PASTA_DA_AUTOMACAO}`);
  const pasta = prepararOAmbiente();
  const servico = montarOServico();
  const log = abrirOLog(pasta);
  let injecao = { pararAFonte: () => {} };
  try {
    injecao = { pararAFonte: () => {}, ...await ligarAInjecao(servico) };
    if (injecao.motivo) return naoDeu('troca de modo com a injeção ligada', injecao.motivo);
    await esperar(2000);
    await percorrerARota();
  } finally {
    await encerrar(servico, log, injecao.pararAFonte);
    conferirOLog(log.arquivo);
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

principal().then(() => {
  if (falhas.length) { console.error(`FALHOU: ${falhas.join('; ')}`); process.exit(1); }
  process.exit(0);
}, erro => { console.error(`FALHOU ${erro.stack}`); process.exit(1); });
