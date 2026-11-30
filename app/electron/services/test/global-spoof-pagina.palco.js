'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { EventEmitter } = require('events');
const { marcarCaminhos } = require('./caminhos-do-palco');
const cdpDoPalco = require('./global-spoof-cdp.palco');

const MODULO = path.join(__dirname, '..', 'global-spoof-service.js');
const AGORA = Date.UTC(2026, 10, 27, 12, 0, 0);
const DataReal = Date;

class DataFixa extends DataReal {
  constructor(...argumentos) {
    if (argumentos.length === 0) super(AGORA);
    else super(...argumentos);
  }

  static now() {
    return AGORA;
  }
}

const palco = { textoDoScript: null, spawns: [], cliente: null, clipes: [], sincronas: [], buscas: [], sinais: [], mensagens: [], intervalos: [], janela: [], conexaoFalha: false, ffmpeg: {}, falhas: {}, pkill: { status: 0 } };

function processoFalso() {
  const processo = new EventEmitter();
  const chamadas = [];
  Object.assign(processo, { pid: 4242, stderr: new EventEmitter(), chamadas, unref() { chamadas.push('unref'); }, kill() { chamadas.push('kill'); } });
  return processo;
}

function aoAbrirFfmpeg(processo, args) {
  const { codigo = 0, stderr = '', erro } = palco.ffmpeg;
  setImmediate(() => {
    if (erro) {
      processo.emit('error', new Error(erro));
      return;
    }
    if (stderr) processo.stderr.emit('data', Buffer.from(stderr));
    try { fs.writeFileSync(args[args.length - 1], 'RIFF'); } catch {}
    processo.emit('close', codigo);
  });
}

function aoAbrirPlayer(processo) {
  if (palco.falhas.erroDoPlayer) setImmediate(() => processo.emit('error', new Error('player falhou')));
}

function clienteCdpFalso() {
  const cliente = { enviados: [], ouvintes: {}, ligado: false };
  cliente.on = (evento, ouvinte) => { cliente.ouvintes[evento] = ouvinte; };
  cliente.send = async (metodo, params, sessao) => { cliente.enviados.push({ metodo, params, sessao }); return {}; };
  cliente.close = () => {};
  cliente.Browser = { grantPermissions: async () => {} };
  cliente.Fetch = { authRequired(tratador) { cliente.autenticar = tratador; }, requestPaused() {} };
  cliente.Target = { setAutoAttach: async () => { cliente.ligado = true; } };
  return cliente;
}

const falharSeNaoHaChrome = () => { if (palco.conexaoFalha) throw new Error('sem Chrome'); };
const cdpFalso = async () => { falharSeNaoHaChrome(); return palco.cliente; };
cdpFalso.Version = async () => { falharSeNaoHaChrome(); return { webSocketDebuggerUrl: 'ws://falso' }; };

const childProcessFalso = {
  spawn: (comando, args, opcoes) => {
    const processo = processoFalso();
    palco.spawns.push({ comando, args, opcoes, processo });
    if (palco.falhas.spawn === comando) throw new Error('spawn falhou');
    if (comando === 'ffmpeg-falso') aoAbrirFfmpeg(processo, args);
    if (comando === 'powershell' || comando === '/usr/bin/afplay') aoAbrirPlayer(processo);
    return processo;
  },
  execSync: (comando, opcoes) => {
    palco.sincronas.push({ via: 'execSync', comando, opcoes });
    if (palco.falhas.execSync) throw new Error('execSync falhou');
    return '';
  },
  spawnSync: (comando, args, opcoes) => {
    palco.sincronas.push({ via: 'spawnSync', comando, args, opcoes });
    if (palco.falhas.spawnSync) throw new Error('spawnSync falhou');
    return palco.pkill;
  },
};

const carregarOriginal = Module._load;
Module._load = function (pedido, ...resto) {
  if (pedido === 'child_process') return childProcessFalso;
  if (pedido === 'chrome-remote-interface') return cdpFalso;
  return carregarOriginal.call(this, pedido, ...resto);
};
const GlobalSpoofService = require(MODULO);

function sorteioFixo() {
  let estado = 12345;
  return () => {
    estado = (estado * 1103515245 + 12345) % 2147483648;
    return estado / 2147483648;
  };
}

