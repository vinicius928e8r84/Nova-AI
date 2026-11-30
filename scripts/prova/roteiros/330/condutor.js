'use strict';

const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const Module = require('module');
const path = require('path');
const { app } = require('electron');

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const SERVICO = argumento('servico');
const SAIDA = argumento('saida');
const CHROMIUM = argumento('chromium');
const DADOS = argumento('dados');
const CLIPE = argumento('clipe');

app.setPath('userData', path.join(DADOS, 'userData'));
app.setPath('documents', path.join(DADOS, 'documentos'));
app.on('window-all-closed', () => {});

const PAGINA = fs.readFileSync(path.join(__dirname, 'pagina.html'), 'utf8');
const EMAIL_DA_PAGINA = 'conta.prova@exemplo.test';
const QUADRO = `<!doctype html><script>parent.postMessage({ userAgent: navigator.userAgent, platform: navigator.platform, fuso: Intl.DateTimeFormat().resolvedOptions().timeZone, languages: navigator.languages, disfarce: Boolean(window.__nova_stealth_applied) }, '*')</script>`;
const UA_DO_ANDROID = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const REGIONAL = { timezone: 'Europe/Lisbon', language: 'pt-PT', lat: 38.72, lng: -9.14, utcOffset: 0, country: 'Portugal', countryCode: 'PT', region: 'Lisboa', city: 'Lisboa' };
const SEM_JANELA = process.platform === 'linux' ? ['--headless=new', '--no-sandbox'] : ['--headless=new'];
const TEMPO_DA_VIGIA = 7500;
const ALVOS_DISFARCADOS = new Set(['page', 'iframe']);
const HOST_PEDIDO_PELO_PROXY = 'site.test';
const PEDIDOS_DO_PROPRIO_CHROME = new Set(['/favicon.ico']);

const BASE_DO_PERFIL = {
  browser: 'chrome',
  email: '',
  canvasNoiseSeed: 7,
  webglNoiseSeed: 9,
  audioNoiseSeed: 0.00003,
  virtualCamId: 'cam_prova',
  virtualCamLabel: 'Prova Cam',
  virtualMicId: 'mic_prova',
  virtualMicLabel: 'Prova Mic',
  virtualSpeakerId: 'alto_falante_prova',
  virtualSpeakerLabel: 'Prova Speakers',
};

function sorteioFixo() {
  let estado = 330;
  return () => {
    estado = (estado * 1103515245 + 12345) % 2147483648;
    return estado / 2147483648;
  };
}

function fixarOSorteio() {
  Math.random = sorteioFixo();
  let bytesSorteados = 0;
  crypto.randomBytes = tamanho => Buffer.alloc(tamanho, ++bytesSorteados);
  let uuids = 0;
  crypto.randomUUID = () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, '0')}`;
}

function abrirSemJanela() {
  const original = childProcess.spawn;
  childProcess.spawn = (comando, args, opcoes) => original(comando, comando === CHROMIUM ? [...SEM_JANELA, ...args] : args, opcoes);
}

const diarioDoCdp = { sessoes: new Map(), chamadas: [] };

function resumirTexto(texto) {
  const semDados = texto.split(DADOS).join('<dados>').replace(/(127\.0\.0\.1|localhost)(:|%3A)\d+/g, '<local>').replace(/PID=\d+/g, 'PID=<pid>');
  if (semDados.length <= 300) return semDados;
  return `sha256:${crypto.createHash('sha256').update(semDados).digest('hex')} (${semDados.length} caracteres)`;
}

function resumirParametros(valor, chave) {
  if (chave === 'requestId') return '<pedido>';
  if (typeof valor === 'string') return resumirTexto(valor);
  if (Array.isArray(valor)) return valor.map(item => resumirParametros(item));
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([nome, item]) => [nome, resumirParametros(item, nome)]));
  return valor;
}

const rotuloDaSessao = sessao => (sessao ? diarioDoCdp.sessoes.get(sessao) || '<sessão desconhecida>' : '<navegador>');

function espiarOCliente(cliente) {
  const contagem = {};
  cliente.on('event', ({ method, params }) => {
    if (method !== 'Target.attachedToTarget') return;
    const tipo = params.targetInfo.type;
    contagem[tipo] = (contagem[tipo] || 0) + 1;
    diarioDoCdp.sessoes.set(params.sessionId, `${tipo}#${contagem[tipo]}`);
  });
  const enviar = cliente.send.bind(cliente);
  cliente.send = (metodo, params, sessao, ...resto) => {
    const parametros = typeof params === 'function' ? undefined : params;
    const daSessao = typeof sessao === 'string' ? sessao : undefined;
    diarioDoCdp.chamadas.push({ sessao: daSessao, metodo, parametros: resumirParametros(parametros || {}) });
    return enviar(metodo, params, sessao, ...resto);
  };
  return cliente;
}

