'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { criarToque } = require('../489/toques');
const { medidaDoSom } = require('./resultado-da-pagina');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const CASA = os.userInfo().homedir();
const HOMEBREW = '/opt/homebrew/bin';
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const ESTADO_DA_UNIDADE = '/var/tmp/obs-graph-bridge-unidade.json';
const PORTA_NO_APARELHO = 8777;
const SEGUNDOS_DA_PAGINA = 6;
const ESPERA_DA_CARGA_EM_MS = 4000;
const ESPERA_DA_MEDIDA_EM_MS = (SEGUNDOS_DA_PAGINA + 8) * 1000;
const QUADRO = fs.readFileSync(path.join(RAIZ, 'test', 'cam-live', 'fixtures', 'tiny.jpg'));
const AMOSTRAS_DO_TOM = 4800;

const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
const conferencias = [];

function conferir(nome, passou, detalhe) {
  conferencias.push(passou);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

function informar(nome, detalhe) {
  console.log(`informa | ${nome} | ${detalhe}`);
}

function tomDe1kHz(amplitude) {
  const bloco = Buffer.alloc(AMOSTRAS_DO_TOM * 2);
  for (let i = 0; i < AMOSTRAS_DO_TOM; i++)
    bloco.writeInt16LE(Math.round(amplitude * Math.sin(2 * Math.PI * 1000 * i / 48000)), i * 2);
  return bloco;
}

function prepararOAmbiente() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aparelho-439-'));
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
  const PhysicalMobileService = require(path.join(RAIZ, 'app', 'electron', 'services', 'physicalMobileService'));
  const { CamLiveIphone } = require(path.join(RAIZ, 'app', 'electron', 'services', 'cam-live-iphone'));
  const celular = new PhysicalMobileService(null, { getPath: () => process.env.NOVA_USER_DATA });
  const camLive = new CamLiveIphone({ getMobileService: () => celular, ffmpegPath: path.join(HOMEBREW, 'ffmpeg') });
  celular.camLiveIphone = camLive;
  return { celular, camLive, camera: celular.iosCamera(), tocar: criarToque(RAIZ, CASA) };
}

function alimentarAFonte(camLive, tom) {
  const quadros = setInterval(() => camLive.frame(QUADRO), 66);
  const audio = setInterval(() => camLive.pcm({ data: tom, sampleRate: 48000 }), 100);
  return () => { clearInterval(quadros); clearInterval(audio); };
}

function primeiraPortaLivre() {
  return new Promise((resolve, reject) => {
    const teste = http.createServer(() => {});
    teste.once('error', reject);
    teste.listen(0, '127.0.0.1', () => {
      const porta = teste.address().port;
      teste.close(() => resolve(porta));
    });
  });
}

function servirAPagina(pasta, porta) {
  const paginas = fs.mkdtempSync(path.join(os.tmpdir(), 'pagina-439-'));
  fs.copyFileSync(path.join(RAIZ, 'scripts', 'prova', 'camera', 'pagina-de-prova.html'), path.join(paginas, 'index.html'));
  const resultado = path.join(pasta, 'resultado-da-pagina.jsonl');
  const servidor = spawn('python3', [path.join(RAIZ, 'scripts', 'prova', 'camera', 'servidor-da-pagina.py'), paginas, String(porta), resultado]);
  return new Promise((resolve, reject) => {
    servidor.on('error', reject);
    const teste = http.get({ host: '127.0.0.1', port: porta, path: '/' }, resposta => {
      resposta.resume();
      resolve({ servidor, porta, resultado });
    });
    teste.on('error', () => reject(new Error(`a página de prova não abriu na porta ${porta}`)));
  });
}

function abrirOTunel(portaLocal) {
  const filho = spawn('ssh', ['-p', '2222', '-i', path.join(CASA, '.ssh', 'id_ed25519'),
    '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new',
    `-oUserKnownHostsFile=${path.join(CASA, '.ssh', 'known_hosts_iphone')}`,
    '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=5', '-N',
    '-R', `127.0.0.1:${PORTA_NO_APARELHO}:127.0.0.1:${portaLocal}`, 'mobile@127.0.0.1']);
  return new Promise((resolve, reject) => {
    const limite = setTimeout(() => (filho.exitCode === null ? resolve(filho) : reject(new Error('o túnel da página saiu cedo'))), 2000);
    filho.on('error', erro => { clearTimeout(limite); reject(erro); });
    filho.on('exit', () => { clearTimeout(limite); reject(new Error('o túnel da página saiu cedo')); });
  });
}

async function lerEstado(camera, caminho) {
  try {
    return JSON.parse(await camera.ssh(`cat ${caminho}`));
  } catch (_) {
    return {};
  }
}

const diferenca = (antes, depois, chave) => Number(depois[chave] || 0) - Number(antes[chave] || 0);

function novoResultado(caminho, offset) {
  if (!fs.existsSync(caminho)) return { medida: null, offset };
  const texto = fs.readFileSync(caminho);
  const pedaco = texto.subarray(offset).toString('utf8');
  return { medida: medidaDoSom(pedaco), offset: texto.length };
}

