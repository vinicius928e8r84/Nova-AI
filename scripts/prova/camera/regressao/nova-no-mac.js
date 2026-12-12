'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { chaveDoIphone, conhecidosDoIphone } = require('./casa');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const HOMEBREW = '/opt/homebrew/bin';
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const QUADRO = path.join(RAIZ, 'test', 'cam-live', 'fixtures', 'tiny.jpg');
const INTERVALO_DOS_QUADROS = 33;
const INTERVALO_DO_SOM = 100;
const TAXA_DO_SOM = 48000;
const QUADROS_POR_SEGUNDO = 30;
const PCM_DO_INTERVALO = Buffer.alloc(TAXA_DO_SOM * INTERVALO_DO_SOM / 1000 * 2 * 2);

const doApp = nome => require(path.join(SERVICOS, nome));

function criarPasta(...partes) {
  const pasta = path.join(...partes);
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function prepararOAmbiente(casa) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-camera-'));
  const chaves = criarPasta(pasta, 'dados', 'iphone-ssh');
  fs.symlinkSync(chaveDoIphone(casa), path.join(chaves, 'id_iphone'));
  fs.copyFileSync(conhecidosDoIphone(casa), path.join(chaves, 'known_hosts'));
  const ferramentas = criarPasta(pasta, 'recursos', 'ios-tools', 'bin');
  for (const nome of FERRAMENTAS_USB) fs.symlinkSync(path.join(HOMEBREW, nome), path.join(ferramentas, nome));
  process.env.NOVA_USER_DATA = path.join(pasta, 'dados');
  process.env.NOVA_SMOKE_TEST = '1';
  process.resourcesPath = path.join(pasta, 'recursos');
  return pasta;
}

function alimentarAFonte(camLive) {
  const quadro = fs.readFileSync(QUADRO);
  const quadros = setInterval(() => camLive.frame(quadro), INTERVALO_DOS_QUADROS);
  const som = setInterval(() => camLive.pcm({ data: PCM_DO_INTERVALO, sampleRate: TAXA_DO_SOM }), INTERVALO_DO_SOM);
  return () => {
    clearInterval(quadros);
    clearInterval(som);
  };
}

function montarOsServicos() {
  const PhysicalMobileService = doApp('physicalMobileService');
  const { CamLiveIphone } = doApp('cam-live-iphone');
  const celular = new PhysicalMobileService(null, { getPath: () => process.env.NOVA_USER_DATA });
  const camLive = new CamLiveIphone({ getMobileService: () => celular, ffmpegPath: path.join(HOMEBREW, 'ffmpeg') });
  celular.camLiveIphone = camLive;
  return { celular, camLive, camera: celular.iosCamera() };
}

async function acharOIphone(celular) {
  const aparelhos = (await celular.getIosDevices()).filter(aparelho => aparelho.ios);
  if (aparelhos.length !== 1) throw new Error(`${aparelhos.length} iPhone(s) por USB; a prova espera um`);
  return aparelhos[0];
}

async function partirACamLive(camLive, aparelho) {
  const partida = await camLive.start({ target: 'iphone', sampleRate: TAXA_DO_SOM, fps: QUADROS_POR_SEGUNDO, deviceId: aparelho.id });
  if (partida.ok !== true) throw new Error(`o CAM LIVE não partiu: ${partida.error}`);
}

async function ligarACamera(camera) {
  const ligada = await camera.setCameraInjection(true);
  if (ligada.success !== true) throw new Error(`a injeção não ligou: ${ligada.message || ligada.error}`);
}

async function ligarAInjecao(casa) {
  const pasta = prepararOAmbiente(casa);
  const { celular, camLive, camera } = montarOsServicos();
  let pararAFonte = () => null;
  const desligar = async () => {
    pararAFonte();
    await camera.setCameraInjection(false).catch(() => null);
    await camLive.stop().catch(() => null);
    await camera.stop().catch(() => null);
    fs.rmSync(pasta, { recursive: true, force: true });
  };
  try {
    await partirACamLive(camLive, await acharOIphone(celular));
    pararAFonte = alimentarAFonte(camLive);
    await ligarACamera(camera);
  } catch (erro) {
    await desligar();
    throw erro;
  }
  return { desligar };
}

module.exports = { ligarAInjecao };
