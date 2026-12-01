'use strict';

const fs = require('fs');
const path = require('path');
const { app, session } = require('electron');
const { Bancada, ALVO_DA_CHECAGEM } = require('./proxy-de-teste');

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const SERVICO = argumento('servico');
const SAIDA = argumento('saida');
const CHROMIUM = argumento('chromium');
const DADOS = argumento('dados');
const CREDENCIAL = 'prova:teste';

app.setPath('userData', path.join(DADOS, 'userData'));
app.setPath('documents', path.join(DADOS, 'documentos'));
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE 127.0.0.1');
app.on('window-all-closed', () => {});

const geo = dados => JSON.stringify(dados);

const COMPORTAMENTOS = {
  livre: { checagem: 204, geo: geo({ status: 'success', countryCode: 'FR', timezone: 'Europe/Paris', lat: 48.86, lon: 2.35 }) },
  comSenha: { exige: CREDENCIAL, checagem: 204, geo: geo({ status: 'success', countryCode: 'DE', timezone: 'Europe/Berlin', lat: 52.52, lon: 13.4 }) },
  socks: { socks: true, checagem: 204, geo: geo({ status: 'success', countryCode: 'gb', timezone: 'Europe/London', lat: 51.51, lon: -0.13 }) },
  erro500: { checagem: 500, geo: geo({ status: 'fail', message: 'reserved range' }) },
  erro404: { checagem: 404, geo: 'isto não é json' },
  redirecionado: { checagem: 302, geo: geo({ status: 'success' }) },
  camposVazios: { checagem: 204, geo: geo({ status: 'success', countryCode: 'ZZ', timezone: '', lat: '', lon: '' }) },
  recusaOTunel: { recusaOTunel: true, geo: geo(null) },
  mudo: { mudo: true },
  semNinguem: { semNinguem: true },
};

const CHECAGENS = [
  ['sem proxy', ''],
  ['só espaços', '   '],
  ['host:porta', '127.0.0.1:{livre}'],
  ['host:porta com espaços e quebra de linha', '  127.0.0.1:{livre}\n'],
  ['HTTP:// em maiúsculas', 'HTTP://127.0.0.1:{livre}'],
  ['host:porta:usuário:senha', `127.0.0.1:{comSenha}:${CREDENCIAL}`],
  ['usuário:senha@host:porta', `${CREDENCIAL}@127.0.0.1:{comSenha}`],
  ['http://usuário:senha@host:porta', `http://${CREDENCIAL}@127.0.0.1:{comSenha}`],
  ['proxy com senha sem credencial', '127.0.0.1:{comSenha}'],
  ['socks5://host:porta', 'socks5://127.0.0.1:{socks}'],
  ['resposta 500', '127.0.0.1:{erro500}'],
  ['resposta 404', '127.0.0.1:{erro404}'],
  ['resposta 302', '127.0.0.1:{redirecionado}'],
  ['proxy recusa o túnel', '127.0.0.1:{recusaOTunel}'],
  ['proxy que não responde (5 s)', '127.0.0.1:{mudo}'],
  ['porta sem ninguém', '127.0.0.1:{semNinguem}'],
  ['três partes (o texto inteiro vira host)', '127.0.0.1:{livre}:sobra'],
];

const CONSULTAS_DO_GEO = [
  ['host:porta (FR)', '127.0.0.1:{livre}'],
  ['host:porta:usuário:senha (DE)', `127.0.0.1:{comSenha}:${CREDENCIAL}`],
  ['usuário:senha@host:porta (DE)', `${CREDENCIAL}@127.0.0.1:{comSenha}`],
  ['socks5 (gb em minúsculas)', 'socks5://127.0.0.1:{socks}'],
  ['status fail', '127.0.0.1:{erro500}'],
  ['corpo que não é JSON', '127.0.0.1:{erro404}'],
  ['só o status', '127.0.0.1:{redirecionado}'],
  ['fuso, latitude e longitude vazios, país desconhecido', '127.0.0.1:{camposVazios}'],
  ['corpo null', '127.0.0.1:{recusaOTunel}'],
  ['proxy que não responde (3 s)', '127.0.0.1:{mudo}'],
  ['porta sem ninguém', '127.0.0.1:{semNinguem}'],
];

