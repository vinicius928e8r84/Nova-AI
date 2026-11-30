'use strict';

const childProcess = require('child_process');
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

const USUARIO = 'usuario-de-exemplo';
const SENHA = 'senha-de-exemplo';
const CREDENCIAL_DO_PERFIL = `Basic ${Buffer.from(`${USUARIO}:${SENHA}`).toString('base64')}`;
const SITE = 'http://site-da-prova.test';
const CAMINHOS_DA_PROVA = new Set(['/pagina', '/carregou', '/restrita']);
const TITULO_DA_PAGINA = 'carregou';
const PAGINA = `<!doctype html><title>${TITULO_DA_PAGINA}</title><script>fetch('/carregou').catch(() => {})</script>`;
const SEM_JANELA = process.platform === 'linux' ? ['--headless=new', '--no-sandbox'] : ['--headless=new'];
const TEMPO_DA_PAGINA = 15000;
const TEMPO_DO_SITE_QUE_PEDE_SENHA = 6000;

function abrirSemJanela() {
  const original = childProcess.spawn;
  childProcess.spawn = (comando, args, opcoes) => original(comando, comando === CHROMIUM ? [...SEM_JANELA, ...args] : args, opcoes);
}

const chamadasAoCdp = [];

function espiarOCdp() {
  const carregar = Module._load;
  Module._load = function carregarComEspiao(pedido, ...resto) {
    const modulo = carregar.call(this, pedido, ...resto);
    if (pedido !== 'chrome-remote-interface' || modulo.__espiado) return modulo;
    const espiarOCliente = cliente => {
      const enviar = cliente.send.bind(cliente);
      cliente.send = (metodo, params, ...resto) => {
        chamadasAoCdp.push({ metodo, params: typeof params === 'function' ? undefined : params });
        return enviar(metodo, params, ...resto);
      };
      return cliente;
    };
    const espiado = (...args) => modulo(...args).then(espiarOCliente);
    Object.assign(espiado, modulo, { __espiado: true });
    return espiado;
  };
}

function classificarCredencial(cabecalho) {
  if (!cabecalho) return 'nenhuma';
  return cabecalho === CREDENCIAL_DO_PERFIL ? 'a do perfil' : 'outra';
}

function responderAoSite(caminho, resposta) {
  if (caminho === '/restrita') {
    resposta.writeHead(401, { 'www-authenticate': 'Basic realm="site"', 'content-type': 'text/html' });
    return resposta.end('<!doctype html><title>pediu-senha</title>');
  }
  resposta.writeHead(caminho === '/pagina' || caminho === '/carregou' ? 200 : 404, { 'content-type': 'text/html' });
  return resposta.end(caminho === '/pagina' ? PAGINA : 'ok');
}

