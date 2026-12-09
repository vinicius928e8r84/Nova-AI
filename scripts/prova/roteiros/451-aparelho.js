'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const CASA = os.userInfo().homedir;
const AUTOMACAO = path.join(CASA, '.local', 'share', 'iphone-auto', 'iphone.sh');
const HOMEBREW = '/opt/homebrew/bin';
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const ESTADO = '/var/tmp/obs-graph-bridge-status.json';
const QUADRO = fs.readFileSync(path.join(RAIZ, 'test', 'cam-live', 'fixtures', 'tiny.jpg'));
const PCM_DE_100_MS = Buffer.alloc(48000 / 10 * 2 * 2);
const CAMPOS_DESTA_PR = ['ExposureTime', 'FNumber', 'ISO', 'BrightnessValue', 'FocalLength', 'FocalLengthIn35mmFormat', 'LensModel'];
const CAMPOS_DE_FORA = ['ApertureValue', 'ShutterSpeedValue', 'ExposureProgram', 'ExposureMode', 'LensInfo', 'SubjectArea', 'WhiteBalance'];
const LENTE_DA_PESQUISA = 'iPhone 8 Plus back dual camera 3.99mm f/1.8';
const LIMITE_DO_GESTO_MS = 30000;
const LIMITE_DA_PARADA_MS = 20000;
const conferencias = [];

const doApp = nome => require(path.join(SERVICOS, nome));
const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
function encerrarOGrupo(filho) {
  try {
    process.kill(-filho.pid, 'SIGKILL');
  } catch {
    filho.kill('SIGKILL');
  }
}

function gesto(...argumentos) {
  const nome = `iphone.sh ${argumentos.join(' ')}`;
  return new Promise((resolve, reject) => {
    const filho = spawn('bash', [AUTOMACAO, ...argumentos], { stdio: 'ignore', detached: true, env: { ...process.env, HOME: CASA } });
    const estouro = setTimeout(() => {
      encerrarOGrupo(filho);
      reject(new Error(`${nome} passou de ${LIMITE_DO_GESTO_MS / 1000} s e foi encerrado`));
    }, LIMITE_DO_GESTO_MS);
    filho.on('error', erro => { clearTimeout(estouro); reject(erro); });
    filho.on('exit', (codigo, sinal) => {
      clearTimeout(estouro);
      if (codigo === 0) resolve();
      else reject(new Error(`${nome} saiu com ${codigo === null ? sinal : codigo}`));
    });
  });
}

async function acordarATela() {
  await gesto('abrir', 'com.apple.springboard');
  await esperar(1000);
  await gesto('abrir', 'com.apple.springboard');
  await esperar(1000);
}

const comLimite = (promessa, ms) => Promise.race([promessa, esperar(ms)]);

function matarOsTuneis({ camLive, camera }) {
  for (const tunel of [camLive.tunnel, camera.tunnelProcess]) {
    if (tunel) tunel.kill('SIGKILL');
  }
}

async function pararOServico(servico) {
  await comLimite(servico.camLive.stop().catch(() => {}), LIMITE_DA_PARADA_MS);
  await comLimite(servico.camera.stop().catch(() => {}), LIMITE_DA_PARADA_MS);
  matarOsTuneis(servico);
}

