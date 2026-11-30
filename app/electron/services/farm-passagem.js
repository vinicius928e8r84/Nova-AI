'use strict';

const { escolherNavegador } = require('./farm-lancador');
const { passarPeloNavegador } = require('./farm-passagem-no-navegador');
const { passarPelaJanela } = require('./farm-passagem-na-janela');

async function rodarPerfil(farm, perfil, pedido, runId) {
  if (farm.corridaInterrompida(runId)) return;
  farm._log(perfil.id, '🌐 Launching browser...', 'info');
  farm._updateStatus(perfil.id, 'running');
  const passagem = { farm, perfil, pedido, runId };
  const navegador = escolherNavegador(farm, perfil);
  if (navegador.executavel) {
    await passarPeloNavegador(passagem, navegador);
    return;
  }
  await passarPelaJanela(passagem);
}

module.exports = { rodarPerfil };
