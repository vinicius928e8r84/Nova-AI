'use strict';

const { SCRIPT_FURTIVO } = require('./farm-scripts-da-pagina');
const { escolherNavegador, novoLancamento, prepararAPasta, geografiaDoPerfil, lancarONavegador, tentarTresVezes } = require('./farm-lancador');
const { sessaoDoPerfil, criarAJanela, reinjetarOScriptFurtivo } = require('./farm-janela');
const { vigiarOContexto, vigiarAJanela } = require('./farm-vigia-do-email');

const URL_DO_LOGIN_DO_GOOGLE = 'https://accounts.google.com/signin';
const URLS_DO_LOGIN = {
  youtube: URL_DO_LOGIN_DO_GOOGLE,
  tiktok: 'https://www.tiktok.com/login',
  instagram: 'https://www.instagram.com/accounts/login/',
  twitter: 'https://x.com/i/flow/login',
};
const ESPERA_DA_PAGINA_EM_MS = 15000;

const MENSAGENS_DO_LOGIN = {
  recomeco: {
    2: 'Attempt 2: Clearing corrupted profile directory...',
    3: 'Attempt 3: Final retry with fresh profile...',
  },
  buscaGeo: 'Fetching optimal timezone/locale via proxy...',
  iniciando: nome => `Starting ${nome} via Playwright launchPersistentContext...`,
};

const urlDoLogin = (perfil, plataforma) => (perfil.email ? URL_DO_LOGIN_DO_GOOGLE : URLS_DO_LOGIN[plataforma || 'youtube'] || URL_DO_LOGIN_DO_GOOGLE);

async function trazerOContextoParaAFrente(farm, perfilId) {
  const contexto = farm.playwrightContexts.get(perfilId);
  if (!contexto) return false;
  try {
    const paginas = contexto.pages();
    if (paginas.length === 0) return false;
    await paginas[0].bringToFront();
    return true;
  } catch {
    farm.playwrightContexts.delete(perfilId);
    return false;
  }
}

function darFocoNaJanela(farm, perfilId) {
  const janela = farm.profileWindows.get(perfilId);
  if (!janela || janela.isDestroyed()) return false;
  janela.focus();
  return true;
}

async function jaEstaAberto(farm, perfilId) {
  return (await trazerOContextoParaAFrente(farm, perfilId)) || darFocoNaJanela(farm, perfilId);
}

async function injetarOsScriptsDeInicio(farm, perfil, contexto) {
  await contexto.addInitScript(farm.getStealthSpoofScript(perfil)).catch(() => {});
  await contexto.addInitScript(SCRIPT_FURTIVO).catch(() => {});
}

function encerrarOLoginNoNavegador(farm, perfilId, vigia) {
  clearInterval(vigia);
  farm.playwrightContexts.delete(perfilId);
  farm.activeRunProfiles.delete(perfilId);
  farm._updateStatus(perfilId, 'idle');
  farm._log(perfilId, 'Login browser closed — session saved ✓', 'success');
}

function encerrarOLoginNaJanela(farm, perfilId, vigia) {
  clearInterval(vigia);
  farm.profileWindows.delete(perfilId);
  farm._updateStatus(perfilId, 'idle');
  farm._log(perfilId, 'Login browser closed — session saved', 'success');
}

async function abrirUmaTentativa(lancamento, plataforma, tentativa) {
  const { farm, perfil } = lancamento;
  await prepararAPasta(lancamento, tentativa);
  const geografia = await geografiaDoPerfil(lancamento);
  const contexto = await lancarONavegador(lancamento, geografia);
  await injetarOsScriptsDeInicio(farm, perfil, contexto);
  farm.playwrightContexts.set(perfil.id, contexto);
  const pagina = contexto.pages()[0] || await contexto.newPage();
  const endereco = urlDoLogin(perfil, plataforma);
  farm._log(perfil.id, `Navigating to ${endereco}`, 'info');
  await pagina.goto(endereco, { timeout: ESPERA_DA_PAGINA_EM_MS, waitUntil: 'domcontentloaded' }).catch(() => {});
  const vigia = vigiarOContexto(farm, perfil, contexto);
  contexto.on('close', () => encerrarOLoginNoNavegador(farm, perfil.id, vigia));
  return { success: true };
}

async function abrirNoNavegador(farm, perfil, navegador, plataforma) {
  if (farm.activeRunProfiles.size > 0 && !farm.activeRunProfiles.has(perfil.id)) {
    return { success: false, error: 'Another profile login browser is already open. Please close it first.' };
  }
  farm.activeRunProfiles.add(perfil.id);
  const nome = navegador.nome.toUpperCase();
  farm._log(perfil.id, `Launching ${nome} Browser for login...`, 'info');
  const lancamento = novoLancamento(farm, perfil, navegador, MENSAGENS_DO_LOGIN);
  const { valor, ultimoErro } = await tentarTresVezes(farm, perfil.id, tentativa => abrirUmaTentativa(lancamento, plataforma, tentativa));
  if (valor) return valor;
  farm.activeRunProfiles.delete(perfil.id);
  return { success: false, error: `Failed to launch ${nome} Browser: ${ultimoErro?.message}` };
}

async function abrirNaJanela(farm, perfil, plataforma) {
  const sessao = await sessaoDoPerfil(farm, perfil);
  const endereco = urlDoLogin(perfil, plataforma);
  const janela = criarAJanela(farm, perfil, sessao, `Nova Farm Login — ${perfil.name}`);
  reinjetarOScriptFurtivo(janela);
  janela.loadURL(endereco);
  farm.profileWindows.set(perfil.id, janela);
  farm._log(perfil.id, `Browser opened for login at ${endereco}`, 'info');
  const vigia = vigiarAJanela(farm, perfil, janela);
  janela.on('closed', () => encerrarOLoginNaJanela(farm, perfil.id, vigia));
  return { success: true };
}

function abrirONavegadorDoPerfil(farm, perfil, plataforma) {
  const navegador = escolherNavegador(farm, perfil);
  if (navegador.executavel) return abrirNoNavegador(farm, perfil, navegador, plataforma);
  return abrirNaJanela(farm, perfil, plataforma);
}

async function abrirLogin(farm, perfilId, plataforma) {
  const perfil = farm.profiles.find(p => p.id === perfilId);
  if (!perfil) return { success: false, error: 'Profile not found' };
  if (farm.launchingProfiles.has(perfilId)) {
    farm._log(perfilId, 'Already launching browser, ignoring duplicate request.', 'warn');
    return { success: true };
  }
  farm.launchingProfiles.add(perfilId);
  try {
    if (await jaEstaAberto(farm, perfilId)) return { success: true };
    return await abrirONavegadorDoPerfil(farm, perfil, plataforma);
  } finally {
    farm.launchingProfiles.delete(perfilId);
  }
}

module.exports = { abrirLogin };
