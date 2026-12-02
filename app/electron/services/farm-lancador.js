'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { ehCelular } = require('./farm-perfil');
const { parseProxy } = require('./farm-rede');
const { SCRIPT_FURTIVO } = require('./farm-scripts-da-pagina');

const METODO_DO_EXECUTAVEL = {
  chrome: 'getChromeExecutablePath',
  brave: 'getBraveExecutablePath',
  vivaldi: 'getVivaldiExecutablePath',
  firefox: 'getFirefoxExecutablePath',
};
const TENTATIVAS = 3;
const PAUSA_DO_RECOMECO_EM_MS = { 2: 3000, 3: 3500 };
const ARGUMENTOS_FIXOS = [
  '--no-first-run',
  '--no-default-browser-check',
  '--force-webrtc-ip-handling-policy=default_public_interface_only',
  '--lang=en-US',
];
const ARGUMENTOS_SEM_GPU = ['--disable-gpu', '--disable-software-rasterizer'];
const ARGUMENTOS_DO_TLS_ABERTO = ['--ssl-version-min=tls1.2'];

const metodoDoExecutavel = nome => (typeof nome === 'string' && Object.hasOwn(METODO_DO_EXECUTAVEL, nome) ? METODO_DO_EXECUTAVEL[nome] : null);

const lancadorDoPlaywright = nome => require('playwright')[nome === 'firefox' ? 'firefox' : 'chromium'];

function escolherNavegador(farm, perfil) {
  const nome = perfil.browser || 'chrome';
  const metodo = metodoDoExecutavel(nome);
  return { nome, executavel: metodo ? farm[metodo]() : null, lancador: lancadorDoPlaywright(nome) };
}

const pastaDoPerfil = perfilId => path.join(app.getPath('userData'), 'farm_profiles', perfilId);

function novoLancamento(farm, perfil, navegador, mensagens) {
  return { farm, perfil, navegador, mensagens, pasta: pastaDoPerfil(perfil.id) };
}

function removerTravas(pasta) {
  if (!fs.existsSync(pasta)) return;
  try {
    for (const arquivo of fs.readdirSync(pasta)) {
      if (arquivo.startsWith('Singleton')) fs.unlinkSync(path.join(pasta, arquivo));
    }
  } catch {}
}

function apagarAPasta(pasta) {
  try {
    fs.rmSync(pasta, { recursive: true, force: true });
  } catch {}
}

async function prepararAPasta(lancamento, tentativa) {
  const { farm, perfil, pasta, mensagens } = lancamento;
  removerTravas(pasta);
  const pausa = PAUSA_DO_RECOMECO_EM_MS[tentativa];
  if (!pausa) return;
  farm._log(perfil.id, mensagens.recomeco[tentativa], 'warn');
  apagarAPasta(pasta);
  await farm._sleep(pausa);
}

const valorOuPadrao = (valor, padrao) => (valor === 'optimal' ? padrao : valor || padrao);

const pedeGeoOtimo = perfil => perfil.timezone === 'optimal' || perfil.locale === 'optimal';

function geografiaPadrao(perfil) {
  return {
    timezone: valorOuPadrao(perfil.timezone, 'UTC'),
    locale: valorOuPadrao(perfil.locale, 'en-US'),
    latitude: perfil.latitude ?? 0,
    longitude: perfil.longitude ?? 0,
  };
}

function geografiaDaConsulta(perfil, geo, padrao) {
  return {
    timezone: perfil.timezone === 'optimal' ? geo.timezone : padrao.timezone,
    locale: perfil.locale === 'optimal' ? geo.locale : padrao.locale,
    latitude: geo.lat,
    longitude: geo.lng,
  };
}

