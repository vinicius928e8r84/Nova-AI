'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const CASA = os.userInfo().homedir;
const HOMEBREW = '/opt/homebrew/bin';
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const PASTA_DA_AUTOMACAO = process.env.IPHONE_AUTO_DIR || path.join(CASA, '.local', 'share', 'iphone-auto');
const AUTOMACAO = path.join(PASTA_DA_AUTOMACAO, 'iphone.sh');
const ESPERA_DA_GRAVACAO_MS = 20000;
const QUADRO = fs.readFileSync(path.join(RAIZ, 'test', 'cam-live', 'fixtures', 'tiny.jpg'));
const { lerPng } = require('./329/imagem');
const PCM_DE_100_MS = Buffer.alloc(48000 / 10 * 2 * 2);
const MINIMO_DE_QPS = 27;
const MAXIMO_DE_QPS = 33;
const SEGUNDOS_GRAVADOS = 10;
const FASES_DA_FONTE = [{ nome: '30 qps', periodo: 33 }, { nome: '15 qps', periodo: 66 }];
const ARRASTE_DA_FOTO_PARA_O_VIDEO = [450, 1000, 750, 1000];
const ARRASTE_DO_VIDEO_PARA_A_FOTO = [750, 1000, 450, 1000];
const OBTURADOR = { x: 621, y: 2039 };
const VERMELHO_MINIMO_DO_OBTURADOR = 100;

const doApp = nome => require(path.join(SERVICOS, nome));
const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
const conferencias = [];

