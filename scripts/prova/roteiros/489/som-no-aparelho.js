'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { ROTAS, SEGURAR_EM_MS, criarToque, percorrer } = require('./toques');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const CASA = os.userInfo().homedir;
const HOMEBREW = '/opt/homebrew/bin';
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const ESTADO = '/var/tmp/obs-graph-bridge-status.json';
const PCM_DE_100_MS = Buffer.alloc(48000 / 10 * 2);
const APLICATIVOS = [
  { nome: 'Instagram', id: 'com.burbn.instagram' },
  { nome: 'WhatsApp', id: 'net.whatsapp.WhatsApp' },
];
const CAMERA = 'com.apple.camera';
const ABERTURA_DO_APLICATIVO_EM_MS = 5000;
const PATH_DO_APARELHO = 'PATH=/var/jb/usr/bin:/usr/bin:/bin';
const JANELA_DA_CAMERA_EM_MS = 30000;
const QUADRO = fs.readFileSync(path.join(RAIZ, 'test', 'cam-live', 'fixtures', 'tiny.jpg'));

const doApp = nome => require(path.join(SERVICOS, nome));
const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
const conferencias = [];

function conferir(nome, passou, detalhe) {
  conferencias.push(passou);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

function informar(nome, detalhe) {
  console.log(`informa | ${nome} | ${detalhe}`);
}

function prepararOAmbiente() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aparelho-489-'));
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
  return { celular, camLive, camera: celular.iosCamera(), tocar: criarToque(RAIZ, CASA) };
}

async function lerEstado(camera) {
  try {
    return JSON.parse(await camera.ssh(`cat ${ESTADO}`));
  } catch (erro) {
    return {};
  }
}

const numero = (estado, chave) => Number(estado[chave] || 0);
const diferenca = (antes, depois, chave) => numero(depois, chave) - numero(antes, chave);

function alimentarAFonte(camLive) {
  const quadros = setInterval(() => camLive.frame(QUADRO), 66);
  const audio = setInterval(() => camLive.pcm({ data: PCM_DE_100_MS, sampleRate: 48000 }), 100);
  return () => { clearInterval(quadros); clearInterval(audio); };
}

async function abrirEEsperar({ celular, camera }, idDoAparelho, aplicativo, janela) {
  await celular.iosControlApp(idDoAparelho, 'com.apple.Preferences', 'open');
  await esperar(1500);
  const antes = await lerEstado(camera);
  await celular.iosControlApp(idDoAparelho, aplicativo, 'open');
  await esperar(janela);
  const depois = await lerEstado(camera);
  await celular.iosControlApp(idDoAparelho, 'com.apple.Preferences', 'open');
  return { antes, depois };
}

async function fecharOAplicativo(camera, processo) {
  await camera.ssh(`${PATH_DO_APARELHO} killall -9 ${processo} 2>/dev/null; true`);
}

async function acordarATela(tocar) {
  for (let vez = 0; vez < 2; vez++) {
    await tocar(['abrir', 'com.apple.springboard']);
    await esperar(1000);
  }
}

async function gravarNoAplicativo(servico, idDoAparelho, aplicativo) {
  const { celular, camera, tocar } = servico;
  const rota = ROTAS[aplicativo.id];
  await fecharOAplicativo(camera, rota.processo);
  await celular.iosControlApp(idDoAparelho, 'com.apple.Preferences', 'open');
  await esperar(1500);
  const antes = await lerEstado(camera);
  await celular.iosControlApp(idDoAparelho, aplicativo.id, 'open');
  await esperar(ABERTURA_DO_APLICATIVO_EM_MS);
  try {
    await percorrer(rota, tocar, esperar);
    return { antes, depois: await lerEstado(camera) };
  } finally {
    await fecharOAplicativo(camera, rota.processo);
    await celular.iosControlApp(idDoAparelho, 'com.apple.Preferences', 'open');
  }
}

async function medirOAplicativo(servico, idDoAparelho, aplicativo) {
  const { antes, depois } = await gravarNoAplicativo(servico, idDoAparelho, aplicativo);
  const medida = {
    trocados: diferenca(antes, depois, 'audioPcmReplaced'),
    microfone: diferenca(antes, depois, 'audioPcmUnreplaced'),
    falhas: diferenca(antes, depois, 'audioPcmFetchFailures'),
    silencios: diferenca(antes, depois, 'audioPcmSilenced'),
  };
  const grafo = `${diferenca(antes, depois, 'graphStarts')} grafo(s) iniciado(s), ${diferenca(antes, depois, 'remoteQueueRenders')} amostra(s) na fila remota`;
  informar(aplicativo.nome, `câmera do app aberta e ${SEGURAR_EM_MS / 1000} s gravando: ${medida.trocados} troca(s), ${medida.microfone} com microfone, ${medida.falhas} falha(s) de busca, ${medida.silencios} silêncio(s); ${grafo}`);
  return medida;
}

function provarAsFilas(medidas) {
  conferir('pelo menos um aplicativo (Instagram ou WhatsApp) grava o som do CAM LIVE pela fila de áudio', medidas.some(medida => medida.trocados > 0), medidas.map(medida => medida.trocados).join(' / '));
  conferir('nenhuma amostra do microfone real passa sem troca e a busca do som não falha', medidas.every(medida => medida.microfone === 0 && medida.falhas === 0), medidas.map(medida => `${medida.microfone}+${medida.falhas}`).join(' / '));
}

async function informarACamera(servico, idDoAparelho) {
  const { antes, depois } = await abrirEEsperar(servico, idDoAparelho, CAMERA, JANELA_DA_CAMERA_EM_MS);
  informar('Câmera: pacotes de som trocados no filme (sobem só enquanto alguém grava um vídeo na janela)', `${diferenca(antes, depois, 'audioReplaced')} troca(s), ${diferenca(antes, depois, 'audioDropped')} descarte(s)`);
}

async function provarNoMac() {
  const pasta = prepararOAmbiente();
  const servico = montarOServico();
  try {
    const aparelhos = await servico.celular.getIosDevices();
    conferir('getIosDevices acha um iPhone por USB', aparelhos.filter(aparelho => aparelho.ios).length === 1, `${aparelhos.length} aparelho(s)`);
    const [aparelho = {}] = aparelhos;
    const partida = await servico.camLive.start({ target: 'iphone', sampleRate: 48000, fps: 15, deviceId: aparelho.id });
    conferir('camlive start pelo USB a 48 kHz', partida.ok === true, partida.error || `${partida.sampleRate} Hz`);
    const pararAFonte = alimentarAFonte(servico.camLive);
    try {
      await esperar(3000);
      await acordarATela(servico.tocar);
      const ligada = await servico.camera.setCameraInjection(true);
      conferir('setCameraInjection(true) pelo CAM LIVE', ligada.success === true, ligada.message || ligada.error);
      const medidas = [];
      for (const aplicativo of APLICATIVOS) medidas.push(await medirOAplicativo(servico, aparelho.id, aplicativo));
      provarAsFilas(medidas);
      await informarACamera(servico, aparelho.id);
      await servico.camera.setCameraInjection(false);
    } finally {
      pararAFonte();
    }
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

principal().then(codigo => process.exit(codigo), erro => {
  console.error(`FALHOU | a prova parou | ${erro.message}`);
  process.exit(1);
});