function conferir(nome, passou, detalhe) {
  conferencias.push(passou);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

function naoDeu(o, motivo) {
  console.log(`NÃO DEU | ${o} | ${motivo}`);
}

function prepararOAmbiente() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aparelho-451-'));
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

const fotosDaPonte = async camera => Number(JSON.parse(await camera.ssh(`cat ${ESTADO}`)).emittedStill || 0);

function ssh() {
  const exigirOpenssh = require(path.join(SERVICOS, 'tool-paths')).exigirOpenssh;
  const base = ['-p', '2222', ...require(path.join(SERVICOS, 'iphone-ssh')).sshOptions(), '-o', 'BatchMode=yes', 'mobile@127.0.0.1'];
  return comando => execFileSync(exigirOpenssh('ssh'), [...base, comando], { maxBuffer: 256 * 1024 * 1024 });
}

const ULTIMA = 'ls -t /var/mobile/Media/DCIM/*/*.HEIC /var/mobile/Media/DCIM/*/*.JPG 2>/dev/null | head -1';

async function tirarAFoto(camera, pasta, nome) {
  const remoto = ssh();
  const antes = remoto(ULTIMA).toString().trim();
  await acordarATela();
  await gesto('abrir', 'com.apple.camera');
  await esperar(4000);
  const emitidasAntes = await fotosDaPonte(camera);
  await gesto('tap', 621, 1950);
  await esperar(5000);
  const emitidas = await fotosDaPonte(camera) - emitidasAntes;
  const depois = remoto(ULTIMA).toString().trim();
  if (!depois || depois === antes) return { emitidas, arquivo: null };
  const arquivo = path.join(pasta, `${nome}-${path.basename(depois)}`);
  fs.writeFileSync(arquivo, remoto(`cat ${depois}`));
  return { emitidas, arquivo };
}

const lerExif = arquivo => JSON.parse(execFileSync(path.join(HOMEBREW, 'exiftool'), ['-j', '-n', arquivo]).toString())[0];

function identidadeApex(exif) {
  const esperado = 2 * Math.log2(exif.FNumber) - Math.log2(exif.ExposureTime) - Math.log2(exif.ISO / 3.125);
  return Math.abs(esperado - exif.BrightnessValue) < 0.05;
}

function conferirADesligada(foto) {
  conferir('injeção desligada: a ponte não emite foto nenhuma', foto.emitidas === 0, `${foto.emitidas} fotos emitidas`);
  conferir('injeção desligada: a foto sai do sensor real, com a lente da pesquisa', foto.arquivo !== null && lerExif(foto.arquivo).LensModel === LENTE_DA_PESQUISA, foto.arquivo ? lerExif(foto.arquivo).LensModel : 'sem foto');
}

const valoresDoModelo = exif => identidadeApex(exif) && exif.ISO >= 20 && exif.ISO <= 2000 && exif.ExposureCompensation === 0;
const identidadeDaLinhaDeBase = exif => exif.Make === 'Apple' && exif.Model === 'iPhone 8 Plus';
const tamanhoDaLinhaDeBase = exif => exif.ImageWidth === 4032 && exif.ImageHeight === 3024 && exif.Orientation === 6;
const temFuso = exif => typeof exif.OffsetTimeOriginal === 'string' && exif.OffsetTimeOriginal.length > 0;

function conferirOsCampos(exif) {
  const faltam = CAMPOS_DESTA_PR.filter(campo => exif[campo] === undefined);
  const aviso = 'a ponte do aparelho pode ser a anterior: o lote devolve o pacote anterior antes dos itens próprios';
  conferir('injeção ligada: o EXIF da foto injetada tem exposição e lente', faltam.length === 0, faltam.length ? `faltam ${faltam.join(', ')} (${aviso})` : 'os sete campos presentes');
  return faltam.length === 0;
}

function conferirOsValores(exif) {
  conferir('injeção ligada: a lente é a da pesquisa', exif.LensModel === LENTE_DA_PESQUISA, `${exif.LensModel}`);
  conferir('injeção ligada: valores do modelo da ponte (brilho fecha a conta APEX, ISO de 20 a 2000, viés 0)', valoresDoModelo(exif), `ISO ${exif.ISO}, ${exif.ExposureTime} s, brilho ${exif.BrightnessValue}`);
}

function conferirOQueNaoMudou(exif) {
  conferir('injeção ligada: marca e modelo como na linha de base', identidadeDaLinhaDeBase(exif), `${exif.Make} ${exif.Model}`);
  conferir('injeção ligada: tamanho e orientação como na linha de base', tamanhoDaLinhaDeBase(exif), `${exif.ImageWidth}x${exif.ImageHeight} orientação ${exif.Orientation}`);
  conferir('injeção ligada: o horário tem fuso', temFuso(exif), `${exif.DateTimeOriginal} ${exif.OffsetTimeOriginal}`);
}

const camposDeForaQueFaltam = exif => CAMPOS_DE_FORA.filter(campo => exif[campo] === undefined);

function mostrarOQueFalta(exif) {
  const faltam = camposDeForaQueFaltam(exif);
  console.log(`info | campos de fora desta PR que ainda faltam: ${faltam.join(', ') || 'nenhum'}; MeteringMode ${exif.MeteringMode} (real 5)`);
}

function conferirALigada(foto) {
  conferir('injeção ligada: a ponte emitiu a foto salva', foto.emitidas > 0, `${foto.emitidas} fotos emitidas`);
  if (!foto.arquivo) return conferir('injeção ligada: apareceu uma foto nova', false, 'nenhuma foto nova no DCIM');
  const exif = lerExif(foto.arquivo);
  if (!conferirOsCampos(exif)) return;
  conferirOsValores(exif);
  conferirOQueNaoMudou(exif);
  mostrarOQueFalta(exif);
}

async function provarNoMac() {
  const pasta = prepararOAmbiente();
  const servico = montarOServico();
  let pararAFonte = () => {};
  try {
    const [aparelho = {}] = await servico.celular.getIosDevices();
    const partida = await servico.camLive.start({ target: 'iphone', sampleRate: 48000, fps: 30, deviceId: aparelho.id });
    conferir('camlive start pelo USB', partida.ok === true, partida.error || `${partida.sampleRate} Hz`);
    pararAFonte = alimentarAFonte(servico.camLive);
    await esperar(3000);
    await servico.camera.setCameraInjection(false);
    conferirADesligada(await tirarAFoto(servico.camera, pasta, 'desligada'));
    const ligada = await servico.camera.setCameraInjection(true);
    conferir('injeção ligada pelo app', ligada.success === true, ligada.message || ligada.error);
    conferirALigada(await tirarAFoto(servico.camera, pasta, 'ligada'));
    await servico.camera.setCameraInjection(false);
  } finally {
    pararAFonte();
    await pararOServico(servico);
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

async function principal() {
  if (process.platform !== 'darwin') return naoDeu('foto no aparelho', 'o iPhone desta prova é o 8 Plus do Mac, na porta 2222 que o app usa');
  if (!fs.existsSync(AUTOMACAO)) return naoDeu('tocar no aparelho', `o iphone.sh instalado, com o venv ao lado, não está em ${AUTOMACAO}`);
  if (!fs.existsSync(path.join(HOMEBREW, 'exiftool'))) return naoDeu('ler o EXIF da foto', 'exiftool não está em /opt/homebrew/bin');
  await provarNoMac();
  process.exitCode = conferencias.length && conferencias.every(Boolean) ? 0 : 1;
}

if (require.main === module) {
  principal().catch(erro => {
    console.error(`FALHOU | a prova parou | ${erro.message}`);
    process.exitCode = 1;
  }).finally(() => process.exit());
}

module.exports = { valoresDoModelo, camposDeForaQueFaltam };
