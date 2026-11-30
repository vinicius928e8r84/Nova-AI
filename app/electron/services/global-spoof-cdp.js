'use strict';

const fs = require('fs');
const { conectarAoChrome, prepararPagina, abrirUrlPedida } = require('./global-spoof-abertura');
const { lerPerfisDoArquivo } = require('./global-spoof-perfil');

const INTERVALO_DA_VIGIA_DE_EMAIL = 5000;
const PREFIXO_DO_ID_DO_FARM = 'profile_';
const ALVOS_COM_DISFARCE = new Set(['page', 'iframe']);
const LIBERAR_ALVO = 'Runtime.runIfWaitingForDebugger';
const USER_AGENT_DO_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SCRIPT_DO_EMAIL = `(function() {
  try {
    const isEmail = (str) => {
      if (!str) return false;
      return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$/.test(str.trim());
    };
    let signOutBtn = document.querySelector('a[href*="SignOutOptions"]');
    if (signOutBtn) {
      let label = signOutBtn.getAttribute('aria-label') || '';
      let match = label.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/);
      if (match && isEmail(match[0])) return match[0];
    }
    let dataEmailEl = document.querySelector('[data-email]');
    if (dataEmailEl) {
      let email = dataEmailEl.getAttribute('data-email');
      if (isEmail(email)) return email;
    }
    let emailInput = document.querySelector('input[type="email"], input[name="identifier"], input[id*="email" i], input[name*="email" i]');
    if (emailInput && emailInput.value && isEmail(emailInput.value)) {
      return emailInput.value;
    }
    let profileHeader = document.querySelector('div[aria-label*="@"], div[title*="@"]');
    if (profileHeader) {
      let val = profileHeader.getAttribute('aria-label') || profileHeader.getAttribute('title') || '';
      let match = val.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/);
      if (match && isEmail(match[0])) return match[0];
    }
    let elements = document.querySelectorAll('[class*="profile" i], [class*="user" i], [class*="account" i], [id*="profile" i], [id*="user" i], [id*="account" i], header, nav');
    for (let el of elements) {
      let text = el.innerText || '';
      let match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/);
      if (match && isEmail(match[0])) {
        const email = match[0].toLowerCase();
        if (!email.includes('support') && !email.includes('info') && !email.includes('help') && !email.includes('service') && !email.includes('noreply')) {
          return match[0];
        }
      }
    }
    let bodyText = document.body ? document.body.innerText : '';
    let match = bodyText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/);
    if (match && isEmail(match[0])) {
      const email = match[0].toLowerCase();
      if (!email.includes('support') && !email.includes('info') && !email.includes('help') && !email.includes('service') && !email.includes('noreply')) {
        return match[0];
      }
    }
  } catch(e) {}
  return null;
})()`;

const ehPerfilDoFarm = (id) => Boolean(id) && id.startsWith(PREFIXO_DO_ID_DO_FARM);
const temCredenciais = (proxy) => Boolean(proxy.usuario && proxy.senha);

function emailDaResposta(resposta) {
  const valor = resposta.result?.value;
  if (typeof valor !== 'string') return null;
  return valor.trim() || null;
}

function gravarEmailNoFarm(farm, perfilId, email) {
  const indice = farm.profiles.findIndex((perfil) => perfil.id === perfilId);
  if (indice === -1 || farm.profiles[indice].email === email) return false;
  farm.profiles[indice].email = email;
  farm._saveProfiles();
  console.info(`[GlobalSpoof] Detected email and saved: ${email}`);
  return true;
}

function gravarEmailNoArquivo(arquivo, perfilId, email) {
  const perfis = lerPerfisDoArquivo(arquivo);
  const indice = perfis.findIndex((perfil) => perfil.id === perfilId);
  if (indice === -1 || perfis[indice].email === email) return false;
  perfis[indice].email = email;
  fs.writeFileSync(arquivo, JSON.stringify(perfis, null, 2));
  console.info(`[GlobalSpoof] Detected email and saved directly: ${email}`);
  return true;
}

function gravarEmailDoPerfil(servico, perfil, email) {
  if (servico.browserFarmService) return gravarEmailNoFarm(servico.browserFarmService, perfil.id, email);
  return gravarEmailNoArquivo(perfil.arquivo, perfil.id, email);
}

