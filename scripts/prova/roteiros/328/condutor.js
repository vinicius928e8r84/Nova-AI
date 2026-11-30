'use strict';

const crypto = require('crypto');
const fs = require('fs');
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

app.setPath('userData', path.join(DADOS, 'userData'));
app.setPath('documents', path.join(DADOS, 'documentos'));
app.on('window-all-closed', () => {});

function sorteioFixo() {
  let estado = 328;
  return () => {
    estado = (estado * 1103515245 + 12345) % 2147483648;
    return estado / 2147483648;
  };
}

const BASE = {
  browser: 'chrome',
  timezone: 'UTC',
  locale: 'en-US',
  latitude: 0,
  longitude: 0,
  windowMode: 'normal',
  screenResolution: '1280x720',
  canvasNoiseSeed: 7,
  webglNoiseSeed: 9,
  audioNoiseSeed: 0.00003,
  virtualCamId: 'cam_prova',
  virtualCamLabel: 'Prova Cam "1"',
  virtualMicId: 'mic_prova',
  virtualMicLabel: 'Prova Mic',
  virtualSpeakerLabel: 'Prova Speakers',
};

const PERFIS = [
  { ...BASE, id: 'prova_android', name: 'Android', platform: 'android', cpuCores: '8', ramSize: '4', doNotTrack: 'enable',
    ua: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36' },
  { ...BASE, id: 'prova_windows', name: 'Windows', platform: 'windows', cpuCores: '12', ramSize: '16', webgpuMode: 'disabled', doNotTrack: 'disable',
    webglVendor: 'Google Inc. (NVIDIA)', webglRenderer: 'NVIDIA GeForce RTX 3060',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36' },
  { ...BASE, id: 'prova_mac', name: 'Mac', platform: 'mac', cpuCores: 'Auto', ramSize: 'Auto', speechVoicesNoise: false, portScanProtection: 'disable',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36' },
];

const WEBGL_POR_SOFTWARE = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

const PAGINA = fs.readFileSync(path.join(__dirname, 'pagina.html'), 'utf8');

function forcarSemJanelaEPaginaLocal(chromium, visitas) {
  const original = chromium.launchPersistentContext.bind(chromium);
  chromium.launchPersistentContext = async (pasta, opcoes) => {
    const contexto = await original(pasta, { ...opcoes, headless: true, slowMo: 0, args: [...(opcoes.args || []), ...WEBGL_POR_SOFTWARE] });
    await contexto.route('**/*', rota => {
      visitas.push(rota.request().url());
      return rota.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGINA });
    });
    return contexto;
  };
}

async function oQueAPaginaVe(servico, perfil) {
  const aberto = await servico.openLoginBrowser(perfil.id, 'youtube');
  if (!aberto.success) throw new Error(`${perfil.id}: ${aberto.error}`);
  const contexto = servico.playwrightContexts.get(perfil.id);
  const pagina = contexto.pages()[0];
  await pagina.waitForFunction(() => window.provaDoDisfarce, null, { timeout: 30000 });
  const visto = await pagina.evaluate(() => window.provaDoDisfarce);
  await contexto.close();
  return visto;
}

async function conduzir() {
  Math.random = sorteioFixo();
  let bytesSorteados = 0;
  crypto.randomBytes = tamanho => Buffer.alloc(tamanho, ++bytesSorteados);
  const visitas = [];
  forcarSemJanelaEPaginaLocal(require(require.resolve('playwright', { paths: [path.dirname(SERVICO)] })).chromium, visitas);
  const Servico = require(SERVICO);
  const servico = new Servico(null);
  servico.getChromeExecutablePath = () => CHROMIUM;
  servico.profiles = JSON.parse(JSON.stringify(PERFIS));
  const resultado = { perfis: {}, perfisDepois: null, visitas };
  for (const perfil of servico.profiles) resultado.perfis[perfil.id] = await oQueAPaginaVe(servico, perfil);
  resultado.perfisDepois = servico.profiles;
  fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
}

app.whenReady()
  .then(conduzir)
  .then(() => app.exit(0), erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    app.exit(1);
  });