async function medirARodada(servico, resultado, indice) {
  const { camera, tocar } = servico;
  await camera.ssh('killall -9 MobileSafari com.apple.WebKit.GPU 2>/dev/null; true');
  await esperar(1500);
  const antes = await lerEstado(camera, ESTADO_DA_UNIDADE);
  const antesDoResultado = fs.existsSync(resultado) ? fs.statSync(resultado).size : 0;
  await camera.ssh(`uiopen 'http://127.0.0.1:${PORTA_NO_APARELHO}/?modo=som&segundos=${SEGUNDOS_DA_PAGINA}&rodada=${indice}'`);
  await esperar(ESPERA_DA_CARGA_EM_MS);
  await tocar(['tap', '540', '960']);
  await esperar(2000);
  await tocar(['tap', '540', '960']);
  await esperar(ESPERA_DA_MEDIDA_EM_MS);
  const depois = await lerEstado(camera, ESTADO_DA_UNIDADE);
  const { medida } = novoResultado(resultado, antesDoResultado);
  return { antes, depois, medida };
}

function notaDaMedida(medida) {
  if (!medida) return 'sem resultado da página';
  if (medida.erro) return `erro da página: ${medida.erro}`;
  return `nível máximo ${medida.nivelMaximo}, frequência ${medida.frequenciaHz} Hz`;
}

function nivelDaMedida(medida) {
  return medida && medida.nivelMaximo !== undefined ? medida.nivelMaximo : null;
}

function oTomChegouDoCamLive(medida, trocados, falhas) {
  const nivel = nivelDaMedida(medida);
  if (nivel === null) return false;
  if (nivel < 0.15) return false;
  const frequencia = Number(medida.frequenciaHz || 0);
  if (frequencia < 900 || frequencia > 1100) return false;
  if (trocados <= 10) return false;
  return falhas <= 5;
}

function aSalaSozinha(medida) {
  const nivel = nivelDaMedida(medida);
  return nivel !== null && nivel < 0.1;
}

function julgarARodada(rodada, medida, trocados, falhas) {
  const nota = `${notaDaMedida(medida)}; ${trocados} troca(s) na unidade, ${falhas} falha(s) de busca`;
  if (rodada.injecao) conferir('com a injeção ligada, o Safari recebe o tom do CAM LIVE pela unidade de áudio', oTomChegouDoCamLive(medida, trocados, falhas), nota);
  else conferir('sem injeção, a página ouve a sala, sem o tom (linha de base)', aSalaSozinha(medida), nota);
}

async function provarNoMac() {
  const pasta = prepararOAmbiente();
  const servico = montarOServico();
  const tom = tomDe1kHz(16000);
  const porta = await primeiraPortaLivre();
  const paginas = await servirAPagina(pasta, porta);
  const tunel = await abrirOTunel(porta);
  const rodadas = [
    { indice: 1, injecao: false },
    { indice: 2, injecao: true },
  ];
  try {
    const aparelhos = await servico.celular.getIosDevices();
    const [aparelho = {}] = aparelhos.filter(a => a.ios);
    conferir('getIosDevices acha um iPhone por USB', !!aparelho.id, `${aparelhos.filter(a => a.ios).length} iPhone(s)`);
    const partida = await servico.camLive.start({ target: 'iphone', sampleRate: 48000, fps: 15, deviceId: aparelho.id });
    conferir('camlive start pelo USB a 48 kHz', partida.ok === true, partida.error || `${partida.sampleRate} Hz`);
    const pararAFonte = alimentarAFonte(servico.camLive, tom);
    try {
      await esperar(2000);
      await servico.tocar(['abrir', 'com.apple.springboard']);
      await esperar(1000);
      for (const rodada of rodadas) {
        await servico.camera.setCameraInjection(rodada.injecao);
        await esperar(1500);
        const { antes, depois, medida } = await medirARodada(servico, paginas.resultado, rodada.indice);
        const trocados = diferenca(antes, depois, 'unidadeReplaced');
        const falhas = diferenca(antes, depois, 'audioPcmFetchFailures');
        informar(rodada.injecao ? 'Safari com a injeção' : 'Safari sem a injeção', notaDaMedida(medida));
        julgarARodada(rodada, medida, trocados, falhas);
      }
    } finally {
      pararAFonte();
      await servico.camera.setCameraInjection(false);
    }
  } finally {
    await servico.camLive.stop();
    await servico.camera.stop();
    tunel.kill();
    paginas.servidor.kill();
    fs.rmSync(pasta, { recursive: true, force: true });
    fs.rmSync(path.dirname(paginas.resultado), { recursive: true, force: true });
  }
}

async function principal() {
  if (process.platform !== 'darwin') {
    console.log('não se aplica: o iPhone desta prova é o 8 Plus do Mac, na porta 2222 que o app usa');
    return 0;
  }
  await provarNoMac();
  return conferencias.length > 0 && conferencias.every(Boolean) ? 0 : 1;
}

principal().then(codigo => process.exit(codigo), erro => {
  console.error(`FALHOU | a prova parou | ${erro.message}`);
  process.exit(1);
});