function avisarAJanela(janela, perfilId, email) {
  if (!janela || janela.isDestroyed()) return;
  janela.webContents.send('farm:profile-update', { profileId: perfilId, email, status: 'idle' });
}

async function lerEmailDaPagina(servico, cliente, perfil) {
  const resposta = await cliente.Runtime.evaluate({ expression: SCRIPT_DO_EMAIL, returnByValue: true });
  const email = emailDaResposta(resposta);
  if (email && gravarEmailDoPerfil(servico, perfil, email)) avisarAJanela(servico.mainWindow, perfil.id, email);
}

function iniciarVigiaDeEmail(servico, cliente, perfil) {
  const vigia = setInterval(async () => {
    if (!servico.isHijacking || !cliente) {
      clearInterval(vigia);
      return;
    }
    try {
      await lerEmailDaPagina(servico, cliente, perfil);
    } catch {
    }
  }, INTERVALO_DA_VIGIA_DE_EMAIL);
  servico.checkEmailInterval = vigia;
}

function pararVigiaDeEmail(servico) {
  if (!servico.checkEmailInterval) return;
  clearInterval(servico.checkEmailInterval);
  servico.checkEmailInterval = null;
}

function fecharCdp(servico) {
  if (!servico.cdpClient) return;
  try {
    servico.cdpClient.close();
  } catch (_) {}
  servico.cdpClient = null;
}

function pararQuandoOChromeDesconectar(servico, cliente) {
  cliente.on('disconnect', () => {
    console.info('[GlobalSpoof] Chrome CDP disconnected. Stopping hijack.');
    servico.stopHijack();
  });
}

const ehDesafioDoProxy = (params) => Boolean(params.authChallenge && params.authChallenge.source === 'Proxy');

function respostaAoDesafio(params, proxy) {
  if (!ehDesafioDoProxy(params)) return { response: 'Default' };
  return { response: 'ProvideCredentials', username: proxy.usuario, password: proxy.senha };
}

function responderAutenticacao(cliente, proxy) {
  return async (params, sessionId) => {
    console.info('[GlobalSpoof] Proxy Auth required for session:', sessionId);
    try {
      await cliente.send('Fetch.continueWithAuth', {
        requestId: params.requestId,
        authChallengeResponse: respostaAoDesafio(params, proxy),
      }, sessionId);
    } catch (erro) {
      console.error('[GlobalSpoof] Fetch.continueWithAuth error:', erro.message);
    }
  };
}

function deixarPedidoSeguir(cliente) {
  return async (params, sessionId) => {
    try {
      await cliente.send('Fetch.continueRequest', { requestId: params.requestId }, sessionId);
    } catch (erro) {
      console.error('[GlobalSpoof] Fetch.continueRequest error:', erro.message);
    }
  };
}

function autenticarProxy(cliente, proxy) {
  console.info('[GlobalSpoof] Setting up proxy auth handlers for credentials:', proxy.usuario);
  cliente.Fetch.authRequired(responderAutenticacao(cliente, proxy));
  cliente.Fetch.requestPaused(deixarPedidoSeguir(cliente));
}

const plataformaDoCelular = (device) => (device.id.includes('iphone') ? 'iPhone' : 'Linux armv8l');

function navegadorDoAparelho({ device, celular }) {
  return {
    userAgent: celular && device.ua ? device.ua : USER_AGENT_DO_DESKTOP,
    plataforma: celular ? plataformaDoCelular(device) : 'Win32',
    versaoDaPlataforma: celular ? '16.0.0' : '10.0.0',
  };
}

async function liberarGeolocalizacao(cliente) {
  try {
    await cliente.Browser.grantPermissions({ permissions: ['geolocation'] });
  } catch (_) {}
}

async function habilitarFetch(cliente, sessionId) {
  try {
    await cliente.send('Fetch.enable', { patterns: [{ requestStage: 'Request' }], handleAuthRequests: true }, sessionId);
  } catch (erro) {
    console.error('[GlobalSpoof] Fetch.enable error:', erro.message);
  }
}

