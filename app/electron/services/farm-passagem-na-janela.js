'use strict';

const { sessaoDoPerfil, criarAJanela, reinjetarOScriptFurtivo, carregarComLimite } = require('./farm-janela');
const { PAUSA_DEPOIS_DA_ACAO_EM_MS, superficieDaJanela, limparOsAvisos, esperarComoGente, executarAAcao } = require('./farm-espera-humana');

const INTERROMPIDA = Symbol('interrompida');

const interrompida = passagem => passagem.farm.corridaInterrompida(passagem.runId);

function fecharPelaInterrupcao(janela) {
  janela.close();
  return INTERROMPIDA;
}

async function etapasNaJanela(passagem, janela) {
  const { farm, perfil, pedido } = passagem;
  if (interrompida(passagem)) return fecharPelaInterrupcao(janela);
  reinjetarOScriptFurtivo(janela);
  farm._log(perfil.id, `📍 Navigating → ${pedido.targetUrl}`, 'info');
  await carregarComLimite(farm, perfil, janela, pedido.targetUrl);
  if (interrompida(passagem)) return fecharPelaInterrupcao(janela);
  farm._log(perfil.id, `✓ Page loaded — human delay ${pedido.actionDelay}s...`, 'info');
  const superficie = superficieDaJanela(janela);
  await limparOsAvisos(farm, superficie);
  await esperarComoGente(passagem, superficie);
  if (interrompida(passagem)) return fecharPelaInterrupcao(janela);
  await executarAAcao(passagem, superficie);
  return undefined;
}

async function fecharAoTerminar({ farm, perfil }, janela) {
  await farm._sleep(PAUSA_DEPOIS_DA_ACAO_EM_MS);
  if (!janela.isDestroyed()) janela.close();
  farm.profileWindows.delete(perfil.id);
  farm._log(perfil.id, '🔒 Browser closed — session saved', 'info');
}

async function passarPelaJanela(passagem) {
  const { farm, perfil } = passagem;
  const sessao = await sessaoDoPerfil(farm, perfil);
  const janela = criarAJanela(farm, perfil, sessao, { titulo: `[Farm Running] ${perfil.name}`, mostrar: true });
  farm.profileWindows.set(perfil.id, janela);
  try {
    if (await etapasNaJanela(passagem, janela) === INTERROMPIDA) return;
  } catch (erro) {
    farm._log(perfil.id, `❌ Error: ${erro.message}`, 'error');
    farm._updateStatus(perfil.id, 'error');
  }
  await fecharAoTerminar(passagem, janela);
}

module.exports = { passarPelaJanela };
