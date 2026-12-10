'use strict';

const { CAMPOS, descrever, temProvaValida } = require('./pendentes');

const FECHA_A_ISSUE = /^[ \t]*(?:closes|fixes|resolves)[ \t]+(?:#|https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/issues\/)(\d+)\b/gim;
const DE_FORA = 'PR de fora do repositório: o roteiro dela não roda aqui';
const RASCUNHO = 'próximo lote: a PR é rascunho';

const issuesQueAPrFecha = corpo => [...new Set([...String(corpo || '').matchAll(FECHA_A_ISSUE)].map(([, numero]) => Number(numero)))];

async function lerAPr(gh, numero) {
  const pr = JSON.parse(await gh(['pr', 'view', String(numero), '--json', `${CAMPOS},files`]));
  return { ...descrever(pr, (pr.files || []).map(arquivo => arquivo.path)), issues: issuesQueAPrFecha(pr.body), cru: pr };
}

async function lerAsPrsDoLote(gh, numeros) {
  const prs = [];
  for (const numero of numeros) prs.push(await lerAPr(gh, numero));
  return prs;
}

function separarAsPrs(prs, opcoes) {
  const separadas = { aProvar: [], deFora: [], comProva: [] };
  for (const { cru, ...pr } of prs) {
    if (!pr.deConfianca) separadas.deFora.push({ pr, motivo: DE_FORA });
    else if (cru.isDraft) separadas.deFora.push({ pr, motivo: RASCUNHO });
    else if (temProvaValida(cru, { so: opcoes.lote, refazer: opcoes.refazer })) separadas.comProva.push(pr.numero);
    else separadas.aProvar.push(pr);
  }
  return separadas;
}

module.exports = { issuesQueAPrFecha, lerAsPrsDoLote, separarAsPrs };
