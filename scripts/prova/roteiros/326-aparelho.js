'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const CASA = os.userInfo().homedir;
const HOMEBREW = '/opt/homebrew/bin';
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const CONTROLE = '/var/tmp/obs-graph-bridge-control.json';
const ESTADO = '/var/tmp/obs-graph-bridge-status.json';
const IDIOMA_DA_PROVA = 'en-US';
const QUADRO = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'test', 'cam-live', 'fixtures', 'tiny.jpg'));
const PCM_DE_100_MS = Buffer.alloc(48000 / 10 * 2 * 2);

const doApp = nome => require(path.join(SERVICOS, nome));
const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
const conferencias = [];

function conferir(nome, passou, detalhe) {
  conferencias.push(passou);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

function criarPasta(...partes) {
  const pasta = path.join(...partes);
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function prepararOAmbiente() {
  const pasta = fs.mkdtempSync(path.join(criarPasta(os.tmpdir()), 'aparelho-326-'));
  const chaves = criarPasta(pasta, 'dados', 'iphone-ssh');
  fs.symlinkSync(path.join(CASA, '.ssh', 'id_ed25519'), path.join(chaves, 'id_iphone'));
  fs.copyFileSync(path.join(CASA, '.ssh', 'known_hosts_iphone'), path.join(chaves, 'known_hosts'));
  const ferramentas = criarPasta(pasta, 'recursos', 'ios-tools', 'bin');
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

async function lerJson(camera, arquivo) {
  try {
    return JSON.parse(await camera.ssh(`cat ${arquivo}`));
  } catch (erro) {
    return { erro: erro.message };
  }
}

function alimentarAFonte(camLive) {
  const quadros = setInterval(() => camLive.frame(QUADRO), 66);
  const audio = setInterval(() => camLive.pcm({ data: PCM_DE_100_MS, sampleRate: 48000 }), 100);
  return () => { clearInterval(quadros); clearInterval(audio); };
}

const quadrosEntregues = estado => Number(estado.emittedVideo || 0) + Number(estado.redirected || 0);

async function quadrosComACameraAberta(celular, camera, idDoAparelho) {
  await celular.iosControlApp(idDoAparelho, 'com.apple.Preferences', 'open');
  await esperar(1500);
  const antes = quadrosEntregues(await lerJson(camera, ESTADO));
  await celular.iosControlApp(idDoAparelho, 'com.apple.camera', 'open');
  await esperar(8000);
  return quadrosEntregues(await lerJson(camera, ESTADO)) - antes;
}

const descrever = resposta => resposta.message || resposta.error;
const comNomeEscondido = ({ deviceName, ...stats }) => JSON.stringify({ ...stats, deviceName: deviceName ? 'preenchido' : '' });
const fonteFresca = stats => stats.frameFresh === true && stats.audioFresh === true;
const estaAoVivo = stats => stats.status === 'AO VIVO' && fonteFresca(stats);
const respondeu = (resposta, frase) => resposta.success === true && frase.test(resposta.message);
const injetaEm = (controle, url) => controle.mode === 'inject' && controle.url === url;
const LIGADA = /^Injeção ligada\./;
const DESLIGADA = /^Injeção desligada\./;

async function modoDoControle(camera) {
  return (await lerJson(camera, CONTROLE)).mode;
}

async function provarAEscolhaEAPartida({ celular, camLive, camera }) {
  const aparelhos = await celular.getIosDevices();
  conferir('getIosDevices acha um iPhone por USB', aparelhos.filter(aparelho => aparelho.ios).length === 1, `${aparelhos.length} aparelho(s)`);
  const ponte = await camera.status();
  conferir('a ponte da câmera está pronta', ponte.ready === true, ponte.bridgeVersion || ponte.error);
  const [aparelho = {}] = aparelhos;
  const partida = await camLive.start({ target: 'iphone', sampleRate: 48000, fps: 15, deviceId: aparelho.id });
  conferir('camlive start pelo USB', partida.ok === true, partida.error || `${partida.sampleRate} Hz`);
  return aparelho.id;
}

async function provarAInjecaoPeloCamLive(servico, idDoAparelho) {
  const { celular, camLive, camera } = servico;
  const ligada = await camera.setCameraInjection(true);
  conferir('setCameraInjection(true) pelo CAM LIVE', respondeu(ligada, LIGADA), descrever(ligada));
  const controle = await lerJson(camera, CONTROLE);
  conferir('o controle vai para inject com a URL do CAM LIVE', injetaEm(controle, camLive.mediaEndpoint().url), `${controle.mode}, ${controle.socket ? 'socket unix' : 'tcp'}`);
  const quadros = await quadrosComACameraAberta(celular, camera, idDoAparelho);
  conferir('a Câmera do iPhone recebe os quadros do CAM LIVE', quadros > 0, `${quadros} quadro(s) em 8 s`);
  const desligada = await camera.setCameraInjection(false);
  conferir('setCameraInjection(false) pelo CAM LIVE', respondeu(desligada, DESLIGADA), descrever(desligada));
  conferir('o controle volta para observe', await modoDoControle(camera) === 'observe', 'observe');
}

async function provarOAoVivo(servico, idDoAparelho) {
  const pararAFonte = alimentarAFonte(servico.camLive);
  try {
    await esperar(3000);
    const stats = servico.camLive.stats();
    conferir('stats mostra AO VIVO com a fonte', estaAoVivo(stats), comNomeEscondido(stats));
    await provarAInjecaoPeloCamLive(servico, idDoAparelho);
  } finally {
    pararAFonte();
  }
}

async function provarAParada({ camLive, camera }) {
  const parada = await camLive.stop();
  conferir('camlive stop termina', parada.ok === true, comNomeEscondido(camLive.stats()));
  conferir('camlive stop devolve a câmera ao observe', await modoDoControle(camera) === 'observe', 'observe');
}

async function provarOVideoLocal({ camera }, pasta) {
  const video = path.join(pasta, 'clipe.mp4');
  fs.copyFileSync(path.join(__dirname, '..', '..', '..', 'test', 'cam-live', 'fixtures', 'clip.mp4'), video);
  try {
    const inicio = await camera.startCamSpoof(video);
    conferir('CAM spoof com vídeo local abre a transmissão', camera.transmissaoLocalAtiva(), descrever(inicio));
    const ligada = await camera.setCameraInjection(true);
    conferir('setCameraInjection(true) com o vídeo local', respondeu(ligada, LIGADA), descrever(ligada));
    conferir('o controle vai para inject com a URL do vídeo local', injetaEm(await lerJson(camera, CONTROLE), camera.url), 'inject');
    conferir('o heartbeat local fica suspenso', camera.heartbeat === null, 'suspenso');
    const desligada = await camera.setCameraInjection(false);
    conferir('setCameraInjection(false) com o vídeo local', respondeu(desligada, DESLIGADA), descrever(desligada));
    conferir('o controle volta para observe', await modoDoControle(camera) === 'observe', 'observe');
  } finally {
    await camera.stop();
  }
}

function capturarOsCanais() {
  const canais = new Map();
  doApp('idioma-ipc').register(null, { handle: (canal, tratador) => canais.set(canal, tratador) });
  return (canal, pedido) => canais.get(canal)(null, pedido);
}

const quantosAvisos = resposta => resposta.error || `${(resposta.avisos || []).length} aviso(s)`;

async function provarOIdioma() {
  const chamar = capturarOsCanais();
  const inicial = await chamar('spoofer:get-language', { domain: 'global' });
  conferir('spoofer:get-language lê o idioma do aparelho', inicial.success === true && !!inicial.language, `${inicial.language} (${inicial.locale})`);
  if (!inicial.success || !inicial.language) return;
  const aplicado = await chamar('spoofer:apply-language', { language: IDIOMA_DA_PROVA, domain: 'global', confirmGlobal: true, limparApps: false });
  conferir('spoofer:apply-language sem respring confirma', aplicado.success === true && aplicado.aplicado === IDIOMA_DA_PROVA, `${aplicado.aplicado}, ${quantosAvisos(aplicado)}`);
  const lido = await chamar('spoofer:get-language', { domain: 'global' });
  conferir('spoofer:get-language lê o idioma aplicado', lido.language === IDIOMA_DA_PROVA, `${lido.language} (${lido.locale})`);
  const devolvido = await chamar('spoofer:apply-language', { language: inicial.language, locale: inicial.locale, domain: 'global', confirmGlobal: true, limparApps: false, respring: true });
  conferir('spoofer:apply-language com respring devolve o idioma de antes', devolvido.success === true && devolvido.aplicado === inicial.language, `${devolvido.aplicado} (${devolvido.locale}), ${quantosAvisos(devolvido)}`);
  await esperar(15000);
  const final = await chamar('spoofer:get-language', { domain: 'global' });
  conferir('o aparelho volta ao idioma e à região de antes', final.language === inicial.language && final.locale === inicial.locale, `${final.language} (${final.locale})`);
}

async function provarNoMac() {
  const pasta = prepararOAmbiente();
  const servico = montarOServico();
  try {
    const idDoAparelho = await provarAEscolhaEAPartida(servico);
    await provarOAoVivo(servico, idDoAparelho);
    await provarAParada(servico);
    await provarOVideoLocal(servico, pasta);
    await provarOIdioma();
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
