'use strict';

const PAUSA_DO_INICIO_EM_MS = 1000;
const MENSAGEM_SEM_PERFIL = '❌ No profiles selected! Please select at least one profile.';
const MENSAGEM_SEM_ENDERECO = '❌ No target URL set! Please enter a URL in the Target URL field.';

const pedidoDaCorrida = ({ profileIds, targetUrl, action, batchSize, launchDelay, actionDelay, commentText }) => (
  { profileIds, targetUrl, action, batchSize, launchDelay, actionDelay, commentText }
);

function iniciarACorrida(farm) {
  farm.isRunning = true;
  farm.shouldStop = false;
  farm.currentRunId = Math.random().toString();
  return farm.currentRunId;
}

function perfisDaCorrida(farm, profileIds) {
  if (profileIds && profileIds.length > 0) return farm.profiles.filter(p => profileIds.includes(p.id));
  return farm.profiles;
}

function recusaDoPedido(perfis, targetUrl) {
  if (perfis.length === 0) return MENSAGEM_SEM_PERFIL;
  if (!targetUrl || targetUrl.trim() === '') return MENSAGEM_SEM_ENDERECO;
  return null;
}

function anunciarOInicio(farm, { pedido, perfis, totalDeLotes }) {
  farm._log('SYSTEM', `🚀 Farm started — ${perfis.length} profiles | ${totalDeLotes} batches | Action: ${pedido.action.toUpperCase()} | URL: ${pedido.targetUrl}`, 'info');
  farm._avisarAJanela('farm:started', { total: perfis.length, batches: totalDeLotes });
}

async function lancarOPerfil(farm, { pedido, runId }, perfil, posicao) {
  if (farm.corridaInterrompida(runId)) return;
  await farm._sleep(posicao * pedido.launchDelay * 1000);
  if (farm.corridaInterrompida(runId)) return;
  await farm._runSingleProfile(perfil, pedido, runId);
}

async function rodarOLote(farm, corrida, numero) {
  const { pedido, perfis, totalDeLotes } = corrida;
  const lote = perfis.slice((numero - 1) * pedido.batchSize, numero * pedido.batchSize);
  farm._log('SYSTEM', `═══ BATCH ${numero}/${totalDeLotes} — ${lote.length} profiles ═══`, 'info');
  farm._avisarAJanela('farm:batch-start', { batchNo: numero, totalBatches: totalDeLotes });
  await Promise.all(lote.map((perfil, posicao) => lancarOPerfil(farm, corrida, perfil, posicao)));
}

async function esperarOProximoLote(farm, { pedido, runId, totalDeLotes }, numero) {
  if (numero >= totalDeLotes || farm.corridaInterrompida(runId)) return;
  farm._log('SYSTEM', `⏱ Next batch in ${pedido.launchDelay}s...`, 'info');
  await farm._sleep(pedido.launchDelay * 1000);
}

async function rodarOsLotes(farm, corrida) {
  for (let numero = 1; numero <= corrida.totalDeLotes; numero++) {
    if (farm.corridaInterrompida(corrida.runId)) return;
    await rodarOLote(farm, corrida, numero);
    if (farm.corridaInterrompida(corrida.runId)) return;
    farm._log('SYSTEM', `═══ BATCH ${numero} COMPLETE — RAM freed ═══`, 'success');
    await esperarOProximoLote(farm, corrida, numero);
  }
}

function anunciarOFim(farm, runId) {
  if (farm.currentRunId !== runId) return;
  const parou = farm.shouldStop;
  farm._log('SYSTEM', parou ? '⏹ Farm stopped by user' : '🏁 Farm complete!', parou ? 'warn' : 'success');
}

function anunciarAQueda(farm, runId, erro) {
  if (farm.currentRunId === runId) farm._log('SYSTEM', `❌ Farm crashed: ${erro.message}`, 'error');
  console.error('[Farm] Unhandled error in runFarm:', erro);
}

function encerrarACorrida(farm, runId) {
  if (farm.currentRunId !== runId) return;
  farm.isRunning = false;
  farm._avisarAJanela('farm:completed', { stopped: farm.shouldStop });
}

async function rodarCorrida(farm, pedido) {
  farm.stopFarm();
  await farm._sleep(PAUSA_DO_INICIO_EM_MS);
  const runId = iniciarACorrida(farm);
  const perfis = perfisDaCorrida(farm, pedido.profileIds);
  const recusa = recusaDoPedido(perfis, pedido.targetUrl);
  if (recusa) {
    farm._log('SYSTEM', recusa, 'error');
    farm.isRunning = false;
    return;
  }
  const corrida = { pedido, perfis, runId, totalDeLotes: Math.ceil(perfis.length / pedido.batchSize) };
  anunciarOInicio(farm, corrida);
  try {
    await rodarOsLotes(farm, corrida);
    anunciarOFim(farm, runId);
  } catch (erro) {
    anunciarAQueda(farm, runId, erro);
  } finally {
    encerrarACorrida(farm, runId);
  }
}

module.exports = { pedidoDaCorrida, rodarCorrida };
