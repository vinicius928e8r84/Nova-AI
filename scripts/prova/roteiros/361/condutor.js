'use strict';

const childProcess = require('child_process');
const fs = require('fs');
const Module = require('module');
const net = require('net');
const path = require('path');
const { app } = require('electron');
const { abrirSocks5, abrirProxyHttp, abrirSite, IPS } = require('./servidores');

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const SERVICO = argumento('servico');
const SAIDA = argumento('saida');
const CHROMIUM = argumento('chromium');
const DADOS = argumento('dados');
const CLIPE = argumento('clipe');
const PROXY_DO_DONO = argumento('dono');
const PERFIL_BASE = JSON.parse(fs.readFileSync(argumento('perfil'), 'utf8'));
const PASTA_DO_APP = path.resolve(path.dirname(SERVICO), '..', '..');
const doApp = nome => require(path.join(PASTA_DO_APP, 'node_modules', nome));

app.setPath('userData', path.join(DADOS, 'userData'));
app.setPath('documents', path.join(DADOS, 'documentos'));
app.on('window-all-closed', () => {});

const USUARIO = 'usuario-de-exemplo';
const SENHA = 'senha-de-exemplo-361';
const SENHA_ERRADA = 'outra-senha-de-exemplo';
const SITE = 'ip-da-prova.test';
const SITE_DO_DONO = 'https://api.ipify.org/?format=json';
const SEM_JANELA = process.platform === 'linux' ? ['--headless=new', '--no-sandbox'] : ['--headless=new'];
const EXTRAS_DO_CHROME = ['--ignore-certificate-errors'];
const TEMPO_DA_PAGINA = 25000;

const MEDIR_NA_PAGINA = `(async () => {
  const prazo = (promessa, passo) => Promise.race([promessa, new Promise((_, falhar) => setTimeout(() => falhar(new Error(passo)), 8000))]);
  const r = { endereco: location.protocol };
  try { r.ip = JSON.parse(document.body.innerText).ip; } catch (e) { r.ip = null; }
  try {
    const fluxo = await prazo(navigator.mediaDevices.getUserMedia({ video: true }), 'getUserMedia');
    const trilha = fluxo.getVideoTracks()[0];
    const ajustes = trilha.getSettings();
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = fluxo;
    await prazo(video.play(), 'play');
    await new Promise(pronto => setTimeout(pronto, 700));
    const tela = document.createElement('canvas');
    tela.width = 8;
    tela.height = 8;
    const contexto = tela.getContext('2d');
    contexto.drawImage(video, 0, 0, 8, 8);
    const [vermelho, verde, azul] = contexto.getImageData(4, 4, 1, 1).data;
    r.camera = { rotulo: trilha.label, largura: ajustes.width, altura: ajustes.height, azul: azul > vermelho + 60 && azul > verde + 30 };
    trilha.stop();
  } catch (e) { r.camera = { erro: String(e && (e.message || e.name)) }; }
  const gl = document.createElement('canvas').getContext('webgl');
  const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
  r.disfarce = {
    ua: navigator.userAgent, plataforma: navigator.platform, idiomas: navigator.languages, nucleos: navigator.hardwareConcurrency,
    memoria: navigator.deviceMemory, tela: [screen.width, screen.height, devicePixelRatio], webdriver: navigator.webdriver,
    fuso: Intl.DateTimeFormat().resolvedOptions().timeZone, deslocamento: new Date(0).getTimezoneOffset(),
    webgl: info ? [gl.getParameter(info.UNMASKED_VENDOR_WEBGL), gl.getParameter(info.UNMASKED_RENDERER_WEBGL)] : null,
  };
  return r;
})()`;

const aberturas = [];

function abrirSemJanela() {
  const original = childProcess.spawn;
  childProcess.spawn = (comando, args, opcoes) => {
    if (comando !== CHROMIUM) return original(comando, args, opcoes);
    aberturas.push(args);
    return original(comando, [...SEM_JANELA, ...EXTRAS_DO_CHROME, ...args], opcoes);
  };
}

const chamadasAoCdp = [];

function espiarOCdp() {
  const carregar = Module._load;
  Module._load = function carregarComEspiao(pedido, ...resto) {
    const modulo = carregar.call(this, pedido, ...resto);
    if (pedido !== 'chrome-remote-interface' || modulo.__espiado) return modulo;
    const espiarOCliente = cliente => {
      const enviar = cliente.send.bind(cliente);
      cliente.send = (metodo, params, ...mais) => {
        chamadasAoCdp.push(metodo);
        return enviar(metodo, params, ...mais);
      };
      return cliente;
    };
    const espiado = (...args) => modulo(...args).then(espiarOCliente);
    Object.assign(espiado, modulo, { __espiado: true });
    return espiado;
  };
}

const linhasDoLog = [];

function guardarOLog() {
  for (const nivel of ['log', 'info', 'warn', 'error']) {
    const original = console[nivel];
    console[nivel] = (...partes) => {
      linhasDoLog.push(partes.map(String).join(' '));
      original(...partes);
    };
  }
}

