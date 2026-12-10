'use strict';

const fs = require('fs');
const http = require('http');
const Module = require('module');
const net = require('net');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');

const RAIZ = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const CASA = os.userInfo().homedir;
const HOMEBREW = process.env.NOVA_PROVA_HOMEBREW || '/opt/homebrew/bin';
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const CHAVE = path.join(CASA, '.ssh', 'id_ed25519');
const CONHECIDOS = path.join(CASA, '.ssh', 'known_hosts_iphone');
const PASTA_DA_AUTOMACAO = process.env.IPHONE_AUTO_DIR || path.join(CASA, '.local', 'share', 'iphone-auto');
const AUTOMACAO = path.join(PASTA_DA_AUTOMACAO, 'iphone.sh');
const CANARIO = '/var/tmp/nova-542-canario';
const CONSULTA = '?a=$1&b=$(touch${IFS}' + CANARIO + ')&c=`id`&h=$HOME&d=d\'agua';
const ESPERA_DO_SAFARI_MS = Number(process.env.NOVA_PROVA_ESPERA_DO_SAFARI_MS || 25000);
const ESPERA_DO_TUNEL_MS = 3000;
const OPCOES_DO_SSH = ['-p', '2222', '-i', CHAVE, '-o', 'IdentitiesOnly=yes', '-o', `UserKnownHostsFile=${CONHECIDOS}`, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5'];
const DESTINO = 'mobile@127.0.0.1';

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));
const falhas = [];

function conferir(nome, passou, detalhe) {
  if (!passou) falhas.push(nome);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

const naoDeu = (oQue, motivo) => console.log(`NÃO DEU | ${oQue} | ${motivo}`);

const noAparelho = (comando) => execFileSync('ssh', [...OPCOES_DO_SSH, DESTINO, `PATH=/var/jb/usr/bin:/var/jb/bin:/usr/bin:/bin:/usr/sbin:/sbin; ${comando}`]).toString().trim();

function prepararOAmbiente() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aparelho-542-'));
  const chaves = path.join(pasta, 'dados', 'iphone-ssh');
  fs.mkdirSync(chaves, { recursive: true });
  fs.symlinkSync(CHAVE, path.join(chaves, 'id_iphone'));
  fs.copyFileSync(CONHECIDOS, path.join(chaves, 'known_hosts'));
  const ferramentas = path.join(pasta, 'recursos', 'ios-tools', 'bin');
  fs.mkdirSync(ferramentas, { recursive: true });
  for (const nome of FERRAMENTAS_USB) fs.symlinkSync(path.join(HOMEBREW, nome), path.join(ferramentas, nome));
  process.env.NOVA_USER_DATA = path.join(pasta, 'dados');
  process.env.NOVA_SMOKE_TEST = '1';
  process.resourcesPath = path.join(pasta, 'recursos');
  return pasta;
}

function portaLivre() {
  return new Promise((resolver) => {
    const servidor = net.createServer();
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => resolver(port));
    });
  });
}

function servidorQueAnota() {
  const pedidos = [];
  const servidor = http.createServer((pedido, resposta) => {
    pedidos.push(pedido.url);
    resposta.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    resposta.end('<title>Nova 542</title><h1>Nova 542</h1>');
  });
  return new Promise((resolver) => servidor.listen(0, '127.0.0.1', () => resolver({ servidor, pedidos, porta: servidor.address().port })));
}

async function abrirOTunel(porta) {
  const encaminhar = `127.0.0.1:${porta}:127.0.0.1:${porta}`;
  const tunel = spawn('ssh', [...OPCOES_DO_SSH, '-o', 'ExitOnForwardFailure=yes', '-N', '-R', encaminhar, DESTINO], { stdio: 'ignore' });
  await esperar(ESPERA_DO_TUNEL_MS);
  return tunel.exitCode === null ? tunel : null;
}

function acordarOAparelho() {
  if (!fs.existsSync(AUTOMACAO)) return console.log(`aviso | a automação do iPhone não está em ${PASTA_DA_AUTOMACAO}; a tela tem de estar acesa e desbloqueada`);
  const env = { ...process.env, HOME: CASA, IPHONE_SSH_HOST: '127.0.0.1', IPHONE_SSH_IDENTITY: CHAVE, IPHONE_SSH_KNOWN_HOSTS: CONHECIDOS };
  for (let vez = 0; vez < 2; vez++) execFileSync('bash', [AUTOMACAO, 'abrir', 'com.apple.springboard'], { stdio: 'ignore', env, cwd: PASTA_DA_AUTOMACAO });
}