function espiarOCdp() {
  const carregar = Module._load;
  Module._load = function carregarComEspiao(pedido, ...resto) {
    const modulo = carregar.call(this, pedido, ...resto);
    if (pedido !== 'chrome-remote-interface' || modulo.__espiado) return modulo;
    const espiado = (...args) => modulo(...args).then(espiarOCliente);
    Object.assign(espiado, modulo, { __espiado: true });
    return espiado;
  };
}

function chamadasPorSessao() {
  const porRotulo = { disfarcados: {}, deFundo: {} };
  for (const { sessao, metodo, parametros } of diarioDoCdp.chamadas) {
    const rotulo = rotuloDaSessao(sessao);
    const grupo = sessao && !ALVOS_DISFARCADOS.has(rotulo.split('#')[0]) ? porRotulo.deFundo : porRotulo.disfarcados;
    const lista = grupo[rotulo] || (grupo[rotulo] = []);
    const linha = `${metodo} ${JSON.stringify(parametros)}`;
    if (lista[lista.length - 1] !== linha) lista.push(linha);
  }
  return porRotulo;
}

function zerarODiario() {
  diarioDoCdp.sessoes.clear();
  diarioDoCdp.chamadas.length = 0;
}

const mensagens = [];

function gravarMensagens() {
  for (const nivel of ['log', 'info', 'warn', 'error']) {
    const original = console[nivel].bind(console);
    console[nivel] = (...partes) => {
      const linha = partes.map(parte => (typeof parte === 'string' ? parte : String(parte && parte.message ? parte.message : parte))).join(' ');
      if (linha.includes('[GlobalSpoof]')) mensagens.push(resumirTexto(linha));
      original(...partes);
    };
  }
}

function abrirServidor(relatos, pedidos) {
  const servidor = http.createServer((pedido, resposta) => {
    const endereco = new URL(pedido.url, 'http://local');
    pedidos.push({ caminho: endereco.pathname, host: pedido.headers.host.replace(/:\d+$/, ''), userAgent: pedido.headers['user-agent'], acceptLanguage: pedido.headers['accept-language'], mobile: pedido.headers['sec-ch-ua-mobile'], plataforma: pedido.headers['sec-ch-ua-platform'] });
    if (endereco.pathname === '/relato') {
      let corpo = '';
      pedido.on('data', parte => { corpo += parte; });
      pedido.on('end', () => {
        relatos[endereco.searchParams.get('quem')] = JSON.parse(corpo);
        resposta.end('ok');
      });
      return;
    }
    if (endereco.pathname === '/quadro') {
      resposta.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      resposta.end(QUADRO);
      return;
    }
    if (endereco.pathname === '/pagina') {
      const email = endereco.searchParams.get('email') ? EMAIL_DA_PAGINA : '';
      resposta.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      resposta.end(PAGINA.replace('__EMAIL__', email));
      return;
    }
    resposta.writeHead(404);
    resposta.end();
  });
  return new Promise(pronto => servidor.listen(0, '127.0.0.1', () => pronto(servidor)));
}

function abrirProxy(pedidosAoProxy) {
  const esperado = `Basic ${Buffer.from('usuario:senha').toString('base64')}`;
  const proxy = http.createServer((pedido, resposta) => {
    const autenticado = pedido.headers['proxy-authorization'] === esperado;
    pedidosAoProxy.push({ metodo: pedido.method, url: pedido.url, autenticado });
    if (!autenticado) {
      resposta.writeHead(407, { 'proxy-authenticate': 'Basic realm="prova"' });
      resposta.end();
      return;
    }
    resposta.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    resposta.end(PAGINA.replace('__EMAIL__', ''));
  });
  proxy.on('connect', (pedido, soquete) => {
    pedidosAoProxy.push({ metodo: 'CONNECT', url: pedido.url, autenticado: false });
    soquete.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="prova"\r\n\r\n');
  });
  return new Promise(pronto => proxy.listen(0, '127.0.0.1', () => pronto(proxy)));
}

const esperar = ms => new Promise(pronto => setTimeout(pronto, ms));

async function esperarAte(condicao, prazo) {
  const limite = Date.now() + prazo;
  while (Date.now() < limite) {
    if (condicao()) return true;
    await esperar(100);
  }
  return condicao();
}

const vivo = pid => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

function gravarPerfis(portaDoProxy) {
  const perfis = [
    { ...BASE_DO_PERFIL, id: 'profile_01', name: 'Prova Android', platform: 'android', ua: UA_DO_ANDROID, proxy: '', screenResolution: '412x915' },
    { ...BASE_DO_PERFIL, id: 'profile_02', name: 'Prova Proxy', platform: 'windows', ua: '', proxy: `usuario:senha@127.0.0.1:${portaDoProxy}` },
  ];
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(path.join(app.getPath('userData'), 'farm_profiles.json'), JSON.stringify(perfis, null, 2));
}