const esperar = ms => new Promise(pronto => setTimeout(pronto, ms));
const TEMPO_DE_CADA_PERGUNTA = 30000;
const passo = texto => fs.appendFileSync(path.join(DADOS, 'passos.log'), `${new Date().toISOString()} ${texto}\n`);

function comPrazo(promessa, oQue) {
  const estouro = new Promise((_, falhar) => setTimeout(() => falhar(new Error(`tempo esgotado: ${oQue}`)), TEMPO_DE_CADA_PERGUNTA));
  return Promise.race([promessa, estouro]);
}

async function esperarAte(condicao, prazo) {
  const limite = Date.now() + prazo;
  while (Date.now() < limite) {
    const achado = await condicao();
    if (achado) return achado;
    await esperar(300);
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

function portaAceita(porta) {
  return new Promise(pronto => {
    const soquete = net.connect(porta, '127.0.0.1');
    soquete.once('connect', () => {
      soquete.destroy();
      pronto(true);
    });
    soquete.once('error', () => pronto(false));
  });
}

function gravarPerfis(proxies) {
  const perfis = Object.entries(proxies).map(([id, proxy]) => ({ ...PERFIL_BASE, id, name: id, proxy }));
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(path.join(app.getPath('userData'), 'farm_profiles.json'), JSON.stringify(perfis, null, 2));
}

async function abrirOsServidores(registro) {
  const certificado = await doApp('selfsigned').generate([{ name: 'commonName', value: SITE }], { days: 1, keySize: 2048 });
  const sites = {};
  for (const [nome, ip] of Object.entries(IPS)) sites[nome] = await abrirSite(ip, certificado);
  const destinoDe = site => new Map([[`${SITE}:443`, site.porta]]);
  const socks = await abrirSocks5({ nome: 'socks5 com senha', usuario: USUARIO, senha: SENHA, destinos: destinoDe(sites.socks) }, registro);
  const socksSemSenha = await abrirSocks5({ nome: 'socks5 sem senha', destinos: destinoDe(sites.socksSemSenha) }, registro);
  const credencial = `Basic ${Buffer.from(`${USUARIO}:${SENHA}`).toString('base64')}`;
  const proxyHttp = await abrirProxyHttp({ nome: 'http com senha', credencial, destinos: destinoDe(sites.http) }, registro);
  return { sites, socks, socksSemSenha, proxyHttp };
}

function cenasDaProva(servidores) {
  const pelaRede = `https://${SITE}/`;
  return [
    { nome: 'sem proxy', proxy: '', url: `https://127.0.0.1:${servidores.sites.direto.porta}/` },
    { nome: 'socks5h com usuário e senha', proxy: `socks5h://${USUARIO}:${SENHA}@127.0.0.1:${servidores.socks.porta}`, url: pelaRede },
    { nome: 'socks5 com a senha errada', proxy: `socks5://${USUARIO}:${SENHA_ERRADA}@127.0.0.1:${servidores.socks.porta}`, url: pelaRede },
    { nome: 'socks5 sem senha', proxy: `socks5://127.0.0.1:${servidores.socksSemSenha.porta}`, url: pelaRede },
    { nome: 'http com usuário e senha, sem esquema (#345)', proxy: `${USUARIO}:${SENHA}@127.0.0.1:${servidores.proxyHttp.porta}`, url: pelaRede },
  ];
}

const portaDaDepuracao = args => Number((args.find(arg => arg.startsWith('--remote-debugging-port=')) || '=0').split('=')[1]);

function proxyDoChrome(args) {
  const achado = args.find(arg => arg.startsWith('--proxy-server='));
  return achado ? achado.slice('--proxy-server='.length).replace(/:\d+$/, ':<porta>') : null;
}

async function abaCarregada(CDP, porta) {
  const alvos = await comPrazo(CDP.List({ port: porta }), 'listar as abas').catch(() => []);
  return alvos.find(alvo => alvo.type === 'page' && /^https:/.test(alvo.url));
}

async function medirAPagina(porta) {
  const CDP = doApp('chrome-remote-interface');
  const aba = await esperarAte(() => abaCarregada(CDP, porta), TEMPO_DA_PAGINA);
  if (!aba) return { carregou: false, motivo: 'a aba não saiu de about:blank' };
  const cliente = await comPrazo(CDP({ port: porta, target: aba.id }), 'ligar o CDP na aba');
  try {
    const pronto = () => comPrazo(cliente.Runtime.evaluate({ expression: "document.readyState === 'complete' && location.protocol", returnByValue: true }), 'ler a aba');
    const protocolo = await esperarAte(async () => (await pronto()).result.value, TEMPO_DA_PAGINA);
    if (protocolo !== 'https:') return { carregou: false, motivo: `a aba mostra ${protocolo || 'nada'} (página de erro do Chrome)` };
    const { result } = await comPrazo(cliente.Runtime.evaluate({ expression: MEDIR_NA_PAGINA, awaitPromise: true, returnByValue: true }), 'medir a página');
    return { carregou: true, ...result.value };
  } catch (erro) {
    return { carregou: false, motivo: erro.message };
  } finally {
    cliente.close().catch(() => {});
  }
}

function resumoDaSenha(args, inicioDoLog) {
  const log = linhasDoLog.slice(inicioDoLog);
  return {
    senhaNosArgumentosDoChrome: args.some(arg => arg.includes(SENHA)),
    senhaNoLog: log.some(linha => linha.includes(SENHA)),
    avisosDoRepasse: [...new Set(log.filter(linha => linha.includes('Repasse SOCKS5')))].sort(),
  };
}

async function fecharEConferir(servico, pid) {
  const repasse = servico.repasseDoProxy;
  await servico.stopHijack();
  const chromeMorreu = await esperarAte(() => !vivo(pid), 15000);
  if (!chromeMorreu) process.kill(pid, 'SIGKILL');
  const portaDoRepasse = repasse ? { abriuEm: repasse.endereco, aceitaDepoisDeFechar: await portaAceita(repasse.porta) } : null;
  return { chromeMorreu, portaDoRepasse, repasseNoServicoDepoisDeFechar: Boolean(servico.repasseDoProxy) };
}

async function rodarCena(Servico, cena, registro) {
  registro.length = 0;
  chamadasAoCdp.length = 0;
  const inicioDoLog = linhasDoLog.length;
  const servico = new Servico(null, app, null);
  servico._findChrome = () => CHROMIUM;
  passo(`${cena.perfil}: abrindo`);
  const retorno = await servico.startHijack(fs.readFileSync(CLIPE), { profile: cena.perfil, device: { id: 'desktop', ua: '', res: '1920,1080', dpr: 1 }, url: cena.url });
  if (!retorno.success) return { retorno: { success: false, error: retorno.error } };
  const args = aberturas[aberturas.length - 1];
  passo(`${cena.perfil}: Chrome aberto`);
  const pagina = await medirAPagina(portaDaDepuracao(args));
  passo(`${cena.perfil}: página medida (${pagina.carregou})`);
  const fim = await fecharEConferir(servico, servico.chromePid);
  passo(`${cena.perfil}: fechado`);
  const daProva = registro.filter(evento => [undefined, `${SITE}:443`].includes(evento.destino));
  const eventos = [...new Set(daProva.map(evento => JSON.stringify(evento)))].sort().map(texto => JSON.parse(texto));
  return { retorno: { success: true }, proxyDoChrome: proxyDoChrome(args), pagina, servidores: eventos, fetchEnable: chamadasAoCdp.includes('Fetch.enable'), ...resumoDaSenha(args, inicioDoLog), ...fim };
}

async function rodarCenaDoDono(Servico, registro) {
  const proxy = fs.readFileSync(PROXY_DO_DONO, 'utf8').trim();
  gravarPerfis({ profile_99: proxy });
  const resultado = await rodarCena(Servico, { perfil: 'profile_99', url: SITE_DO_DONO }, registro);
  const pagina = resultado.pagina || {};
  const viaRepasse = String(resultado.proxyDoChrome).startsWith('http://127.0.0.1:');
  return { ...resultado, pagina: { ...pagina, ip: Boolean(pagina.ip) }, proxyDoChrome: viaRepasse ? 'repasse local' : 'outro' };
}

const errosSoltos = [];

function guardarErrosSoltos() {
  const guardar = tipo => erro => {
    const texto = `${tipo}: ${erro && erro.stack ? erro.stack.split('\n').slice(0, 4).join(' | ') : erro}`;
    errosSoltos.push(texto);
    passo(texto);
  };
  process.on('uncaughtException', guardar('exceção solta'));
  process.on('unhandledRejection', guardar('promessa rejeitada sem tratamento'));
}

async function conduzir() {
  guardarErrosSoltos();
  abrirSemJanela();
  espiarOCdp();
  guardarOLog();
  const registro = [];
  const servidores = await abrirOsServidores(registro);
  const cenas = cenasDaProva(servidores).map((cena, indice) => ({ ...cena, perfil: `profile_${indice + 10}` }));
  gravarPerfis(Object.fromEntries(cenas.map(cena => [cena.perfil, cena.proxy])));
  const Servico = require(SERVICO);
  const resultado = {};
  try {
    for (const cena of cenas) resultado[cena.nome] = await rodarCena(Servico, cena, registro);
    if (PROXY_DO_DONO) resultado['proxy do dono'] = await rodarCenaDoDono(Servico, registro);
  } finally {
    const todos = [...Object.values(servidores.sites), servidores.socks, servidores.socksSemSenha, servidores.proxyHttp];
    await Promise.race([Promise.all(todos.map(servidor => servidor.fechar())), esperar(5000)]);
  }
  fs.writeFileSync(SAIDA, JSON.stringify({ ...resultado, errosSoltos }, null, 2));
}

app.whenReady()
  .then(conduzir)
  .then(() => app.exit(0), erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    app.exit(1);
  });
