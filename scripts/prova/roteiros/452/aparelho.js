'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const RAIZ = process.env.NOVA_LOTE_RAIZ || path.resolve(__dirname, '..', '..', '..', '..');
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const CASA = os.userInfo().homedir;
const HOMEBREW = '/opt/homebrew/bin';
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const PASTA_DA_AUTOMACAO = process.env.IPHONE_AUTO_DIR || path.join(CASA, '.local', 'share', 'iphone-auto');
const AUTOMACAO = path.join(PASTA_DA_AUTOMACAO, 'iphone.sh');
const ESPERA_DA_GRAVACAO_MS = 20000;
const SEGUNDOS_GRAVADOS = 10;
const QUADROS_MEDIDOS = 240;
const ARRASTE_DA_FOTO_PARA_O_VIDEO = [450, 1000, 750, 1000];
const OBTURADOR = { x: 621, y: 1950 };
const VERMELHO_MINIMO_DO_OBTURADOR = 100;
const { lerPng } = require('../329/imagem');
const { medirOVideo, pontoDaTabela } = require(path.join(RAIZ, 'scripts', 'medicao', 'imperfeicao-do-video'));

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));
const conferencias = [];

function conferir(nome, passou, detalhe) {
  conferencias.push(passou);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

function naoDeu(o, motivo) {
  conferencias.push(false);
  console.log(`NÃO DEU | ${o} | ${motivo}`);
}

function prepararOAmbiente() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aparelho-452-'));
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
  const PhysicalMobileService = require(path.join(SERVICOS, 'physicalMobileService'));
  const { CamLiveIphone } = require(path.join(SERVICOS, 'cam-live-iphone'));
  const celular = new PhysicalMobileService(null, { getPath: () => process.env.NOVA_USER_DATA });
  const camLive = new CamLiveIphone({ getMobileService: () => celular, ffmpegPath: path.join(HOMEBREW, 'ffmpeg') });
  celular.camLiveIphone = camLive;
  return { camLive, camera: celular.iosCamera() };
}

const automacaoInstalada = () => fs.existsSync(AUTOMACAO) && fs.existsSync(path.join(PASTA_DA_AUTOMACAO, 'venv', 'bin', 'python'));
const ambienteDoGesto = () => ({
  ...process.env,
  HOME: CASA,
  IPHONE_SSH_HOST: '127.0.0.1',
  IPHONE_SSH_IDENTITY: path.join(CASA, '.ssh', 'id_ed25519'),
  IPHONE_SSH_KNOWN_HOSTS: path.join(CASA, '.ssh', 'known_hosts_iphone'),
});
const gesto = (...argumentos) => execFileSync('bash', [AUTOMACAO, ...argumentos.map(String)], { stdio: 'ignore', env: ambienteDoGesto(), cwd: PASTA_DA_AUTOMACAO });

function opcoesDoSsh() {
  const ssh = require(path.join(SERVICOS, 'tool-paths')).exigirOpenssh('ssh');
  const base = ['-p', '2222', ...require(path.join(SERVICOS, 'iphone-ssh')).sshOptions(), '-o', 'BatchMode=yes', 'mobile@127.0.0.1'];
  return { ssh, base };
}

function gravacoesNoAparelho() {
  const { ssh, base } = opcoesDoSsh();
  const lista = execFileSync(ssh, [...base, 'ls /var/mobile/Media/DCIM/*/*.MOV 2>/dev/null || true']).toString();
  return new Set(lista.split('\n').map((linha) => linha.trim()).filter(Boolean));
}

async function esperarUmaGravacaoNova(antes) {
  const limite = Date.now() + ESPERA_DA_GRAVACAO_MS;
  while (Date.now() < limite) {
    const novas = [...gravacoesNoAparelho()].filter((arquivo) => !antes.has(arquivo));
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

const numerosFinitos = (ponto) => [ponto.tremorEmPixelsA1080, ponto.exposicao, ...ponto.ruidoPorCanalEm255].every(Number.isFinite);

function compararComATabela(ponto, limites) {
  if (!limites) return 'a luz da sala ficou entre boa e pouca: a medida não substitui linha da tabela';
  const linha = limites.porCamera.traseira[ponto.luz];
  return `tabela provisória da traseira com luz ${ponto.luz}: tremor no suporte ${limites.tremorEmPixels.suporte} px, ruído ${linha.ruido.join('/')}, exposição ${linha.exposicao}`;
}

function limitesDoModulo() {
  const janela = {};
  new Function('window', fs.readFileSync(path.join(RAIZ, 'app', 'dist', 'cam-live-imperfeicao.js'), 'utf8'))(janela);
  return janela.CamLiveImperfeicao.LIMITES;
}

async function medirAGravacao(pasta) {
  const { arquivo, motivo } = await gravar(pasta);
  if (!arquivo) return naoDeu('gravação de 10 s na Câmera traseira, no suporte', motivo);
  const resumo = await medirOVideo({ arquivo, apoio: 'suporte', quadros: QUADROS_MEDIDOS, ffmpeg: path.join(HOMEBREW, 'ffmpeg'), ffprobe: path.join(HOMEBREW, 'ffprobe') });
  const ponto = pontoDaTabela(resumo);
  conferir('o vídeo real da traseira no suporte, com a luz da sala, sai medido em tremor, ruído por canal e exposição', resumo.quadros >= 2 && numerosFinitos(ponto), JSON.stringify({ ...ponto, quadros: resumo.quadros, luminancia: Number(resumo.luminancia.toFixed(3)) }));
  const limites = limitesDoModulo();
  console.log(`info | ${compararComATabela(ponto, ponto.luz === 'entre' ? null : limites)}`);
  return undefined;
}

async function provarNoMac() {
  if (!automacaoInstalada()) return naoDeu('toques e gravação na Câmera do iPhone', `a ferramenta de toque não está instalada em ${PASTA_DA_AUTOMACAO} (iphone.sh e venv)`);
  const pasta = prepararOAmbiente();
  const { camLive, camera } = montarOServico();
  try {
    const desligada = await camera.setCameraInjection(false);
    conferir('a injeção está desligada: a gravação é da câmera de verdade', desligada.success === true, desligada.message || desligada.error || 'ok');
    if (desligada.success === true) await medirAGravacao(pasta);
  } finally {
    await camLive.stop();
    await camera.stop();
    fs.rmSync(pasta, { recursive: true, force: true });
  }
  return undefined;
}

async function principal() {
  if (process.platform !== 'darwin') {
    console.log('não se aplica: o iPhone desta medida é o 8 Plus do Mac, na porta 2222 que o app usa');
    return 0;
  }
  await provarNoMac();
  return conferencias.length && conferencias.every(Boolean) ? 0 : 1;
}

if (require.main === module) {
  principal().then((codigo) => process.exit(codigo), (erro) => {
    console.error(`FALHOU | a medida parou | ${erro.message}`);
    process.exit(1);
  });
}

module.exports = { compararComATabela, corDoObturador, montarOServico, numerosFinitos };