function abrirServidor(nome, { exigeSenha }, pedidos) {
  const servidor = http.createServer((pedido, resposta) => {
    const caminho = new URL(pedido.url, 'http://local').pathname;
    const aoProxy = classificarCredencial(pedido.headers['proxy-authorization']);
    const barrado = exigeSenha && aoProxy !== 'a do perfil';
    if (CAMINHOS_DA_PROVA.has(caminho)) pedidos.push({ servidor: nome, caminho, credencialAoProxy: aoProxy, credencialAoSite: classificarCredencial(pedido.headers.authorization), resposta: barrado ? 407 : 'do site' });
    if (!barrado) return responderAoSite(caminho, resposta);
    resposta.writeHead(407, { 'proxy-authenticate': 'Basic realm="prova"', 'content-length': 0 });
    return resposta.end();
  });
  servidor.on('connect', (pedido, soquete) => soquete.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="prova"\r\n\r\n'));
  return new Promise(pronto => servidor.listen(0, '127.0.0.1', () => pronto(servidor)));
}

const esperar = ms => new Promise(pronto => setTimeout(pronto, ms));

async function esperarAte(condicao, prazo) {
  const limite = Date.now() + prazo;
  while (Date.now() < limite) {
    if (await condicao()) return true;
    await esperar(200);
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

function gravarPerfis(portas) {
  const perfil = (id, proxy) => ({ id, name: id, browser: 'chrome', platform: 'windows', ua: '', email: '', proxy });
  const perfis = [perfil('profile_01', `${USUARIO}:${SENHA}@127.0.0.1:${portas.comSenha}`), perfil('profile_02', `127.0.0.1:${portas.semSenha}`)];
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(path.join(app.getPath('userData'), 'farm_profiles.json'), JSON.stringify(perfis, null, 2));
}

function cenas(portaDoSite) {
  const desktop = { id: 'desktop', ua: '', res: '1920,1080', dpr: 1 };
  const cena = (nome, profile, url, espera) => ({ nome, espera, ajustes: { profile, device: { ...desktop }, url } });
  return [
    cena('proxy com usuário e senha', 'profile_01', `${SITE}/pagina`, 'pagina'),
    cena('site que pede senha, pelo proxy com senha', 'profile_01', `${SITE}/restrita`, 'restrita'),
    cena('proxy sem senha', 'profile_02', `${SITE}/pagina`, 'pagina'),
    cena('sem proxy', 'Default', `http://127.0.0.1:${portaDoSite}/pagina`, 'pagina'),
  ];
}

async function tituloDaAba(servico) {
  if (!servico.cdpClient) return null;
  const { targetInfos } = await servico.cdpClient.send('Target.getTargets').catch(() => ({ targetInfos: [] }));
  const aba = targetInfos.find(alvo => alvo.type === 'page');
  return aba ? aba.title : null;
}

async function esperarOFimDaCena(cena, pedidos) {
  if (cena.espera === 'restrita') {
    await esperarAte(() => pedidos.some(pedido => pedido.caminho === '/restrita'), TEMPO_DA_PAGINA);
    return esperar(TEMPO_DO_SITE_QUE_PEDE_SENHA);
  }
  await esperarAte(() => pedidos.some(pedido => pedido.caminho === '/carregou'), TEMPO_DA_PAGINA);
  return esperar(1000);
}

function resumoDoCdp() {
  const fetchEnable = chamadasAoCdp.filter(chamada => chamada.metodo === 'Fetch.enable').map(chamada => JSON.stringify(chamada.params));
  return { fetchEnable: [...new Set(fetchEnable)] };
}

async function rodarCena(Servico, cena, pedidos) {
  pedidos.length = 0;
  chamadasAoCdp.length = 0;
  const servico = new Servico(null, app, null);
  servico._findChrome = () => CHROMIUM;
  const retorno = await servico.startHijack(fs.readFileSync(CLIPE), cena.ajustes);
  if (!retorno.success) return { retorno };
  const pid = servico.chromePid;
  await esperarAte(() => Boolean(servico.cdpClient), 15000);
  await esperarOFimDaCena(cena, pedidos);
  const titulo = await tituloDaAba(servico);
  await servico.stopHijack();
  const chromeMorreu = await esperarAte(() => !vivo(pid), 15000);
  if (!chromeMorreu) process.kill(pid, 'SIGKILL');
  const unicos = [...new Set(pedidos.map(pedido => JSON.stringify(pedido)))].sort().map(texto => JSON.parse(texto));
  return { retorno: { success: retorno.success }, titulo, pedidos: unicos, cdp: resumoDoCdp(), chromeMorreu };
}

async function conduzir() {
  abrirSemJanela();
  espiarOCdp();
  const pedidos = [];
  const comSenha = await abrirServidor('proxy com senha', { exigeSenha: true }, pedidos);
  const semSenha = await abrirServidor('proxy sem senha', { exigeSenha: false }, pedidos);
  const site = await abrirServidor('site direto', { exigeSenha: false }, pedidos);
  gravarPerfis({ comSenha: comSenha.address().port, semSenha: semSenha.address().port });
  const Servico = require(SERVICO);
  const resultado = {};
  try {
    for (const cena of cenas(site.address().port)) resultado[cena.nome] = await rodarCena(Servico, cena, pedidos);
  } finally {
    for (const servidor of [comSenha, semSenha, site]) servidor.close();
  }
  fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
}

app.whenReady()
  .then(conduzir)
  .then(() => app.exit(0), erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    app.exit(1);
  });