async function geografiaDoPerfil(lancamento) {
  const { farm, perfil, mensagens } = lancamento;
  const padrao = geografiaPadrao(perfil);
  if (!pedeGeoOtimo(perfil)) return padrao;
  farm._log(perfil.id, mensagens.buscaGeo, 'info');
  const geo = await farm.getOptimalGeoDetails(perfil);
  if (!geo) return padrao;
  const geografia = geografiaDaConsulta(perfil, geo, padrao);
  farm._log(perfil.id, `Geo-Sync: TZ=${geografia.timezone} Locale=${geografia.locale} Country=${geo.country}`, 'success');
  return geografia;
}

const ehPerfilDeCelular = perfil => ehCelular(perfil.platform || 'windows');

const descricaoDoTamanho = tamanho => (tamanho.maximized ? 'Maximized' : `${tamanho.width}x${tamanho.height}`);

const descricaoDoLancamento = (perfil, tamanho) => `[Launch] Platform=${perfil.platform || 'windows'} Mode=${perfil.windowMode || 'default'} Size=${descricaoDoTamanho(tamanho)}`;

function argumentosDoNavegador(perfil, tamanho) {
  return [
    ...ARGUMENTOS_FIXOS,
    tamanho.maximized ? '--start-maximized' : `--window-size=${tamanho.width},${tamanho.height}`,
    ...(perfil.hardwareAcceleration === 'disable' ? ARGUMENTOS_SEM_GPU : []),
    ...(perfil.disableTlsFeatures === 'open' ? ARGUMENTOS_DO_TLS_ABERTO : []),
  ];
}

const credenciaisDoProxy = proxy => (proxy.username ? { username: proxy.username, password: proxy.password } : {});

const proxyDoPlaywright = proxy => (proxy ? { server: proxy.proxyRules, ...credenciaisDoProxy(proxy) } : undefined);

const viewportDoPerfil = (perfil, tamanho) => (tamanho.maximized && !ehPerfilDeCelular(perfil) ? null : { width: tamanho.width, height: tamanho.height });

function opcoesDoLancamento({ perfil, navegador }, { tamanho, geografia, proxy }) {
  return {
    executablePath: navegador.executavel,
    headless: false,
    slowMo: 400,
    viewport: viewportDoPerfil(perfil, tamanho),
    userAgent: perfil.ua,
    proxy,
    timezoneId: geografia.timezone,
    locale: geografia.locale,
    geolocation: { latitude: geografia.latitude, longitude: geografia.longitude, accuracy: 1 },
    permissions: ['geolocation'],
    args: argumentosDoNavegador(perfil, tamanho),
    ignoreDefaultArgs: ['--enable-automation'],
  };
}

function lancarONavegador(lancamento, geografia) {
  const { farm, perfil, navegador, pasta, mensagens } = lancamento;
  const tamanho = farm._getProfileWindowSize(perfil);
  farm._log(perfil.id, descricaoDoLancamento(perfil, tamanho), 'info');
  const proxy = proxyDoPlaywright(parseProxy(perfil.proxy));
  farm._log(perfil.id, mensagens.iniciando(navegador.nome.toUpperCase()), 'info');
  return navegador.lancador.launchPersistentContext(pasta, opcoesDoLancamento(lancamento, { tamanho, geografia, proxy }));
}

async function injetarOsScriptsDeInicio(farm, perfil, contexto) {
  await contexto.addInitScript(farm.getStealthSpoofScript(perfil)).catch(() => {});
  await contexto.addInitScript(SCRIPT_FURTIVO).catch(() => {});
}

async function tentarTresVezes(farm, perfilId, tentar) {
  let ultimoErro = null;
  for (let tentativa = 1; tentativa <= TENTATIVAS; tentativa++) {
    try {
      return { valor: await tentar(tentativa), ultimoErro };
    } catch (erro) {
      ultimoErro = erro;
      farm._log(perfilId, `Attempt ${tentativa}/${TENTATIVAS} failed: ${erro.message}`, 'warn');
    }
  }
  return { valor: null, ultimoErro };
}

module.exports = { escolherNavegador, novoLancamento, prepararAPasta, geografiaDoPerfil, lancarONavegador, injetarOsScriptsDeInicio, tentarTresVezes };
