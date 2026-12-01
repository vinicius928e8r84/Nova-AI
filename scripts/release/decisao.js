'use strict';

const { haMudancaRelevante } = require('./mudancas');

const construir = (motivo) => ({ construir: true, motivo });
const aguardar = (motivo) => ({ construir: false, motivo });

function plataformaQueVoltou(ultimo, insumosCompletos) {
  return Object.keys(insumosCompletos).find((plataforma) => insumosCompletos[plataforma] && !ultimo.plataformas[plataforma]);
}

function decidir({ ultimo, arquivosAlterados, insumosCompletos }) {
  if (!ultimo) return construir('ainda não há release');
  if (haMudancaRelevante(arquivosAlterados)) return construir('houve mudança relevante no app desde o último release');
  const voltou = plataformaQueVoltou(ultimo, insumosCompletos);
  if (voltou) return construir(`o último release saiu sem ${voltou} e agora os insumos estão completos`);
  return aguardar('nada relevante mudou desde o último release');
}

module.exports = { decidir };
