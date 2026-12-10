'use strict';

const childProcess = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const RAIZ = path.join(__dirname, '..', '..');
const HARNESS_USB = path.join(RAIZ, 'test', 'cam-live', 'harness-usb.js');
const ESPERA_MAXIMA_MS = 15000;
const ESPERA_DO_NAVEGADOR_MS = 60000;
const TAMANHO_DO_ERRO_DO_NAVEGADOR = 2000;
const ESPERA_PARA_ENCERRAR_MS = 5000;
const SEMENTE_DO_SORTEIO = 20261129;
const NICE_DA_PROVA_NO_LINUX = 10;
const ARGUMENTOS_DO_NAVEGADOR = [
  '--headless=new', '--no-first-run', '--no-default-browser-check', '--no-sandbox', '--disable-gpu',
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required',
  '--window-size=1400,900', '--disable-features=BackForwardCache',
];

const SORTEIO_FIXO = `(() => {
  let s = ${SEMENTE_DO_SORTEIO};
  Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
})();`;

const pausa = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

async function aguardar(condicao, motivo, esperaMs = ESPERA_MAXIMA_MS) {
  const limite = Date.now() + esperaMs;
  for (;;) {
    const valor = await condicao();
    if (valor) return valor;
    if (Date.now() > limite) throw new Error(`a espera acabou: ${motivo}`);
    await pausa(25);
  }
}

const NAVEGADORES_DO_PLAYWRIGHT = [
  { pasta: /^chromium_headless_shell-\d+$/, binario: ['chrome-headless-shell-linux64', 'chrome-headless-shell'] },
  { pasta: /^chromium-\d+$/, binario: ['chrome-linux64', 'chrome'] },
];

function candidatosDoPlaywright() {
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (!fs.existsSync(cache)) return [];
  const pastas = fs.readdirSync(cache);
  return NAVEGADORES_DO_PLAYWRIGHT.flatMap(({ pasta, binario }) => pastas.filter((nome) => pasta.test(nome)).map((nome) => path.join(cache, nome, ...binario)));
}

function candidatosDoNavegador() {
  const doSistema = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].map((nome) => path.join('/usr/bin', nome));
  return [process.env.CHROME_BIN, ...candidatosDoPlaywright(), ...doSistema].filter(Boolean);
}

const acharNavegador = () => candidatosDoNavegador().find((arquivo) => fs.existsSync(arquivo)) || null;

function portaLivre() {
  return new Promise((resolver, rejeitar) => {
    const servidor = net.createServer();
    servidor.on('error', rejeitar);
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => resolver(port));
    });
  });
}

function lerLinhasDoProcesso(processo, aoLer) {
  let restante = '';
  processo.stdout.on('data', (pedaco) => {
    const linhas = (restante + pedaco).split('\n');
    restante = linhas.pop();
    linhas.forEach(aoLer);
  });
}

function cederACpuNoLinux() {
  if (process.platform === 'linux') os.setPriority(Math.max(os.getPriority(), NICE_DA_PROVA_NO_LINUX));
}

async function abrirBancada() {
  cederACpuNoLinux();
  const porta = await portaLivre();
  const portaRtmp = await portaLivre();
  const processo = childProcess.spawn(process.execPath, [HARNESS_USB], { env: { ...process.env, PORT: String(porta), RTMP_PORT: String(portaRtmp) }, stdio: ['ignore', 'pipe', 'inherit'] });
  const estado = { pasta: null, noAr: false };
  lerLinhasDoProcesso(processo, (linha) => {
    if (linha.startsWith('userData de teste: ')) estado.pasta = linha.slice('userData de teste: '.length);
    if (linha.startsWith('harness em ')) estado.noAr = true;
  });
  await aguardar(() => estado.noAr, 'o harness USB não subiu');
  const url = `http://127.0.0.1:${porta}`;
  return {
    url,
    contagens: async () => (await fetch(`${url}/counts`)).json(),
    fechar: async () => {
      processo.kill('SIGKILL');
      if (estado.pasta) fs.rmSync(estado.pasta, { recursive: true, force: true });
    },
  };
}

function conectarCdp(urlDoSocket) {
  return new Promise((resolver, rejeitar) => {
    const socket = new WebSocket(urlDoSocket);
    const pendentes = new Map();
    const ouvintes = [];
    let numero = 0;
    socket.onerror = () => rejeitar(new Error('o navegador não aceitou a conexão CDP'));
    socket.onclose = () => pendentes.forEach(({ falha }) => falha(new Error('o navegador fechou a conexão CDP')));
    socket.onmessage = (mensagem) => {
      const dados = JSON.parse(mensagem.data);
      if (dados.id && pendentes.has(dados.id)) {
        const { ok, falha } = pendentes.get(dados.id);
        pendentes.delete(dados.id);
        if (dados.error) falha(new Error(dados.error.message)); else ok(dados.result);
      } else ouvintes.forEach((ouvinte) => ouvinte(dados));
    };
    socket.onopen = () => resolver({
      enviar: (metodo, params = {}) => new Promise((ok, falha) => {
        const id = ++numero;
        pendentes.set(id, { ok, falha });
        socket.send(JSON.stringify({ id, method: metodo, params }));
      }),
      ouvir: (ouvinte) => {
        ouvintes.push(ouvinte);
        return () => ouvintes.splice(ouvintes.indexOf(ouvinte), 1);
      },
      fechar: () => socket.close(),
    });
  });
}