const impressao = (texto) => ({
  bytes: Buffer.byteLength(texto),
  sha256: crypto.createHash('sha256').update(texto).digest('hex'),
});

async function esperarAte(condicao) {
  for (let tentativa = 0; tentativa < 200 && !condicao(); tentativa++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  if (!condicao()) throw new Error('o CDP falso não foi ligado a tempo');
}

function farmFalso(userData, { perfis, grava, geo, falhaAoGravar }) {
  const arquivo = path.join(userData, 'farm_profiles.json');
  const farm = {
    profiles: perfis,
    gravacoes: 0,
    consultasDoGeo: [],
    _saveProfiles() {
      farm.gravacoes++;
      if (falhaAoGravar) throw new Error('sem disco');
      if (grava) fs.writeFileSync(arquivo, JSON.stringify(farm.profiles, null, 2));
    },
  };
  if (geo !== undefined) {
    farm.getOptimalGeoDetails = async (perfil) => {
      farm.consultasDoGeo.push(perfil.id);
      return geo;
    };
  }
  return farm;
}

function criarServico(raiz, cena) {
  const userData = path.join(raiz, 'userData');
  fs.mkdirSync(userData);
  const farm = cena.farm ? farmFalso(userData, cena.farm) : null;
  const tmpdirOriginal = os.tmpdir;
  os.tmpdir = () => raiz;
  let servico;
  try {
    servico = new GlobalSpoofService(cena.cdp ? cdpDoPalco.janelaFalsa(palco, cena.cdp) : null, { getPath: () => userData }, farm);
  } finally {
    os.tmpdir = tmpdirOriginal;
  }
  servico.ffmpegPath = 'ffmpeg-falso';
  servico._findChrome = (escolha) => {
    palco.buscas.push(escolha);
    return 'navegador' in cena ? cena.navegador : 'chrome-falso';
  };
  if (!cena.y4mReal) servico._generateY4M = async (...argumentos) => { palco.clipes.push(argumentos.slice(1)); };
  if (cena.tempDirInexistente) servico.tempDir = path.join(raiz, 'inexistente');
  return { servico, userData, farm };
}

async function scriptEnviadoAoCdp() {
  await esperarAte(() => palco.cliente.ligado);
  await palco.cliente.ouvintes['Target.attachedToTarget']({ sessionId: 'aba-1', targetInfo: { type: 'page', url: 'about:blank' }, waitingForDebugger: false });
  const envio = palco.cliente.enviados.find((e) => e.metodo === 'Page.addScriptToEvaluateOnNewDocument');
  palco.textoDoScript = envio ? envio.params.source : null;
  return envio ? impressao(envio.params.source) : null;
}

const METODOS_DA_IDENTIDADE = ['Fetch.enable', 'Network.setUserAgentOverride', 'Emulation.setTimezoneOverride', 'Emulation.setGeolocationOverride', 'Emulation.setDeviceMetricsOverride', 'Fetch.continueWithAuth'];
const CHAMADA_DO_SCRIPT = /^iniciarNaPagina\((.*)\);$/m;
const CAMPOS_DA_IDENTIDADE = ['fuso', 'deslocamento', 'latitude', 'longitude', 'rotuloGmt', 'idioma', 'idiomas', 'celular'];

function identidadeDoScript(fonte) {
  const valores = JSON.parse(CHAMADA_DO_SCRIPT.exec(fonte)[1]);
  const { largura, altura } = valores.trilha;
  return { ...Object.fromEntries(CAMPOS_DA_IDENTIDADE.map((campo) => [campo, valores[campo] === undefined ? 'undefined' : valores[campo]])), larguraDaCamera: largura, alturaDaCamera: altura };
}

async function anotarDaIdentidade(diario, farm) {
  const fonte = palco.cliente.enviados.find((e) => e.metodo === 'Page.addScriptToEvaluateOnNewDocument').params.source;
  if (palco.cliente.autenticar) await palco.cliente.autenticar({ requestId: 'pedido-1', authChallenge: { source: 'Proxy' } }, 'aba-1');
  diario.identidadeNoScript = identidadeDoScript(fonte);
  diario.clipe = palco.clipes;
  diario.envioDoCdp = JSON.parse(JSON.stringify(palco.cliente.enviados.filter((e) => METODOS_DA_IDENTIDADE.includes(e.metodo))));
  if (farm && farm.getOptimalGeoDetails) diario.consultasDoGeo = farm.consultasDoGeo;
}

function lerExtensao(tempDir) {
  const pasta = path.join(tempDir, 'anti_detect_ext');
  return {
    manifest: JSON.parse(fs.readFileSync(path.join(pasta, 'manifest.json'), 'utf8')),
    inject: impressao(fs.readFileSync(path.join(pasta, 'inject.js'), 'utf8')),
  };
}

function gravarPerfisDaCena(userData, cena) {
  const arquivo = path.join(userData, 'farm_profiles.json');
  if (cena.perfil) fs.writeFileSync(arquivo, JSON.stringify([{ id: 'profile_01', name: 'Fixo', ...cena.perfil }]));
  if (cena.perfis) fs.writeFileSync(arquivo, JSON.stringify(cena.perfis));
  if (cena.arquivoBruto !== undefined) fs.writeFileSync(arquivo, cena.arquivoBruto);
}

async function abrirDaCena(servico, ajustes, diario, cena) {
  try {
    return await servico.startHijack(cena.semBuffer ? null : Buffer.alloc(0), ajustes);
  } catch (erro) {
    diario.erro = erro.name;
    return { success: false };
  }
}

function anotarDoPerfil(diario, cena, { farm, ajustes, servico }) {
  if (cena.farm) diario.farm = { perfis: farm.profiles, gravacoes: farm.gravacoes };
  if (cena.registrarDispositivo) diario.dispositivo = ajustes.device;
  if (cena.listar) diario.lista = servico.listProfiles();
}

const MENSAGENS_DO_CHROME = /^\[GlobalSpoof\] (Checking for orphaned|Cleaned up|Failed to run Chrome cleanup|Saving canvas|Converting clip|FFmpeg Y4M args|Y4M generated|Ambient audio|Chrome launched)/;

function gravarMensagens() {
  const originais = { log: console.log, info: console.info, error: console.error };
  const gravar = (nivel) => (...partes) => palco.mensagens.push([nivel, partes.join(' ')]);
  Object.assign(console, { log: gravar('info'), info: gravar('info'), error: gravar('error') });
  return () => Object.assign(console, originais);
}

function resumoDoProcesso({ comando, args, opcoes, processo }) {
  const env = opcoes && opcoes.env;
  const resumo = { comando, args, opcoes: opcoes && { ...opcoes, env: undefined }, chamadas: processo.chamadas };
  if (env) resumo.ambiente = { ATTACH_DEBUGGER: env.ATTACH_DEBUGGER, herdaOAmbiente: Object.entries(process.env).every(([chave, valor]) => env[chave] === valor) };
  return resumo;
}

function pastasDoPerfil(userData) {
  const raizDasPastas = path.join(userData, 'farm_profiles');
  return fs.existsSync(raizDasPastas) ? fs.readdirSync(raizDasPastas, { recursive: true }).map((pasta) => pasta.split(path.sep).join('/')).sort() : null;
}

function anotarDoChrome(diario, { raiz, userData }) {
  const marcar = (valor) => JSON.parse(marcarCaminhos(JSON.stringify(valor), [[raiz, '<raiz>']]));
  diario.retorno = marcar(diario.retorno);
  diario.chrome = marcar({
    buscasDoNavegador: palco.buscas,
    chamadasSincronas: palco.sincronas,
    processos: palco.spawns.map(resumoDoProcesso),
    sinais: palco.sinais,
    mensagens: palco.mensagens.filter(([, texto]) => MENSAGENS_DO_CHROME.test(texto)),
    pastasDoPerfil: pastasDoPerfil(userData),
  });
}

function prepararArquivosDaCena(raiz, { servico, userData, ajustes }, cena) {
  if (cena.wavExistente) fs.writeFileSync(path.join(servico.tempDir, 'room_ambience.wav'), 'RIFF');
  if (cena.pastaExistente) fs.mkdirSync(path.join(userData, 'farm_profiles', cena.pastaExistente), { recursive: true });
  if (cena.raizDasPastasExistente) fs.mkdirSync(path.join(userData, 'farm_profiles'), { recursive: true });
  if (!cena.audio) return;
  ajustes.audioPath = path.join(raiz, cena.audio.nome);
  if (cena.audio.existe) fs.writeFileSync(ajustes.audioPath, 'RIFF');
}

function trocarGlobais(cena) {
  const original = {
    plataforma: Object.getOwnPropertyDescriptor(process, 'platform'),
    random: Math.random,
    bytes: crypto.randomBytes,
    uuid: crypto.randomUUID,
    kill: process.kill,
  };
  Object.defineProperty(process, 'platform', { value: cena.plataforma, configurable: true });
  Math.random = sorteioFixo();
  crypto.randomBytes = (tamanho) => Buffer.alloc(tamanho, 7);
  crypto.randomUUID = () => '11111111-2222-4333-8444-555555555555';
  process.kill = (pid, sinal) => { palco.sinais.push([pid, sinal]); return true; };
  global.Date = DataFixa;
  const restaurarConsole = cena.registrarChrome || cena.cdp ? gravarMensagens() : () => {};
  const restaurarRelogio = cena.cdp ? cdpDoPalco.trocarRelogio(palco, cena.cdp) : () => {};
  return function restaurar() {
    restaurarRelogio();
    restaurarConsole();
    global.Date = DataReal;
    Object.defineProperty(process, 'platform', original.plataforma);
    Math.random = original.random;
    crypto.randomBytes = original.bytes;
    crypto.randomUUID = original.uuid;
    process.kill = original.kill;
  };
}

function zerarPalco(cena) {
  Object.assign(palco, {
    spawns: [], clipes: [], sincronas: [], buscas: [], sinais: [], mensagens: [], intervalos: [], janela: [], conexaoFalha: Boolean(cena.cdp && cena.cdp.conexaoFalha),
    cliente: cena.cdp ? cdpDoPalco.clienteDoCdp(cena.cdp) : clienteCdpFalso(), ffmpeg: cena.ffmpeg || {}, falhas: cena.falhas || {}, pkill: cena.pkill || { status: 0 },
  });
}

async function anotarDaAbertura(diario, cena, { raiz, servico, userData, farm }) {
  const cdp = await scriptEnviadoAoCdp();
  const chrome = palco.spawns.find((s) => s.comando === 'chrome-falso');
  diario.argumentosDoChrome = chrome.args.map((argumento) => marcarCaminhos(argumento, [[raiz, '<raiz>']]));
  diario.extensao = lerExtensao(servico.tempDir);
  diario.scriptDoCdp = cdp;
  if (cena.registrarIdentidade) await anotarDaIdentidade(diario, farm);
  diario.perfisGravados = fs.existsSync(path.join(userData, 'farm_profiles.json'))
    ? marcarCaminhos(fs.readFileSync(path.join(userData, 'farm_profiles.json'), 'utf8'), [[raiz, '<raiz>']])
    : null;
}

async function rodarCena(cena) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-spoof-pagina-'));
  const restaurar = trocarGlobais(cena);
  zerarPalco(cena);
  try {
    const { servico, userData, farm } = criarServico(raiz, cena);
    gravarPerfisDaCena(userData, cena);
    const ajustes = structuredClone({ url: 'about:blank', ...cena.ajustes });
    prepararArquivosDaCena(raiz, { servico, userData, ajustes }, cena);
    const diario = {};
    if (cena.semAbrir) {
      anotarDoPerfil(diario, cena, { farm, ajustes, servico });
      return diario;
    }
    const retorno = await abrirDaCena(servico, ajustes, diario, cena);
    diario.retorno = retorno;
    if (retorno.success) await (cena.cdp ? cdpDoPalco.anotarDoCdp : anotarDaAbertura)(diario, cena, { palco, raiz, servico, userData, farm });
    await servico.stopHijack();
    diario.estadoFinal = { isHijacking: servico.isHijacking, status: servico.getStatus() };
    anotarDoPerfil(diario, cena, { farm, ajustes, servico });
    if (cena.registrarChrome) anotarDoChrome(diario, { raiz, userData });
    if (cena.cdp) cdpDoPalco.anotarFinalDoCdp(diario, { palco });
    return diario;
  } finally {
    restaurar();
    fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
}

async function textoDoScript(cena) {
  await rodarCena(cena);
  return palco.textoDoScript;
}

module.exports = { rodarCena, textoDoScript };
