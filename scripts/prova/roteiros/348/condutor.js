'use strict';

const fs = require('fs');
const path = require('path');
const { app, session } = require('electron');

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const SERVICO = argumento('servico');
const SAIDA = argumento('saida');
const CHROMIUM = argumento('chromium');
const DADOS = argumento('dados');
const EMAIL_DA_PAGINA = 'conta.da.prova@exemplo.test';
const COOKIE_DA_PROVA = 'prova_348=ficou';
const ESPERA_DO_EMAIL_EM_MS = 9000;
const INTERVALO_DE_ESPERA_EM_MS = 100;

app.setPath('userData', path.join(DADOS, 'userData'));
app.setPath('documents', path.join(DADOS, 'documentos'));
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE 127.0.0.1');
app.on('window-all-closed', () => {});

const BASE = {
  name: 'Perfil da prova',
  platform: 'windows',
  windowMode: 'custom',
  screenResolution: '900x700',
  timezone: 'America/Recife',
  locale: 'pt-BR',
  latitude: -8.05,
  longitude: -34.9,
  cpuCores: '8',
  ramSize: '8',
  canvasNoiseSeed: 7,
  webglNoiseSeed: 9,
  audioNoiseSeed: 0.00003,
  ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
};

const pagina = comEmail => `<!doctype html><meta charset="utf-8"><title>Login da prova</title>
${comEmail ? `<div data-email="${EMAIL_DA_PAGINA}"></div>` : ''}<script>
window.provaDoLogin = { endereco: location.href, cookie: document.cookie, fuso: Intl.DateTimeFormat().resolvedOptions().timeZone,
  idioma: navigator.language, agente: navigator.userAgent, largura: innerWidth, altura: innerHeight };
</script>`;

function sorteioFixo() {
  let estado = 348;
  return () => {
    estado = (estado * 1103515245 + 12345) % 2147483648;
    return estado / 2147483648;
  };
}

const etapa = texto => console.error(`[${new Date().toISOString()}] ${texto}`);
const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

async function esperarQue(condicao, prazo) {
  const fim = Date.now() + prazo;
  while (Date.now() < fim) {
    if (await condicao()) return true;
    await esperar(INTERVALO_DE_ESPERA_EM_MS);
  }
  return false;
}

function janelaQueAnota(chamadas) {
  const anotar = (canal, dado) => chamadas.push(canal === 'farm:log' ? { canal, perfil: dado.profileId, tipo: dado.type, fala: dado.msg } : { canal, ...dado });
  return { isDestroyed: () => false, webContents: { send: anotar } };
}

async function lancarSemJanela(original, pasta, opcoes) {
  for (let tentativa = 1; ; tentativa++) {
    try {
      return await original(pasta, { ...opcoes, headless: true, slowMo: 0, timeout: 30000 });
    } catch (erro) {
      if (tentativa === 3) throw erro;
      console.error(`lançamento ${tentativa} do Chromium falhou, de novo: ${erro.message.split('\n')[0]}`);
    }
  }
}

function lancamentoQueAnota(chromium, palco) {
  const original = chromium.launchPersistentContext.bind(chromium);
  chromium.launchPersistentContext = async (pasta, opcoes) => {
    palco.lancamentos.push({ pasta: path.relative(DADOS, pasta), ...opcoes });
    const contexto = await lancarSemJanela(original, pasta, opcoes);
    etapa('Chromium aberto');
    await contexto.route('**/*', rota => rota.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pagina(palco.emailNaPagina) }));
    return contexto;
  };
}

function servirNaJanela(id, palco) {
  const sessao = session.fromPartition(`persist:farm_${id}`, { cache: true });
  sessao.protocol.handle('https', () => new Response(pagina(palco.emailNaPagina), { headers: { 'content-type': 'text/html; charset=utf-8' } }));
}

function novoPerfil(palco, id, extras) {
  const perfil = { ...BASE, id, ...extras };
  for (const campo of Object.keys(extras)) if (extras[campo] === undefined) delete perfil[campo];
  palco.servico.profiles.push(perfil);
  return perfil;
}

