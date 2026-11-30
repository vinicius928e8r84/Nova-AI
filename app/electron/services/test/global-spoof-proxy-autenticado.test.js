'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const Module = require('module');

const processosReais = require('child_process');
const carregarOriginal = Module._load;

Module._load = function (pedido, ...resto) {
  if (pedido !== 'child_process') return carregarOriginal.call(this, pedido, ...resto);
  const semLimpezaDeOrfaos = { execSync: () => '', spawnSync: () => ({ status: 0 }) };
  const eOChrome = (args) => args.some((argumento) => argumento.startsWith('--remote-debugging-port='));
  const semJanela = (comando, args, opcoes) => processosReais.spawn(comando, eOChrome(args) ? [...args, '--headless=new'] : args, opcoes);
  return { ...processosReais, ...semLimpezaDeOrfaos, spawn: semJanela };
};
const GlobalSpoofService = require('../global-spoof-service');
const CDP = require('chrome-remote-interface');

const USUARIO_DE_TESTE = 'usuario-de-teste';
const SENHA_DE_TESTE = 'senha-de-teste';
const CABECALHO_ESPERADO = 'Basic dXN1YXJpby1kZS10ZXN0ZTpzZW5oYS1kZS10ZXN0ZQ==';
const PAGINA_DO_SITE = 'http://pagina-de-teste.test/';
const PAGINA_QUE_PEDE_SENHA = 'http://pagina-de-teste.test/restrita';
const ESPERA_DEPOIS_DO_401 = 3000;
const TITULO_DA_PAGINA = 'carregou-pelo-proxy';
const PRIMEIRA_PORTA_DESTE_TESTE = 9722;

const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-proxy-autenticado-'));
const ambienteOriginal = { APPDATA: process.env.APPDATA, LOCALAPPDATA: process.env.LOCALAPPDATA };
const pedidosAoProxy = [];
let servico;
let proxy;

function isolarOAmbiente() {
  process.env.APPDATA = path.join(raiz, 'appdata');
  process.env.LOCALAPPDATA = path.join(raiz, 'localappdata');
}

function restaurarOAmbiente() {
  for (const [nome, valor] of Object.entries(ambienteOriginal)) {
    if (valor === undefined) delete process.env[nome];
    else process.env[nome] = valor;
  }
}

function criarServico(portaDoProxy) {
  const userData = path.join(raiz, 'userData');
  fs.mkdirSync(userData);
  const perfil = { id: 'profile_01', name: 'Proxy de teste', proxy: `${USUARIO_DE_TESTE}:${SENHA_DE_TESTE}@127.0.0.1:${portaDoProxy}` };
  fs.writeFileSync(path.join(userData, 'farm_profiles.json'), JSON.stringify([perfil]));
  const tmpdirOriginal = os.tmpdir;
  os.tmpdir = () => raiz;
  try {
    servico = new GlobalSpoofService(null, { getPath: () => userData }, null);
  } finally {
    os.tmpdir = tmpdirOriginal;
  }
  servico._generateY4M = async () => {};
}

function responderComoProxy(requisicao, resposta) {
  const cabecalho = requisicao.headers['proxy-authorization'];
  pedidosAoProxy.push({ url: requisicao.url, cabecalho, cabecalhoAoSite: requisicao.headers.authorization });
  if (cabecalho !== CABECALHO_ESPERADO) {
    resposta.writeHead(407, { 'Proxy-Authenticate': 'Basic realm="teste"', 'Content-Length': 0 });
    return resposta.end();
  }
  if (requisicao.url === PAGINA_QUE_PEDE_SENHA) {
    resposta.writeHead(401, { 'WWW-Authenticate': 'Basic realm="site"', 'Content-Length': 0 });
    return resposta.end();
  }
  resposta.setHeader('content-type', 'text/html');
  resposta.end(`<!doctype html><title>${TITULO_DA_PAGINA}</title><body>ok</body>`);
}

function abrirProxyQueExigeSenha() {
  proxy = http.createServer(responderComoProxy);
  proxy.on('connect', (requisicao, soquete) => soquete.destroy());
  return new Promise((resolve) => proxy.listen(0, '127.0.0.1', () => resolve(proxy.address().port)));
}

const portaEstaLivre = (porta) => new Promise((resolve) => {
  const tentativa = net.createServer().once('error', () => resolve(false));
  tentativa.listen(porta, '127.0.0.1', () => tentativa.close(() => resolve(true)));
});

