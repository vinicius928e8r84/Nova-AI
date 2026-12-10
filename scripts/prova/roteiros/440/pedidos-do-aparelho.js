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
const QUADRO = fs.readFileSync(path.join(RAIZ, 'test', 'cam-live', 'fixtures', 'tiny.jpg'));
const PCM_DE_100_MS = Buffer.alloc(48000 / 10 * 2 * 2);
const VERSAO_DA_PONTE = '0.1-47';
const GANCHOS_DO_APARELHO = [
  'torchHookReady', 'maxTorchHookReady', 'autoTorchHookReady', 'flashModeHookReady',
  'autoFlashHookReady', 'exposureBiasHookReady', 'focusManualHookReady', 'exposureRectHookReady'
];
const PEDIDOS_DA_ABERTURA = ['torchLevel', 'maxTorchLevel', 'automaticallyAdjustsTorch', 'autoFlashEnabled', 'exposureRect', 'exposureTargetBias'];
const AREA_DE_EXPOSICAO_DO_TOQUE = { largura: 0.35, altura: 0.47 };
const TOLERANCIA_DA_AREA = 0.03;
const ESPERA_DA_ABERTURA_MS = 8000;
const ESPERA_DO_TOQUE_MS = 4000;
const ESPERA_DA_FOTO_MS = 5000;
const TOQUE_NO_CENTRO = ['tap', 621, 1000];
const DISPARADOR = ['tap', 621, 2037];
const CONTROLE_EM_OBSERVE = 'printf "%s" "{\\"mode\\":\\"observe\\"}" > /var/tmp/obs-graph-bridge-control.json';
const COMANDO_DO_MEDIASERVERD = "ps -ax -o pid=,command= | grep 'sbin/mediaserverd$'";

const doApp = nome => require(path.join(SERVICOS, nome));
const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
const falhas = [];