const estadoDoServico = servico => ({
  contextos: [...servico.playwrightContexts.keys()],
  janelas: [...servico.profileWindows.keys()],
  emUso: [...servico.activeRunProfiles],
  abrindo: [...servico.launchingProfiles],
});

const doPerfil = (servico, id) => {
  const { status, email, browser } = servico.profiles.find(perfil => perfil.id === id);
  return { status, email, browser };
};

async function oQueAPaginaVe(contexto) {
  const aberta = contexto.pages()[0];
  await aberta.waitForFunction(() => window.provaDoLogin, null, { timeout: 30000 });
  return aberta.evaluate(() => window.provaDoLogin);
}

async function fecharOContexto(palco, id) {
  const contexto = palco.servico.playwrightContexts.get(id);
  await contexto.close();
  await esperarQue(() => !palco.servico.activeRunProfiles.has(id), 5000);
}

async function abrirNoNavegador(palco, id) {
  const resultado = await palco.servico.openLoginBrowser(id, 'youtube');
  if (!resultado.success) return { resultado };
  const contexto = palco.servico.playwrightContexts.get(id);
  return { resultado, naPagina: await oQueAPaginaVe(contexto), estado: estadoDoServico(palco.servico) };
}

async function sessaoQueFica(palco) {
  const id = 'perfil_sessao';
  novoPerfil(palco, id, { browser: 'chrome' });
  const primeira = await abrirNoNavegador(palco, id);
  await palco.servico.playwrightContexts.get(id).pages()[0].evaluate(cookie => { document.cookie = `${cookie}; max-age=86400; path=/; Secure`; }, COOKIE_DA_PROVA);
  await fecharOContexto(palco, id);
  const depoisDeFechar = { perfil: doPerfil(palco.servico, id), estado: estadoDoServico(palco.servico) };
  const segunda = await abrirNoNavegador(palco, id);
  await fecharOContexto(palco, id);
  return { primeira, depoisDeFechar, segunda, cookieFicou: segunda.naPagina.cookie.includes(COOKIE_DA_PROVA) };
}

async function travaDeixadaNaPasta(palco) {
  const id = 'perfil_trava';
  novoPerfil(palco, id, { browser: 'chrome' });
  const pasta = path.join(DADOS, 'userData', 'farm_profiles', id);
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, 'SingletonLock'), 'trava antiga');
  const aberto = await abrirNoNavegador(palco, id);
  const travaAntiga = fs.existsSync(path.join(pasta, 'SingletonLock')) && fs.readFileSync(path.join(pasta, 'SingletonLock'), 'utf8') === 'trava antiga';
  await fecharOContexto(palco, id);
  return { ...aberto, travaAntigaFicou: travaAntiga };
}

async function perfilSemNavegador(palco) {
  const id = 'perfil_padrao';
  novoPerfil(palco, id, { browser: undefined });
  const aberto = await abrirNoNavegador(palco, id);
  await fecharOContexto(palco, id);
  return aberto;
}

async function esperarOEmail(palco, id) {
  const achou = await esperarQue(() => doPerfil(palco.servico, id).email === EMAIL_DA_PAGINA, ESPERA_DO_EMAIL_EM_MS);
  return { achou, perfil: doPerfil(palco.servico, id) };
}

async function emailNoNavegadorEOutroPerfilRecusado(palco) {
  const id = 'perfil_email';
  novoPerfil(palco, id, { browser: 'chrome' });
  novoPerfil(palco, 'perfil_recusado', { browser: 'chrome' });
  palco.emailNaPagina = true;
  const aberto = await abrirNoNavegador(palco, id);
  const email = await esperarOEmail(palco, id);
  const outroPerfil = await palco.servico.openLoginBrowser('perfil_recusado', 'youtube');
  const deNovo = await palco.servico.openLoginBrowser(id, 'youtube');
  await fecharOContexto(palco, id);
  palco.emailNaPagina = false;
  return { ...aberto, email, outroPerfil, deNovo };
}

