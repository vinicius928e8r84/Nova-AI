'use strict';

const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const CASA = os.homedir();
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const ESTADOS = { passou: 'PASSOU', falhou: 'FALHOU', naoDeu: 'NÃO DEU', achado: 'ACHADO' };
const PRAZO_DO_ELETRON_EM_MS = 240000;
const TENTATIVAS_DO_ANDROID = 20;
const PRAZO_DA_INSTALACAO_EM_MS = 240000;
const VARIAVEIS_DO_IPHONE = ['NOVA_PROVA_CHAVE_IPHONE', 'NOVA_PROVA_FERRAMENTAS_USB'];
const resultados = [];

const doApp = nome => require(path.join(SERVICOS, nome));
const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));

const MASCARAS = [[/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '<ip>'], [/([A-Za-z]:\\Users\\)[^\\\s]+/g, '$1usuario'], [/\b[0-9a-f]{40}\b/gi, '<udid>']];

const mascarar = texto => MASCARAS.reduce((atual, [padrao, troca]) => atual.replace(padrao, troca), String(texto));

function registrar(estado, nome, detalhe) {
  resultados.push(estado);
  console.log(`${ESTADOS[estado]} | ${mascarar(nome)} | ${mascarar(detalhe)}`);
}

const conferir = (nome, passou, detalhe) => registrar(passou ? 'passou' : 'falhou', nome, detalhe);
const naoDeu = (nome, motivo) => registrar('naoDeu', nome, motivo);
const achado = (nome, detalhe) => registrar('achado', nome, detalhe);

