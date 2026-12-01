'use strict';

const path = require('path');
const { criarEvidencia } = require('./evidencia');
const { carimbo } = require('./mesa');

const PASTA_DO_RELATO = 'dialogo';
const EXPLICACAO = 'Um diálogo do sistema estava na frente e o lote parou sem esperar o tempo esgotar. Resolva o diálogo (o checklist de permissões está em scripts/prova/README.md) e rode o lote de novo.';

function gravarRelatoDoDialogo(erro, { reservas, agora, maquina }) {
  const evidencia = criarEvidencia({ data: carimbo(agora()).slice(0, 8), numero: PASTA_DO_RELATO, maquina, raiz: reservas });
  evidencia.gravarTexto('nota.md', `${erro.message}\n\n${EXPLICACAO}\n`);
  return path.join(evidencia.pasta, 'nota.md');
}

function relatarODialogo(erro, dependencias) {
  dependencias.saida(erro.message);
  dependencias.saida(`✗ O lote parou por um diálogo do sistema. Relato em ${gravarRelatoDoDialogo(erro, dependencias)}`);
}

module.exports = { gravarRelatoDoDialogo, relatarODialogo };