async function abrirNaJanela(palco, id, extras, plataforma) {
  novoPerfil(palco, id, extras);
  servirNaJanela(id, palco);
  palco.emailNaPagina = true;
  const resultado = await palco.servico.openLoginBrowser(id, plataforma);
  const janela = palco.servico.profileWindows.get(id);
  const visto = { resultado, titulo: janela.getTitle(), tamanho: janela.getSize(), estado: estadoDoServico(palco.servico) };
  const email = await esperarOEmail(palco, id);
  const naPagina = await janela.webContents.executeJavaScript('({ ...window.provaDoLogin, fuso: undefined })');
  const fechada = new Promise(resolver => janela.once('closed', resolver));
  janela.close();
  await fechada;
  palco.emailNaPagina = false;
  return { ...visto, naPagina, email, depoisDeFechar: { perfil: doPerfil(palco.servico, id), estado: estadoDoServico(palco.servico) } };
}

const CASOS_DA_JANELA = [
  ['navegador escolhido sem executável (brave) abre a janela do Electron', 'perfil_brave', { browser: 'brave' }, 'tiktok'],
  ['firefox sem executável abre a janela do Electron', 'perfil_firefox', { browser: 'firefox' }, 'instagram'],
  ['navegador fora da tabela (aloha) abre a janela do Electron', 'perfil_aloha', { browser: 'aloha', email: 'antigo@exemplo.test' }, 'twitter'],
];

async function casosDaJanela(palco) {
  const resultado = {};
  for (const [nome, id, extras, plataforma] of CASOS_DA_JANELA) {
    etapa(`janela: ${nome}`);
    resultado[nome] = await abrirNaJanela(palco, id, extras, plataforma);
  }
  return resultado;
}

const CASOS_DO_NAVEGADOR = [
  ['perfil Chrome: abrir, guardar um cookie, fechar e abrir de novo', sessaoQueFica],
  ['trava SingletonLock deixada na pasta do perfil', travaDeixadaNaPasta],
  ['perfil sem navegador escolhido', perfilSemNavegador],
  ['e-mail na página, outro perfil recusado e pedido de novo com o login aberto', emailNoNavegadorEOutroPerfilRecusado],
];

async function casosDoNavegador(palco) {
  const resultado = {};
  for (const [nome, caso] of CASOS_DO_NAVEGADOR) {
    etapa(`navegador: ${nome}`);
    resultado[nome] = await caso(palco);
  }
  return resultado;
}

function semCaminhos(valor) {
  const texto = JSON.stringify(valor).split(JSON.stringify(CHROMIUM).slice(1, -1)).join('<chromium>').split(JSON.stringify(DADOS).slice(1, -1)).join('<dados>');
  return JSON.parse(texto);
}

const EXECUTAVEIS = { getChromeExecutablePath: CHROMIUM, getBraveExecutablePath: null, getVivaldiExecutablePath: null, getFirefoxExecutablePath: null };

function montarOServico(chamadas) {
  const Servico = require(SERVICO);
  const servico = new Servico(janelaQueAnota(chamadas));
  for (const [metodo, caminho] of Object.entries(EXECUTAVEIS)) servico[metodo] = () => caminho;
  servico.profiles = [];
  return servico;
}

async function conduzir() {
  Math.random = sorteioFixo();
  const chamadas = [];
  const palco = { lancamentos: [], emailNaPagina: false, servico: montarOServico(chamadas) };
  lancamentoQueAnota(require(require.resolve('playwright', { paths: [path.dirname(SERVICO)] })).chromium, palco);
  const resultado = { navegador: await casosDoNavegador(palco), janela: await casosDaJanela(palco) };
  resultado.lancamentos = palco.lancamentos;
  resultado.chamadas = chamadas;
  fs.writeFileSync(SAIDA, JSON.stringify(semCaminhos(resultado), null, 2));
}

app.whenReady()
  .then(conduzir)
  .then(() => app.exit(0), erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    app.exit(1);
  });