function criarPasta(...partes) {
  const pasta = path.join(...partes);
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function pastaDaEvidencia() {
  return criarPasta(process.env.NOVA_LOTE2_EVIDENCIA || path.join(os.tmpdir(), 'nova-lote2-evidencia'));
}

const variaveisQueFaltam = (nomes, env = process.env) => nomes.filter(nome => !env[nome] || !fs.existsSync(env[nome]));

function faltouVariavel(parte, nomes) {
  const faltam = variaveisQueFaltam(nomes);
  if (faltam.length) naoDeu(parte, `falta ${faltam.join(' e ')} (não definida ou o caminho não existe)`);
  return faltam.length > 0;
}

function copiarFerramentasUsb(destino) {
  const origem = process.env.NOVA_PROVA_FERRAMENTAS_USB;
  const arquivos = fs.readdirSync(origem).filter(nome => nome.endsWith('.dll') || FERRAMENTAS_USB.includes(nome.replace(/\.exe$/, '')));
  for (const nome of arquivos) fs.copyFileSync(path.join(origem, nome), path.join(destino, nome));
}

function copiarChaveDoIphone(dados) {
  const chaves = criarPasta(dados, 'iphone-ssh');
  const destino = path.join(chaves, 'id_iphone');
  fs.copyFileSync(process.env.NOVA_PROVA_CHAVE_IPHONE, destino);
  executar('icacls', [destino, '/inheritance:r', '/grant:r', `${os.userInfo().username}:F`]);
}

function garantirOsModulosDoIphone() {
  const pasta = path.join(SERVICOS, 'iphone-setup');
  if (fs.existsSync(path.join(pasta, 'node_modules', 'ssh2'))) return;
  const npm = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  executar(process.execPath, [npm, 'ci', '--omit=dev', '--ignore-scripts', '--prefix', pasta], PRAZO_DA_INSTALACAO_EM_MS);
}

function prepararOAmbiente(prefixo, { iphone = false } = {}) {
  if (iphone && faltouVariavel(`ambiente do iPhone (${prefixo})`, VARIAVEIS_DO_IPHONE)) return null;
  garantirOsModulosDoIphone();
  const pasta = fs.mkdtempSync(path.join(criarPasta(os.tmpdir(), 'nova-lote2'), `${prefixo}-`));
  const dados = criarPasta(pasta, 'dados');
  process.env.NOVA_USER_DATA = dados;
  process.env.NOVA_SMOKE_TEST = '1';
  process.resourcesPath = criarPasta(pasta, 'recursos');
  if (iphone) {
    copiarFerramentasUsb(criarPasta(process.resourcesPath, 'ios-tools', 'bin'));
    copiarChaveDoIphone(dados);
  }
  return pasta;
}

function montarOServico() {
  const PhysicalMobileService = doApp('physicalMobileService');
  return new PhysicalMobileService(null, { getPath: () => process.env.NOVA_USER_DATA });
}

function executar(programa, argumentos, tempo = 30000) {
  try {
    const saida = execFileSync(programa, argumentos, { encoding: 'utf8', timeout: tempo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    return { codigo: 0, saida };
  } catch (erro) {
    return { codigo: erro.status ?? 1, saida: `${erro.stdout || ''}${erro.stderr || ''}` };
  }
}

function gerarVideo(pasta) {
  const arquivo = path.join(pasta, 'cena.mkv');
  const argumentos = ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '4', '-c:v', 'libx264', '-c:a', 'aac', '-f', 'matroska', arquivo];
  const feito = executar(doApp('tool-paths').ffmpeg(), argumentos, 60000);
  return feito.codigo === 0 ? arquivo : null;
}

function abrirOEletron(condutor, pasta, extras) {
  garantirOsModulosDoIphone();
  const eletron = require(path.join(RAIZ, 'app', 'node_modules', 'electron'));
  const env = { ...process.env, NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: path.join(pasta, 'dados'), NOVA_LOTE_RAIZ: RAIZ, ...extras };
  delete env.ELECTRON_RUN_AS_NODE;
  const registro = fs.openSync(path.join(pasta, 'app.log'), 'w');
  const argumentos = ['--require', path.join(__dirname, condutor), '.', '--use-mock-keychain'];
  const processo = spawn(eletron, argumentos, { cwd: path.join(RAIZ, 'app'), env, stdio: ['ignore', registro, registro] });
  return new Promise(resolver => {
    const prazo = setTimeout(() => processo.kill(), PRAZO_DO_ELETRON_EM_MS);
    processo.on('close', codigo => {
      clearTimeout(prazo);
      resolver(codigo);
    });
  });
}

function filhosDoProcesso(pai, nome) {
  const filtro = `ParentProcessId=${pai} and Name='${nome}'`;
  const comando = `Get-CimInstance Win32_Process -Filter "${filtro}" | ForEach-Object { $_.ProcessId }`;
  const saida = executar('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', comando]).saida;
  return saida.split(/\r?\n/).map(linha => linha.trim()).filter(Boolean).map(Number);
}

function processosPorNome(nome) {
  const saida = executar('tasklist', ['/fo', 'csv', '/nh', '/fi', `imagename eq ${nome}`]).saida;
  return saida.split(/\r?\n/).filter(linha => linha.startsWith('"')).map(linha => Number(linha.split('","')[1]));
}

async function androidsProntos(celular) {
  for (let tentativa = 0; tentativa < TENTATIVAS_DO_ANDROID; tentativa++) {
    const estado = await celular.getStatus();
    const prontos = estado.devices.filter(aparelho => !aparelho.ios && aparelho.status === 'device');
    if (prontos.length === 1) return prontos;
    await esperar(1000);
  }
  return [];
}

async function acharOAndroid(celular) {
  const aparelhos = await androidsProntos(celular);
  conferir('o Android aparece na lista do app', aparelhos.length === 1, `${aparelhos.length} Android(s): ${aparelhos.map(a => a.name).join(', ')}`);
  return aparelhos[0] || null;
}

async function acharOIphone(celular) {
  const aparelhos = (await celular.getIosDevices()).filter(aparelho => aparelho.ios);
  conferir('o iPhone aparece na lista do app', aparelhos.length === 1, aparelhos.map(a => a.name).join(', ') || 'nenhum');
  return aparelhos[0] || null;
}

function portaEmUso(porta) {
  return new Promise(resolver => {
    const conexao = net.connect({ host: '127.0.0.1', port: porta });
    conexao.once('connect', () => {
      conexao.destroy();
      resolver(true);
    });
    conexao.once('error', () => resolver(false));
  });
}

function terminar(corpo) {
  corpo().then(() => process.exit(resultados.includes('falhou') ? 1 : 0), erro => {
    console.error(`FALHOU | a prova parou | ${erro.stack || erro.message}`);
    process.exit(1);
  });
}

module.exports = {
  CASA, RAIZ, acharOAndroid, acharOIphone, achado, conferir, criarPasta, doApp, esperar, executar, filhosDoProcesso,
  abrirOEletron, faltouVariavel, gerarVideo, montarOServico, naoDeu, variaveisQueFaltam, pastaDaEvidencia, portaEmUso, prepararOAmbiente, processosPorNome, terminar,
};