function conferir(nome, passou, detalhe) {
  if (!passou) falhas.push(nome);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

const naoDeu = (oQue, motivo) => console.log(`NÃO DEU | ${oQue} | ${motivo}`);

function prepararOAmbiente() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aparelho-440-'));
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

function pidDoMediaserverd() {
  try { return noAparelho(COMANDO_DO_MEDIASERVERD).split(/\s+/)[0] || null; } catch { return null; }
}

const lerEstado = () => JSON.parse(noAparelho('cat /var/tmp/obs-graph-bridge-status.json'));
const pedidos = estado => estado.deviceRequests || {};
const contagem = (estado, chave) => Number(pedidos(estado)[`${chave}Count`] || 0);
const contarFotosDoAparelho = () => Number(noAparelho('ls /var/mobile/Media/DCIM/*/ 2>/dev/null | wc -l'));
const perto = (valor, alvo) => Math.abs(Number(valor) - alvo) <= TOLERANCIA_DA_AREA;

function conferirOsGanchos(estado) {
  conferir(`a ponte instalada é a ${VERSAO_DA_PONTE}`, estado.version === VERSAO_DA_PONTE, `version=${estado.version}`);
  conferir('os ganchos essenciais da ponte estão prontos', estado.hooksReady === true, `hooksReady=${estado.hooksReady}`);
  for (const gancho of GANCHOS_DO_APARELHO) conferir(`o gancho ${gancho} está pronto`, estado[gancho] === true, `${gancho}=${estado[gancho]}`);
}

function conferirAAbertura(antes, depois) {
  for (const chave of PEDIDOS_DA_ABERTURA) {
    conferir(`abrir a Câmera anota ${chave}`, contagem(depois, chave) > contagem(antes, chave), `contagem ${contagem(antes, chave)} → ${contagem(depois, chave)}, último ${JSON.stringify(pedidos(depois)[chave])}`);
  }
  conferir('o teto da lanterna anotado é 1', Number(pedidos(depois).maxTorchLevel) === 1, `maxTorchLevel=${pedidos(depois).maxTorchLevel}`);
  conferir('o sequencial dos pedidos avançou', Number(depois.deviceRequestsSeq) > Number(antes.deviceRequestsSeq || 0), `deviceRequestsSeq ${antes.deviceRequestsSeq} → ${depois.deviceRequestsSeq}`);
}

function conferirOToque(antes, depois) {
  const area = pedidos(depois).exposureRect || {};
  conferir('o toque no centro anota uma nova exposição por área', contagem(depois, 'exposureRect') > contagem(antes, 'exposureRect'), `contagem ${contagem(antes, 'exposureRect')} → ${contagem(depois, 'exposureRect')}`);
  conferir('a área anotada é a do toque (0,35 × 0,47)', perto(area.largura, AREA_DE_EXPOSICAO_DO_TOQUE.largura) && perto(area.altura, AREA_DE_EXPOSICAO_DO_TOQUE.altura), JSON.stringify(area));
  conferir('o toque no centro anota um novo viés de exposição', contagem(depois, 'exposureTargetBias') > contagem(antes, 'exposureTargetBias'), `contagem ${contagem(antes, 'exposureTargetBias')} → ${contagem(depois, 'exposureTargetBias')}`);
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

async function percorrerOsGestos() {
  const pidInicial = pidDoMediaserverd();
  const antesDaCamera = lerEstado();
  conferirOsGanchos(antesDaCamera);
  try { noAparelho('killall Camera'); } catch {}
  gesto('abrir', 'com.apple.springboard');
  gesto('abrir', 'com.apple.camera');
  await esperar(ESPERA_DA_ABERTURA_MS);
  const aberta = lerEstado();
  conferirAAbertura(antesDaCamera, aberta);
  gesto(...TOQUE_NO_CENTRO);
  await esperar(ESPERA_DO_TOQUE_MS);
  const tocada = lerEstado();
  conferirOToque(aberta, tocada);
  const fotosAntes = contarFotosDoAparelho();
  gesto(...DISPARADOR);
  await esperar(ESPERA_DA_FOTO_MS);
  const fotosDepois = contarFotosDoAparelho();
  const final = lerEstado();
  console.log(`pedidos no fim: ${JSON.stringify(pedidos(final))}`);
  conferir('a foto sai com os ganchos de observação ligados', fotosDepois > fotosAntes, `arquivos em DCIM: ${fotosAntes} antes, ${fotosDepois} depois`);
  conferir('a injeção segue sem marca de falha', final.faulted !== true && Number(final.graphStarts) >= 1, `faulted=${final.faulted} graphStarts=${final.graphStarts}`);
  conferir('o mediaserverd é o mesmo do começo ao fim', pidInicial !== null && pidDoMediaserverd() === pidInicial, `pid ${pidInicial} → ${pidDoMediaserverd()}`);
}

async function encerrar(servico, pararAFonte) {
  pararAFonte();
  try { await servico.camera.setCameraInjection(false); } catch {}
  try { await servico.camLive.stop(); await servico.camera.stop(); } catch {}
  try { noAparelho(CONTROLE_EM_OBSERVE); } catch {}
}

async function principal() {
  if (!automacaoInstalada()) return naoDeu('pedidos do aparelho com a injeção ligada', `a automação do iPhone não está em ${PASTA_DA_AUTOMACAO}`);
  const pasta = prepararOAmbiente();
  const servico = montarOServico();
  let injecao = { pararAFonte: () => {} };
  try {
    injecao = { pararAFonte: () => {}, ...await ligarAInjecao(servico) };
    if (injecao.motivo) return naoDeu('pedidos do aparelho com a injeção ligada', injecao.motivo);
    await esperar(2000);
    await percorrerOsGestos();
  } finally {
    await encerrar(servico, injecao.pararAFonte);
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

principal().then(() => {
  if (falhas.length) { console.error(`FALHOU: ${falhas.join('; ')}`); process.exit(1); }
  process.exit(0);
}, erro => { console.error(`FALHOU ${erro.stack}`); process.exit(1); });
