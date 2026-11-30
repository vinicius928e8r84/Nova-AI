'use strict';

const { novoLancamento, prepararAPasta, geografiaDoPerfil, lancarONavegador, injetarOsScriptsDeInicio, tentarTresVezes } = require('./farm-lancador');
const { PAUSA_DEPOIS_DA_ACAO_EM_MS, superficieDoNavegador, limparOsAvisos, esperarComoGente, executarAAcao } = require('./farm-espera-humana');

const ESPERA_DA_PAGINA_EM_MS = 15000;
const INTERROMPIDA = Symbol('interrompida');

const MENSAGENS_DA_CORRIDA = {
  recomeco: {
    2: 'Attempt 2: Clearing corrupted profile dir...',
    3: 'Attempt 3: Final retry with fresh profile...',
  },
  buscaGeo: 'Fetching optimal geo-sync...',
  iniciando: nome => `Launching ${nome} via launchPersistentContext...`,
};

const interrompida = passagem => passagem.farm.corridaInterrompida(passagem.runId);

async function tentarAbrir(passagem, lancamento, tentativa) {
  if (interrompida(passagem)) return INTERROMPIDA;
  await prepararAPasta(lancamento, tentativa);
  if (interrompida(passagem)) return INTERROMPIDA;
  const geografia = await geografiaDoPerfil(lancamento);
  if (interrompida(passagem)) return INTERROMPIDA;
  return lancarONavegador(lancamento, geografia);
}

function abrirOContexto(passagem, navegador) {
  const { farm, perfil } = passagem;
  const lancamento = novoLancamento(farm, perfil, navegador, MENSAGENS_DA_CORRIDA);
  return tentarTresVezes(farm, perfil.id, tentativa => tentarAbrir(passagem, lancamento, tentativa));
}

const fecharOContexto = contexto => contexto.close().catch(() => {});

async function encerrarPelaInterrupcao({ farm, perfil, contexto }) {
  await fecharOContexto(contexto);
  farm.playwrightContexts.delete(perfil.id);
}

async function abrirAPagina({ farm, perfil, pedido, contexto }) {
  const pagina = contexto.pages()[0] || await contexto.newPage();
  farm._log(perfil.id, `📍 Navigating → ${pedido.targetUrl}`, 'info');
  try {
    await pagina.goto(pedido.targetUrl, { timeout: ESPERA_DA_PAGINA_EM_MS, waitUntil: 'domcontentloaded' });
  } catch {
    farm._log(perfil.id, '⚠️ Page load timeout — proceeding anyway...', 'warn');
  }
  return pagina;
}

async function fecharAoTerminar({ farm, perfil, contexto }) {
  await farm._sleep(PAUSA_DEPOIS_DA_ACAO_EM_MS);
  await fecharOContexto(contexto);
  farm.playwrightContexts.delete(perfil.id);
  farm._log(perfil.id, '🔒 Browser closed — session saved', 'info');
}

async function passarPelaPagina(passagem, pagina) {
  const { farm, perfil, pedido } = passagem;
  farm._log(perfil.id, `✓ Page loaded — human delay ${pedido.actionDelay}s...`, 'info');
  const superficie = superficieDoNavegador(pagina);
  await limparOsAvisos(farm, superficie);
  if (interrompida(passagem)) return encerrarPelaInterrupcao(passagem);
  await esperarComoGente(passagem, superficie);
  if (interrompida(passagem)) return encerrarPelaInterrupcao(passagem);
  await executarAAcao(passagem, superficie);
  return fecharAoTerminar(passagem);
}

async function passarPeloContexto(passagem) {
  const { farm, perfil, contexto } = passagem;
  await injetarOsScriptsDeInicio(farm, perfil, contexto);
  farm.playwrightContexts.set(perfil.id, contexto);
  const pagina = await abrirAPagina(passagem);
  if (interrompida(passagem)) return encerrarPelaInterrupcao(passagem);
  return passarPelaPagina(passagem, pagina);
}

function anotarAFalhaDeAbertura({ farm, perfil }, navegador, ultimoErro) {
  farm._log(perfil.id, `❌ ${navegador.nome.toUpperCase()} failed after retries: ${ultimoErro?.message}`, 'error');
  farm._updateStatus(perfil.id, 'error');
}

async function abrirEPassar(passagem, navegador) {
  const { valor, ultimoErro } = await abrirOContexto(passagem, navegador);
  if (valor === INTERROMPIDA) return undefined;
  if (!valor) return anotarAFalhaDeAbertura(passagem, navegador, ultimoErro);
  passagem.contexto = valor;
  if (interrompida(passagem)) return fecharOContexto(valor);
  return passarPeloContexto(passagem);
}

async function falharNoNavegador({ farm, perfil, contexto }, erro) {
  farm._log(perfil.id, `⚠️ Error during run: ${erro.message}`, 'error');
  farm._updateStatus(perfil.id, 'error');
  if (contexto) await fecharOContexto(contexto);
  farm.playwrightContexts.delete(perfil.id);
}

async function passarPeloNavegador(passagem, navegador) {
  const { farm, perfil } = passagem;
  farm.activeRunProfiles.add(perfil.id);
  try {
    await abrirEPassar(passagem, navegador);
  } catch (erro) {
    await falharNoNavegador(passagem, erro);
  } finally {
    farm.activeRunProfiles.delete(perfil.id);
  }
}

module.exports = { passarPeloNavegador };