const LOGINS = [
  ['fuso e idioma optimal pelo proxy sem senha', '127.0.0.1:{livre}', 'optimal', 'optimal'],
  ['fuso e idioma optimal pelo proxy com senha', `${CREDENCIAL}@127.0.0.1:{comSenha}`, 'optimal', 'optimal'],
  ['fuso optimal pelo socks5, idioma fixo', 'socks5://127.0.0.1:{socks}', 'optimal', 'pt-BR'],
  ['optimal com o proxy que não responde', '127.0.0.1:{mudo}', 'optimal', 'optimal'],
  ['fuso e idioma fixos, sem consulta', '127.0.0.1:{livre}', 'America/New_York', 'en-GB'],
];

const BASE = {
  browser: 'chrome',
  platform: 'windows',
  latitude: 1,
  longitude: 2,
  windowMode: 'normal',
  screenResolution: '1280x720',
  cpuCores: '8',
  ramSize: '8',
  canvasNoiseSeed: 7,
  webglNoiseSeed: 9,
  audioNoiseSeed: 0.00003,
  ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
};

const PAGINA = `<!doctype html><meta charset="utf-8"><title>Prova da rede</title><script>
(async function () {
  const posicao = await new Promise((resolve) => navigator.geolocation.getCurrentPosition(
    p => resolve([p.coords.latitude, p.coords.longitude]), e => resolve('erro ' + e.code), { timeout: 5000 }));
  window.provaDaRede = { fusoHorario: Intl.DateTimeFormat().resolvedOptions().timeZone, idioma: navigator.language,
    idiomas: navigator.languages, horaLocal: new Date(0).toString(), posicao };
})();
</script>`;

function sorteioFixo() {
  let estado = 333;
  return () => {
    estado = (estado * 1103515245 + 12345) % 2147483648;
    return estado / 2147483648;
  };
}

const etapa = texto => console.error(`[${new Date().toISOString()}] ${texto}`);

const resultadoOuErro = promessa => promessa.then(resposta => ({ resposta }), erro => ({ rejeitou: `${erro.name}: ${erro.message}` }));

const comPortas = (texto, portas) => texto.replace(/\{(\w+)\}/g, (_, nome) => portas[nome]);
const semPortas = (valor, portas) => {
  let texto = JSON.stringify(valor);
  for (const [nome, porta] of Object.entries(portas)) texto = texto.split(`127.0.0.1:${porta}`).join(`127.0.0.1:<${nome}>`);
  return JSON.parse(texto);
};

function aceitarOCertificadoDaProva(id) {
  session.fromPartition(`persist:farm_${id}`).setCertificateVerifyProc((pedido, responder) => responder(pedido.hostname === ALVO_DA_CHECAGEM ? 0 : -2));
}

function janelaQueAnota(logs) {
  return { isDestroyed: () => false, webContents: { send: (canal, dado) => { if (canal === 'farm:log') logs.push(`[${dado.profileId}] ${dado.type}: ${dado.msg}`); } } };
}

async function lancarComNovaTentativa(original, pasta, opcoes) {
  for (let tentativa = 1; ; tentativa++) {
    try {
      return await original(pasta, { ...opcoes, headless: true, slowMo: 0, timeout: 30000 });
    } catch (erro) {
      if (tentativa === 3) throw erro;
      console.error(`lançamento ${tentativa} do Chromium falhou, de novo: ${erro.message.split('\n')[0]}`);
    }
  }
}

function lancamentoQueAnota(chromium, lancamentos) {
  const original = chromium.launchPersistentContext.bind(chromium);
  chromium.launchPersistentContext = async (pasta, opcoes) => {
    const { proxy, timezoneId, locale, geolocation, userAgent } = opcoes;
    lancamentos.push({ proxy, timezoneId, locale, geolocation, userAgent });
    const contexto = await lancarComNovaTentativa(original, pasta, opcoes);
    etapa('Chromium aberto');
    await contexto.route('**/*', rota => rota.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGINA }));
    return contexto;
  };
}