async function sobreporIdentidade(cliente, sessionId, disfarce) {
  const { identidade, navegador, aparelho } = disfarce;
  const { celular } = aparelho;
  await cliente.send('Network.setUserAgentOverride', {
    userAgent: navegador.userAgent,
    acceptLanguage: identidade.acceptLanguage,
    platform: navegador.plataforma,
    userAgentMetadata: {
      architecture: celular ? 'arm' : 'x86',
      bitness: '64',
      mobile: celular,
      model: celular ? 'iPhone' : '',
      platform: navegador.plataforma,
      platformVersion: navegador.versaoDaPlataforma,
    },
  }, sessionId);
  await cliente.send('Emulation.setTimezoneOverride', { timezoneId: identidade.fuso }, sessionId);
  await cliente.send('Emulation.setGeolocationOverride', { latitude: identidade.latitude, longitude: identidade.longitude, accuracy: 15 }, sessionId);
}

async function emularCelular(cliente, sessionId, device) {
  try {
    await cliente.send('Emulation.setDeviceMetricsOverride', {
      width: 0,
      height: 0,
      deviceScaleFactor: device.dpr || 3,
      mobile: true,
      screenOrientation: { angle: 0, type: 'portraitPrimary' },
    }, sessionId);
    await cliente.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 10 }, sessionId);
  } catch (_) {}
}

async function liberarAlvoSemFalhar(cliente, sessionId) {
  try {
    await cliente.send(LIBERAR_ALVO, {}, sessionId);
  } catch (_) {}
}

async function disfarcarAlvo(cliente, alvo, disfarce) {
  const { sessionId, targetInfo, waitingForDebugger } = alvo;
  if (temCredenciais(disfarce.proxy)) await habilitarFetch(cliente, sessionId);
  await cliente.send('Network.enable', {}, sessionId);
  await sobreporIdentidade(cliente, sessionId, disfarce);
  const disfarcada = await prepararPagina(cliente, sessionId, disfarce.script);
  if (targetInfo.type === 'page' && disfarce.aparelho.celular) await emularCelular(cliente, sessionId, disfarce.aparelho.device);
  if (waitingForDebugger) await cliente.send(LIBERAR_ALVO, {}, sessionId);
  if (disfarcada) await abrirUrlPedida(cliente, sessionId, targetInfo, disfarce.urlPedida);
}

async function aoAnexarAlvo(servico, cliente, disfarce, alvo) {
  const { sessionId, targetInfo, waitingForDebugger } = alvo;
  if (!ALVOS_COM_DISFARCE.has(targetInfo.type)) {
    if (waitingForDebugger) await liberarAlvoSemFalhar(cliente, sessionId);
    return;
  }
  servico.activeSessions.add(sessionId);
  try {
    await disfarcarAlvo(cliente, alvo, disfarce);
  } catch (_) {
    if (waitingForDebugger) await liberarAlvoSemFalhar(cliente, sessionId);
  }
}

async function ligarAutoAttach(servico, cliente, disfarce) {
  cliente.on('Target.attachedToTarget', (alvo) => aoAnexarAlvo(servico, cliente, disfarce, alvo));
  cliente.on('Target.detachedFromTarget', (alvo) => {
    servico.activeSessions.delete(alvo.sessionId);
  });
  await cliente.Target.setAutoAttach({ autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  console.info('[GlobalSpoof] CDP Auto-Attach activated browser-wide.');
}

async function ligarCdp(servico, porta, disfarce) {
  try {
    console.info(`[GlobalSpoof] Connecting to Chrome CDP on port ${porta}...`);
    const cliente = await conectarAoChrome(porta);
    servico.cdpClient = cliente;
    if (ehPerfilDoFarm(disfarce.perfil.id)) iniciarVigiaDeEmail(servico, cliente, disfarce.perfil);
    pararQuandoOChromeDesconectar(servico, cliente);
    if (temCredenciais(disfarce.proxy)) autenticarProxy(cliente, disfarce.proxy);
    const comNavegador = { ...disfarce, navegador: navegadorDoAparelho(disfarce.aparelho) };
    await liberarGeolocalizacao(cliente);
    await ligarAutoAttach(servico, cliente, comNavegador);
  } catch (erro) {
    console.info('[GlobalSpoof] CDP Integration Error:', erro.message);
  }
}

module.exports = { ligarCdp, pararVigiaDeEmail, fecharCdp };