function emailGravado(id) {
  const perfis = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'farm_profiles.json'), 'utf8'));
  return (perfis.find(perfil => perfil.id === id) || {}).email;
}

function cenas(enderecoLocal) {
  const desktop = { id: 'desktop', ua: '', res: '1920,1080', dpr: 1 };
  const quadro = encodeURIComponent(`http://localhost:${enderecoLocal.port}/quadro`);
  const pagina = `http://127.0.0.1:${enderecoLocal.port}/pagina?quadro=${quadro}`;
  return [
    { nome: 'computador sem perfil do farm', ajustes: { profile: 'Default', device: { ...desktop }, url: pagina, regional: REGIONAL } },
    { nome: 'celular do farm com e-mail na página', perfil: 'profile_01', ajustes: { profile: 'profile_01', device: { id: 'android_pixel7', ua: UA_DO_ANDROID, res: '1080,2400', dpr: 2.625 }, url: `${pagina}&email=1`, regional: REGIONAL } },
    { nome: 'proxy com usuário e senha', perfil: 'profile_02', semPagina: true, ajustes: { profile: 'profile_02', device: { ...desktop }, url: 'http://site.test/pagina', regional: REGIONAL } },
  ];
}

async function rodarCena(Servico, cena, contexto) {
  const { relatos, pedidos, pedidosAoProxy } = contexto;
  for (const chave of Object.keys(relatos)) delete relatos[chave];
  pedidos.length = 0;
  pedidosAoProxy.length = 0;
  mensagens.length = 0;
  zerarODiario();
  const servico = new Servico(null, app, null);
  servico._findChrome = () => CHROMIUM;
  const retorno = await servico.startHijack(fs.readFileSync(CLIPE), cena.ajustes);
  const resultado = { retorno };
  if (!retorno.success) return resultado;
  const pid = servico.chromePid;
  await esperarAte(() => Boolean(servico.cdpClient), 15000);
  const ligado = Date.now();
  const leu = await esperarAte(() => Boolean(relatos.pagina), cena.semPagina ? 8000 : 30000);
  resultado.sessoesComAPagina = leu ? servico.activeSessions.size : null;
  if (leu) await esperarAte(() => Boolean(relatos.removido), 8000);
  await esperar(1000);
  resultado.sessoesDepoisDeTirarOQuadro = servico.activeSessions.size;
  if (cena.perfil) {
    await esperarAte(() => Date.now() - ligado > TEMPO_DA_VIGIA, TEMPO_DA_VIGIA);
    resultado.emailNoArquivo = emailGravado(cena.perfil);
  }
  resultado.vigiaLigada = Boolean(servico.checkEmailInterval);
  resultado.relatos = JSON.parse(JSON.stringify(relatos));
  resultado.pedidos = [...new Set(pedidos.filter(pedido => !PEDIDOS_DO_PROPRIO_CHROME.has(pedido.caminho)).map(pedido => JSON.stringify(pedido)))].sort();
  resultado.pedidosAoProxy = [...new Set(pedidosAoProxy.filter(pedido => pedido.url.includes(HOST_PEDIDO_PELO_PROXY)).map(pedido => JSON.stringify(pedido)))].sort();
  const parada = await servico.stopHijack();
  const morreu = await esperarAte(() => !vivo(pid), 15000);
  if (!morreu) process.kill(pid, 'SIGKILL');
  resultado.parada = { retorno: parada, chromeMorreu: morreu, y4mApagado: !fs.existsSync(servico.y4mPath), status: servico.getStatus(), sessoes: servico.activeSessions.size, cliente: servico.cdpClient, vigia: servico.checkEmailInterval };
  const { disfarcados, deFundo } = chamadasPorSessao();
  resultado.cdp = disfarcados;
  resultado.alvosDeFundo = deFundo;
  resultado.mensagens = [...new Set(mensagens)];
  return resultado;
}

async function conduzir() {
  fixarOSorteio();
  abrirSemJanela();
  espiarOCdp();
  gravarMensagens();
  const relatos = {};
  const pedidos = [];
  const pedidosAoProxy = [];
  const servidor = await abrirServidor(relatos, pedidos);
  const proxy = await abrirProxy(pedidosAoProxy);
  gravarPerfis(proxy.address().port);
  const Servico = require(SERVICO);
  const resultado = {};
  try {
    for (const cena of cenas(servidor.address())) resultado[cena.nome] = await rodarCena(Servico, cena, { relatos, pedidos, pedidosAoProxy });
  } finally {
    servidor.close();
    proxy.close();
  }
  fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
}

app.whenReady()
  .then(conduzir)
  .then(() => app.exit(0), erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    app.exit(1);
  });