function conferir(nome, passou, detalhe) {
  conferencias.push(passou);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

function naoDeu(o, motivo) {
  console.log(`NÃO DEU | ${o} | ${motivo}`);
}

function prepararOAmbiente() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aparelho-446-'));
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

function alimentarAFonte(camLive, periodo) {
  const quadros = setInterval(() => camLive.frame(QUADRO), periodo);
  const audio = setInterval(() => camLive.pcm({ data: PCM_DE_100_MS, sampleRate: 48000 }), 100);
  return () => { clearInterval(quadros); clearInterval(audio); };
}

const lerEstado = async camera => JSON.parse(await camera.ssh('cat /var/tmp/obs-graph-bridge-status.json'));
const automacaoInstalada = () => fs.existsSync(AUTOMACAO) && fs.existsSync(path.join(PASTA_DA_AUTOMACAO, 'venv', 'bin', 'python'));
const ambienteDoGesto = () => ({
  ...process.env,
  HOME: CASA,
  IPHONE_SSH_HOST: '127.0.0.1',
  IPHONE_SSH_IDENTITY: path.join(CASA, '.ssh', 'id_ed25519'),
  IPHONE_SSH_KNOWN_HOSTS: path.join(CASA, '.ssh', 'known_hosts_iphone')
});
const gesto = (...argumentos) => execFileSync('bash', [AUTOMACAO, ...argumentos], { stdio: 'ignore', env: ambienteDoGesto(), cwd: PASTA_DA_AUTOMACAO });

async function quadrosPorSegundoDaPonte(camera, segundos) {
  const antes = Number((await lerEstado(camera)).emittedVideo || 0);
  await esperar(segundos * 1000);
  const depois = Number((await lerEstado(camera)).emittedVideo || 0);
  return (depois - antes) / segundos;
}

function opcoesDoSsh() {
  const ssh = require(path.join(SERVICOS, 'tool-paths')).exigirOpenssh('ssh');
  const base = ['-p', '2222', ...require(path.join(SERVICOS, 'iphone-ssh')).sshOptions(), '-o', 'BatchMode=yes', 'mobile@127.0.0.1'];
  return { ssh, base };
}

function gravacoesNoAparelho() {
  const { ssh, base } = opcoesDoSsh();
  const lista = execFileSync(ssh, [...base, 'ls /var/mobile/Media/DCIM/*/*.MOV 2>/dev/null || true']).toString();
  return new Set(lista.split('\n').map(linha => linha.trim()).filter(Boolean));
}

async function esperarUmaGravacaoNova(antes) {
  const limite = Date.now() + ESPERA_DA_GRAVACAO_MS;
  while (Date.now() < limite) {
    const novas = [...gravacoesNoAparelho()].filter(arquivo => !antes.has(arquivo));
    if (novas.length) return novas;
    await esperar(1000);
  }
  return [];
}

function copiarDoAparelho(remoto, pasta) {
  const { ssh, base } = opcoesDoSsh();
  const destino = path.join(pasta, 'gravacao.mov');
  fs.writeFileSync(destino, execFileSync(ssh, [...base, `cat '${remoto}'`], { maxBuffer: 512 * 1024 * 1024 }));
  return destino;
}

function medirComFfprobe(arquivo) {
  const saida = execFileSync(path.join(HOMEBREW, 'ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-count_frames',
    '-show_entries', 'stream=nb_read_frames:format=duration', '-of', 'json', arquivo]).toString();
  const dados = JSON.parse(saida);
  const quadros = Number(dados.streams[0].nb_read_frames);
  return { quadros, duracao: Number(dados.format.duration), qps: quadros / Number(dados.format.duration) };
}

const perto30Qps = qps => qps >= MINIMO_DE_QPS && qps <= MAXIMO_DE_QPS;

function corDoObturador(png) {
  const inicio = (OBTURADOR.y * png.largura + OBTURADOR.x) * png.canais;
  const [r, g, b] = png.dados.subarray(inicio, inicio + 3);
  return { r, g, b, deVideo: r - Math.max(g, b) >= VERMELHO_MINIMO_DO_OBTURADOR };
}

function obturadorNaTela(pasta) {
  const captura = path.join(pasta, 'camera-antes-de-gravar.png');
  gesto('shot', captura);
  return corDoObturador(lerPng(captura));
}

async function gravar(pasta) {
  const antes = gravacoesNoAparelho();
  gesto('abrir', 'com.apple.camera');
  await esperar(4000);
  gesto('swipe', ...ARRASTE_DA_FOTO_PARA_O_VIDEO);
  try {
    return await gravarNoVideo(pasta, antes);
  } finally {
    gesto('swipe', ...ARRASTE_DO_VIDEO_PARA_A_FOTO);
  }
}

async function gravarNoVideo(pasta, antes) {
  await esperar(1500);
  const cor = obturadorNaTela(pasta);
  if (!cor.deVideo) return { motivo: `depois do arraste o obturador está rgb(${cor.r}, ${cor.g}, ${cor.b}), não o vermelho do VÍDEO` };
  gesto('tap', OBTURADOR.x, OBTURADOR.y);
  await esperar(SEGUNDOS_GRAVADOS * 1000);
  gesto('tap', OBTURADOR.x, OBTURADOR.y);
  const novas = await esperarUmaGravacaoNova(antes);
  if (novas.length !== 1) return { motivo: `${novas.length} gravação(ões) nova(s) no rolo, esperava 1` };
  await esperar(2000);
  return { arquivo: copiarDoAparelho(novas[0], pasta) };
}

async function provarAFase(servico, fase, pasta) {
  const pararAFonte = alimentarAFonte(servico.camLive, fase.periodo);
  try {
    await esperar(3000);
    const ligada = await servico.camera.setCameraInjection(true);
    conferir(`injeção ligada com a fonte a ${fase.nome}`, ligada.success === true, ligada.message || ligada.error);
    gesto('abrir', 'com.apple.camera');
    await esperar(3000);
    const qps = await quadrosPorSegundoDaPonte(servico.camera, 8);
    conferir(`a ponte entrega o vídeo a ~30 qps com a fonte a ${fase.nome}`, qps >= MINIMO_DE_QPS, `${qps.toFixed(1)} qps`);
    const { arquivo, motivo } = await gravar(pasta);
    if (!arquivo) return naoDeu(`gravação com a fonte a ${fase.nome}`, motivo);
    const medida = medirComFfprobe(arquivo);
    conferir(`o vídeo gravado roda entre ${MINIMO_DE_QPS} e ${MAXIMO_DE_QPS} qps com a fonte a ${fase.nome}`, perto30Qps(medida.qps), `${medida.quadros} quadros em ${medida.duracao.toFixed(1)} s (${medida.qps.toFixed(1)} qps)`);
    await servico.camera.setCameraInjection(false);
  } finally {
    pararAFonte();
  }
}

async function provarNoMac() {
  if (!automacaoInstalada()) return naoDeu('toques e gravação na Câmera do iPhone', `a ferramenta de toque não está instalada em ${PASTA_DA_AUTOMACAO} (iphone.sh e venv)`);
  const pasta = prepararOAmbiente();
  const servico = montarOServico();
  try {
    const [aparelho = {}] = await servico.celular.getIosDevices();
    const partida = await servico.camLive.start({ target: 'iphone', sampleRate: 48000, fps: 30, deviceId: aparelho.id });
    conferir('camlive start pelo USB a 30 qps', partida.ok === true, partida.error || `${partida.sampleRate} Hz`);
    for (const fase of FASES_DA_FONTE) await provarAFase(servico, fase, pasta);
  } finally {
    await servico.camLive.stop();
    await servico.camera.stop();
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

async function principal() {
  if (process.platform !== 'darwin') {
    console.log('não se aplica: o iPhone desta prova é o 8 Plus do Mac, na porta 2222 que o app usa');
    return 0;
  }
  await provarNoMac();
  return conferencias.length && conferencias.every(Boolean) ? 0 : 1;
}

if (require.main === module) {
  principal().then(codigo => process.exit(codigo), erro => {
    console.error(`FALHOU | a prova parou | ${erro.message}`);
    process.exit(1);
  });
}

module.exports = { gesto, ARRASTE_DA_FOTO_PARA_O_VIDEO, ARRASTE_DO_VIDEO_PARA_A_FOTO, corDoObturador, perto30Qps };