async function lancarNavegador(binario) {
  cederACpuNoLinux();
  const porta = await portaLivre();
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'camlive-janela-'));
  const processo = childProcess.spawn(binario, [...ARGUMENTOS_DO_NAVEGADOR, `--remote-debugging-port=${porta}`, `--user-data-dir=${perfil}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const lancado = { porta, perfil, processo, saidaDeErro: '', saiu: new Promise((resolver) => processo.once('exit', resolver)) };
  processo.stderr.on('data', (pedaco) => { lancado.saidaDeErro += pedaco; });
  return lancado;
}

async function derrubarNavegador(lancado, erro) {
  lancado.processo.kill('SIGKILL');
  await lancado.saiu;
  fs.rmSync(lancado.perfil, { recursive: true, force: true });
  const detalhe = lancado.saidaDeErro.trim().slice(-TAMANHO_DO_ERRO_DO_NAVEGADOR);
  throw new Error(detalhe ? `${erro.message}\n${detalhe}` : erro.message);
}

async function abrirNavegador(binario, esperaMs = ESPERA_DO_NAVEGADOR_MS) {
  const lancado = await lancarNavegador(binario);
  const { porta, perfil, processo, saiu } = lancado;
  const paginas = () => fetch(`http://127.0.0.1:${porta}/json/list`).then((r) => r.json()).catch(() => []);
  const pagina = await aguardar(async () => (await paginas()).find((alvo) => alvo.type === 'page'), 'o navegador não abriu uma página', esperaMs)
    .catch((erro) => derrubarNavegador(lancado, erro));
  const cdp = await conectarCdp(pagina.webSocketDebuggerUrl);
  await cdp.enviar('Page.enable');
  await cdp.enviar('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp.enviar('Page.addScriptToEvaluateOnNewDocument', { source: SORTEIO_FIXO });
  return {
    cdp,
    fechar: async () => {
      cdp.enviar('Browser.close').catch(() => {});
      const desistir = setTimeout(() => processo.kill('SIGKILL'), ESPERA_PARA_ENCERRAR_MS);
      await saiu;
      clearTimeout(desistir);
      cdp.fechar();
      fs.rmSync(perfil, { recursive: true, force: true });
    },
  };
}

async function avaliar(cdp, expressao) {
  const resposta = await cdp.enviar('Runtime.evaluate', { expression: expressao, awaitPromise: true, returnByValue: true });
  if (resposta.exceptionDetails) throw new Error(resposta.exceptionDetails.exception?.description || resposta.exceptionDetails.text);
  return resposta.result.value;
}

async function abrirPagina(cdp, url, antes) {
  const registro = antes ? await cdp.enviar('Page.addScriptToEvaluateOnNewDocument', { source: antes }) : null;
  let esquecer = null;
  const carregou = new Promise((resolver) => { esquecer = cdp.ouvir((dados) => { if (dados.method === 'Page.loadEventFired') resolver(); }); });
  await cdp.enviar('Page.navigate', { url });
  await carregou;
  esquecer();
  if (registro) await cdp.enviar('Page.removeScriptToEvaluateOnNewDocument', { identifier: registro.identifier });
}

async function moverMouse(cdp, tipo, x, y) {
  await cdp.enviar('Input.dispatchMouseEvent', { type: tipo, x, y, button: 'left', buttons: tipo === 'mouseReleased' ? 0 : 1, clickCount: 1 });
}

const eObjeto = (valor) => Boolean(valor) && typeof valor === 'object' && !Array.isArray(valor);
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function compactarPasso(passo, anterior) {
  if (!anterior) return passo;
  const resumo = {};
  for (const [chave, valor] of Object.entries(passo)) {
    if (chave === 'passo') resumo[chave] = valor;
    else if (eObjeto(valor) && eObjeto(anterior[chave])) resumo[chave] = Object.fromEntries(Object.entries(valor).map(([campo, interno]) => [campo, igual(interno, anterior[chave][campo]) ? '=' : interno]));
    else resumo[chave] = igual(valor, anterior[chave]) ? '=' : valor;
  }
  return resumo;
}

const compactar = (passos) => passos.map((passo, indice) => compactarPasso(passo, passos[indice - 1]));

async function rodarCena(ctx, cena) {
  const passos = await cena.roteiro(ctx);
  return JSON.parse(JSON.stringify(cena.compactar ? compactar(passos) : passos));
}

module.exports = { RAIZ, rodarCena, compactar, abrirBancada, abrirNavegador, abrirPagina, acharNavegador, avaliar, aguardar, moverMouse, pausa };
