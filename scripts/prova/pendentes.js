'use strict';

const { faltaDaProva } = require('../regras/registro-da-pr');
const { provaEscritaPeloLote } = require('./nota-da-prova');
const { plataformasJaProvadas } = require('./roteiro-da-pr');

const CAMPOS = 'number,title,headRefOid,body,isDraft,isCrossRepository,baseRefName';

const ehDeConfianca = pr => !pr.isCrossRepository;

async function listarAbertas(gh) {
  return JSON.parse(await gh(['pr', 'list', '--state', 'open', '--limit', '100', '--json', CAMPOS]));
}

async function arquivosDa(gh, numero) {
  const { files } = JSON.parse(await gh(['pr', 'view', String(numero), '--json', 'files']));
  return files.map(arquivo => arquivo.path);
}

function descrever(pr, arquivos) {
  return {
    numero: pr.number,
    titulo: pr.title,
    head: pr.headRefOid,
    corpo: pr.body || '',
    arquivos,
    anteriores: plataformasJaProvadas(pr.body, pr.headRefOid),
    deConfianca: ehDeConfianca(pr),
  };
}

function temProvaValida(pr, { so, refazer }) {
  if (faltaDaProva(pr.body, pr.headRefOid)) return false;
  return !refazer || (provaEscritaPeloLote(pr.body) && !so.includes(pr.number));
}

async function acharPendentes(gh, { so = [], refazer = false } = {}) {
  const abertas = (await listarAbertas(gh)).filter(pr => !pr.isDraft && pr.baseRefName === 'main');
  const comProva = abertas.filter(pr => temProvaValida(pr, { so, refazer })).map(pr => pr.number);
  const esperando = abertas.filter(pr => !comProva.includes(pr.number)).filter(pr => !so.length || so.includes(pr.number));
  const pendentes = [];
  for (const pr of esperando) pendentes.push(descrever(pr, await arquivosDa(gh, pr.number)));
  return { pendentes: pendentes.sort((a, b) => a.numero - b.numero), comProva };
}

const jaPassouNaPlataforma = (pr, opcoes) => pr.anteriores[opcoes.plataforma] === 'PASSOU' && !opcoes.refazer;

module.exports = { CAMPOS, acharPendentes, descrever, ehDeConfianca, jaPassouNaPlataforma, temProvaValida };
