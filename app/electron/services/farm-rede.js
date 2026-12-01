'use strict';

const { session, net } = require('electron');
const { idiomaDoPais } = require('./farm-perfil');

const COM_PROTOCOLO = /^([a-zA-Z0-9]+):\/\/(.*)$/;
const ENDERECO_DA_CHECAGEM = 'https://clients3.google.com/generate_204';
const ENDERECO_DO_GEO = 'http://ip-api.com/json';
const ESPERA_DA_CHECAGEM_EM_MS = 5000;
const ESPERA_DO_GEO_EM_MS = 3000;

function separarProtocolo(texto) {
  const achado = texto.match(COM_PROTOCOLO);
  if (!achado) return { protocol: 'http', resto: texto };
  return { protocol: achado[1].toLowerCase(), resto: achado[2] };
}

function lerComArroba(texto) {
  const [credenciais, endereco] = texto.split('@');
  const [username, password] = credenciais.split(':');
  const [host, port] = endereco.split(':');
  return { host, port: port || '', username, password: password || '' };
}

function lerSemArroba(texto) {
  const partes = texto.split(':');
  if (partes.length === 4) {
    const [host, port, username, password] = partes;
    return { host, port, username, password };
  }
  if (partes.length === 2) return { host: partes[0], port: partes[1], username: '', password: '' };
  return { host: texto, port: '', username: '', password: '' };
}

function parseProxy(proxyStr) {
  if (!proxyStr) return null;
  const str = proxyStr.trim();
  if (!str) return null;

  const { protocol, resto } = separarProtocolo(str);
  const { host, port, username, password } = resto.includes('@') ? lerComArroba(resto) : lerSemArroba(resto);
  return { protocol, host, port, username, password, proxyRules: `${protocol}://${host}${port ? ':' + port : ''}` };
}

function responderAoLoginDoProxy(ses, { username, password }) {
  if (!username) return;
  ses.on('login', (event, details, authInfo, callback) => {
    if (authInfo.isProxy) {
      event.preventDefault();
      callback(username, password);
    }
  });
}

function responderAoLoginDaRequisicao(req, credenciais) {
  if (!credenciais || !credenciais.username) return;
  req.on('login', (authInfo, callback) => {
    if (authInfo.isProxy) callback(credenciais.username, credenciais.password);
  });
}

function resultadoDaChecagem(statusCode) {
  if (statusCode >= 200 && statusCode < 400) return { ok: true };
  return { ok: false, error: `Bad status code: ${statusCode}` };
}

function pedirAChecagem(ses, parsed) {
  return new Promise((resolve) => {
    const req = net.request({ method: 'GET', url: ENDERECO_DA_CHECAGEM, session: ses, redirect: 'follow' });
    let prazo = null;
    const concluir = (resultado) => {
      clearTimeout(prazo);
      resolve(resultado);
    };
    responderAoLoginDaRequisicao(req, parsed);
    req.on('response', (res) => {
      res.on('data', () => {});
      concluir(resultadoDaChecagem(res.statusCode));
    });
    req.on('error', (err) => concluir({ ok: false, error: err.message || 'Connection failed' }));
    req.end();
    prazo = setTimeout(() => {
      req.abort();
      resolve({ ok: false, error: 'Connection timeout' });
    }, ESPERA_DA_CHECAGEM_EM_MS);
  });
}

async function verificarProxy(perfil) {
  if (!perfil) return { ok: false, error: 'Not found' };
  if (!perfil.proxy || !perfil.proxy.trim()) return { ok: false, error: 'No proxy configured' };
  try {
    const ses = session.fromPartition(`persist:farm_${perfil.id}`);
    ses.removeAllListeners('login');
    const parsed = parseProxy(perfil.proxy);
    if (!parsed) return { ok: false, error: 'Invalid proxy format' };

    await ses.setProxy({ proxyRules: parsed.proxyRules });
    return pedirAChecagem(ses, parsed);
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function apontarOGeoParaOProxy(ses, parsed) {
  try {
    await ses.setProxy({ proxyRules: parsed.proxyRules });
  } catch (e) {}
}

function detalhesDoGeo(corpo) {
  try {
    const data = JSON.parse(corpo);
    if (data && data.status === 'success') {
      return {
        timezone: data.timezone || 'UTC',
        lat: data.lat || 0,
        lng: data.lon || 0,
        country: data.countryCode || 'US',
        locale: idiomaDoPais(data.countryCode),
      };
    }
  } catch (e) {}
  return null;
}

function pedirOGeo(ses, parsed) {
  return new Promise((resolve) => {
    const req = net.request({ method: 'GET', url: ENDERECO_DO_GEO, session: ses });
    responderAoLoginDaRequisicao(req, parsed);
    req.on('response', (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve(detalhesDoGeo(body)));
    });
    req.on('error', () => resolve(null));
    req.end();
    setTimeout(() => resolve(null), ESPERA_DO_GEO_EM_MS);
  });
}

async function consultarGeoOtimo(perfil) {
  const ses = session.fromPartition(`persist:farm_geo_${perfil.id}`);
  const parsed = parseProxy(perfil.proxy);
  if (parsed) await apontarOGeoParaOProxy(ses, parsed);
  return pedirOGeo(ses, parsed);
}

module.exports = { parseProxy, responderAoLoginDoProxy, verificarProxy, consultarGeoOtimo };