function registrarOsCanaisDoApp(servico) {
  const canais = {};
  const eletron = { app: { physicalMobileService: servico, getPath: () => process.env.NOVA_USER_DATA }, ipcMain: { handle: (canal, funcao) => { canais[canal] = funcao; }, on: () => {} }, dialog: {}, shell: {}, systemPreferences: {} };
  const carregarOriginal = Module._load;
  Module._load = function (pedido, ...resto) { return pedido === 'electron' ? eletron : carregarOriginal.call(this, pedido, ...resto); };
  try {
    require(path.join(RAIZ, 'app', 'electron', 'main.celular')).registrarCelular({});
  } finally {
    Module._load = carregarOriginal;
  }
  return canais;
}

function pedirJson(endereco) {
  return new Promise((resolver, rejeitar) => {
    http.get(endereco, (resposta) => {
      const pedacos = [];
      resposta.on('data', (pedaco) => pedacos.push(pedaco));
      resposta.on('end', () => resolver(JSON.parse(Buffer.concat(pedacos).toString('utf8'))));
    }).on('error', rejeitar);
  });
}

async function pedidoQueChegou(pedidos, caminho) {
  const limite = Date.now() + ESPERA_DO_SAFARI_MS;
  for (;;) {
    const achado = pedidos.find((recebido) => recebido.startsWith(caminho + '?'));
    if (achado || Date.now() > limite) return achado || null;
    await esperar(250);
  }
}

async function conferirOQueOSafariPediu(nome, pedidos, caminho) {
  const recebido = await pedidoQueChegou(pedidos, caminho);
  if (!recebido) return naoDeu(nome, `o Safari não pediu ${caminho} em ${ESPERA_DO_SAFARI_MS / 1000} s (tela apagada, bloqueada ou o túnel caiu)`);
  const esperado = caminho + CONSULTA;
  conferir(nome, decodeURIComponent(recebido) === esperado, `esperado ${esperado}; o Safari pediu ${recebido}`);
}

async function abrirPeloPainel(canais, deviceId, endereco) {
  const resposta = await canais['physical-mobile:automate-browser'](null, { id: deviceId, url: endereco });
  conferir('o painel (physical-mobile:automate-browser) aceita a URL', resposta && resposta.success === true, JSON.stringify(resposta));
}

async function abrirPeloConsole(ponte, endereco) {
  const partida = ponte.start();
  if (!partida.ok) return conferir('o console do iPhone sobe', false, JSON.stringify(partida));
  await esperar(500);
  const resposta = await pedirJson(`http://127.0.0.1:${ponte.PORT}/api/open?url=${encodeURIComponent(endereco)}`);
  conferir('o console (/api/open) aceita a URL', resposta.ok === true, JSON.stringify(resposta));
}

const udidDoIphone = () => execFileSync(path.join(HOMEBREW, 'idevice_id'), ['-l'], { encoding: 'utf8' }).split(/\s+/).find(Boolean);

async function provar(porta, pedidos) {
  const PhysicalMobileService = require(path.join(SERVICOS, 'physicalMobileService'));
  const servico = new PhysicalMobileService(null, { getPath: () => process.env.NOVA_USER_DATA });
  const canais = registrarOsCanaisDoApp(servico);
  const ponte = require(path.join(SERVICOS, 'ios-bridge.js'));
  try {
    await abrirPeloPainel(canais, `ios-${udidDoIphone()}`, `http://127.0.0.1:${porta}/painel${CONSULTA}`);
    await conferirOQueOSafariPediu('o Safari abre pelo painel a URL intacta, com $1, $(...), crase, $HOME e apóstrofo', pedidos, '/painel');
    await abrirPeloConsole(ponte, `http://127.0.0.1:${porta}/console${CONSULTA}`);
    await conferirOQueOSafariPediu('o Safari abre pelo console a URL intacta, com $1, $(...), crase, $HOME e apóstrofo', pedidos, '/console');
  } finally {
    ponte.stop();
  }
  const canario = noAparelho(`test -e ${CANARIO} && echo existe || echo ausente`);
  conferir('nenhum comando da URL rodou no iPhone', canario === 'ausente', `${CANARIO}: ${canario}`);
}

async function principal() {
  const pasta = prepararOAmbiente();
  process.env.NOVA_IOS_PORT = String(await portaLivre());
  const { servidor, pedidos, porta } = await servidorQueAnota();
  noAparelho(`rm -f ${CANARIO}`);
  const tunel = await abrirOTunel(porta);
  try {
    if (!tunel) return naoDeu('o túnel reverso do SSH até o Mac', `o ssh -R 127.0.0.1:${porta} não ficou de pé`);
    acordarOAparelho();
    await provar(porta, pedidos);
    console.log(`pedidos que chegaram ao Mac: ${pedidos.join(' | ')}`);
  } finally {
    if (tunel) tunel.kill();
    servidor.close();
    try { noAparelho(`rm -f ${CANARIO}`); } catch {}
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

principal().then(() => {
  if (falhas.length) { console.error(`FALHOU: ${falhas.join('; ')}`); process.exit(1); }
  process.exit(0);
}, (erro) => { console.error(`FALHOU ${erro.stack}`); process.exit(1); });