async function acharPortaDeDepuracaoLivre() {
  for (let porta = PRIMEIRA_PORTA_DESTE_TESTE; porta < 10222; porta++) {
    if (await portaEstaLivre(porta)) return porta;
  }
  throw new Error('nenhuma porta de depuração livre');
}

async function esperarAte(condicao, tentativas, motivo) {
  for (let tentativa = 0; tentativa < tentativas; tentativa++) {
    const resultado = await condicao();
    if (resultado) return resultado;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.fail(await motivo());
}

async function abrirNaAba(porta, aba, url) {
  const cliente = await CDP({ port: porta, target: aba.id });
  try {
    await cliente.Page.navigate({ url });
  } finally {
    await cliente.close();
  }
}

const abasAbertas = async (porta) => (await CDP.List({ port: porta })).filter((alvo) => alvo.type === 'page');

async function abrirServicoNaPorta(porta, ajustes) {
  const sorteioOriginal = Math.random;
  Math.random = () => (porta - 9222) / 1000;
  try {
    return await servico.startHijack(Buffer.alloc(0), ajustes);
  } finally {
    Math.random = sorteioOriginal;
  }
}

function apagar(pasta) {
  try {
    fs.rmSync(pasta, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

const estaVivo = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

after(async () => {
  Module._load = carregarOriginal;
  const pidDoChrome = servico && servico.chromePid;
  if (servico) await servico.stopHijack();
  if (pidDoChrome) await esperarAte(() => !estaVivo(pidDoChrome), 50, () => `o Chrome de teste (PID ${pidDoChrome}) continuou vivo`);
  if (proxy) proxy.close();
  restaurarOAmbiente();
  await esperarAte(() => apagar(raiz), 100, () => `não deu para apagar ${raiz}`);
});

test('no Windows, com o Chrome instalado: o CAM spoof com proxy que exige usuário e senha carrega a página, o proxy recebe o cabeçalho Basic do perfil e o site que pede senha não o recebe', async (t) => {
  if (process.platform !== 'win32') return t.skip('só roda no Windows: nos outros sistemas o Chrome do spoof é achado e encerrado de outro jeito');
  isolarOAmbiente();
  const portaDoProxy = await abrirProxyQueExigeSenha();
  criarServico(portaDoProxy);
  const caminhoDoChrome = servico._findChrome();
  if (!caminhoDoChrome || !fs.existsSync(caminhoDoChrome)) return t.skip('sem Chrome instalado nesta máquina');
  const porta = await acharPortaDeDepuracaoLivre();

  const aberto = await abrirServicoNaPorta(porta, { device: { id: 'desktop' }, url: PAGINA_DO_SITE, profile: 'profile_01', audioPath: path.join(raiz, 'sem-audio.wav') });

  assert.strictEqual(aberto.success, true);
  const aba = await esperarAte(async () => (await abasAbertas(porta).catch(() => [])).find((candidata) => candidata.title === TITULO_DA_PAGINA), 100, async () => `a página não carregou pelo proxy: abas ${JSON.stringify((await abasAbertas(porta)).map((candidata) => [candidata.url, candidata.title]))}, pedidos ao proxy ${JSON.stringify(pedidosAoProxy)}`);
  assert.strictEqual(aba.url, PAGINA_DO_SITE);
  assert.ok(pedidosAoProxy.some((pedido) => pedido.url === PAGINA_DO_SITE && pedido.cabecalho === CABECALHO_ESPERADO), `o proxy não viu o cabeçalho: ${JSON.stringify(pedidosAoProxy)}`);

  await abrirNaAba(porta, aba, PAGINA_QUE_PEDE_SENHA);
  await esperarAte(() => pedidosAoProxy.some((pedido) => pedido.url === PAGINA_QUE_PEDE_SENHA && pedido.cabecalho === CABECALHO_ESPERADO), 50, () => `o pedido ao site que pede senha não passou pelo proxy: ${JSON.stringify(pedidosAoProxy)}`);
  await new Promise((resolve) => setTimeout(resolve, ESPERA_DEPOIS_DO_401));
  const aoSite = pedidosAoProxy.filter((pedido) => pedido.url === PAGINA_QUE_PEDE_SENHA).map((pedido) => pedido.cabecalhoAoSite);
  assert.deepStrictEqual(aoSite.filter(Boolean), [], `o site que pede senha recebeu credencial: ${JSON.stringify(pedidosAoProxy)}`);
});