async function checar({ servico, bancada, portas }) {
  const resultado = { 'perfil inexistente': { ...(await resultadoOuErro(servico.checkProxy('nao_existe'))), pedidos: bancada.retirarPedidos() } };
  for (const [indice, [nome, proxy]] of CHECAGENS.entries()) {
    const id = `checagem_${indice}`;
    servico.profiles.push({ ...BASE, id, name: nome, proxy: comPortas(proxy, portas) });
    aceitarOCertificadoDaProva(id);
    const inicio = Date.now();
    const visto = await resultadoOuErro(servico.checkProxy(id));
    resultado[nome] = { ...visto, pedidos: bancada.retirarPedidos(), demorouMaisDe4s: Date.now() - inicio > 4000 };
  }
  return resultado;
}

async function consultarOGeo({ servico, bancada, portas }) {
  const resultado = {};
  for (const [indice, [nome, proxy]] of CONSULTAS_DO_GEO.entries()) {
    const perfil = { ...BASE, id: `geo_${indice}`, proxy: comPortas(proxy, portas) };
    const visto = await resultadoOuErro(servico.getOptimalGeoDetails(perfil));
    resultado[nome] = { ...visto, pedidos: bancada.retirarPedidos() };
  }
  return resultado;
}

async function oQueOLoginEntrega({ servico, bancada, portas, lancamentos, logs }) {
  const resultado = {};
  for (const [indice, [nome, proxy, timezone, locale]] of LOGINS.entries()) {
    const id = `login_${indice}`;
    servico.profiles.push({ ...BASE, id, name: nome, proxy: comPortas(proxy, portas), timezone, locale });
    etapa(`login ${nome}: abrir`);
    const aberto = await servico.openLoginBrowser(id, 'youtube');
    if (!aberto.success) throw new Error(`${nome}: ${aberto.error}`);
    const contexto = servico.playwrightContexts.get(id);
    const pagina = contexto.pages()[0];
    etapa(`login ${nome}: esperar a página`);
    await pagina.waitForFunction(() => window.provaDaRede, null, { timeout: 30000 });
    const naPagina = await pagina.evaluate(() => window.provaDaRede);
    etapa(`login ${nome}: fechar`);
    await contexto.close();
    resultado[nome] = { lancamento: lancamentos.shift(), naPagina, pedidosAoGeo: bancada.retirarPedidos().filter(feito => feito.pedido.includes('ip-api.com')), log: logs.splice(0).filter(linha => linha.startsWith(`[${id}]`)) };
  }
  return resultado;
}

const FASES = { checagens: checar, geo: consultarOGeo, login: oQueOLoginEntrega };
const FASES_PEDIDAS = (argumento('fases') || Object.keys(FASES).join(',')).split(',');

async function conduzir() {
  Math.random = sorteioFixo();
  const selfsigned = require(require.resolve('selfsigned', { paths: [path.dirname(SERVICO)] }));
  const pem = await selfsigned.generate([{ name: 'commonName', value: ALVO_DA_CHECAGEM }], { keySize: 2048, algorithm: 'sha256' });
  const bancada = new Bancada({ key: pem.private, cert: pem.cert });
  const lancamentos = [];
  const logs = [];
  try {
    const portas = await bancada.subir(COMPORTAMENTOS);
    lancamentoQueAnota(require(require.resolve('playwright', { paths: [path.dirname(SERVICO)] })).chromium, lancamentos);
    const Servico = require(SERVICO);
    const servico = new Servico(janelaQueAnota(logs));
    servico.getChromeExecutablePath = () => CHROMIUM;
    servico.profiles = [];
    const palco = { servico, bancada, portas, lancamentos, logs };
    const resultado = {};
    for (const fase of FASES_PEDIDAS) resultado[fase] = await FASES[fase](palco);
    fs.writeFileSync(SAIDA, JSON.stringify(semPortas(resultado, portas), null, 2));
  } finally {
    bancada.fechar();
  }
}

app.whenReady()
  .then(conduzir)
  .then(() => app.exit(0), erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    app.exit(1);
  });
