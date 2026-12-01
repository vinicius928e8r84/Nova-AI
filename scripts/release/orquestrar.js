'use strict';

const { decidir } = require('./decisao');
const { proximaVersao } = require('./versao');

const PLATAFORMAS = ['windows', 'mac'];

function notasDoRelease({ commit, faltando }) {
  const linhas = [`Commit: ${commit}`];
  Object.entries(faltando).forEach(([plataforma, itens]) => {
    if (itens.length) linhas.push(`Sem insumos de ${plataforma}: ${itens.join(', ')}`);
  });
  return linhas.join('\n');
}

async function levantarInsumos(passos, plataformas) {
  const faltando = {};
  for (const plataforma of plataformas) faltando[plataforma] = await passos.itensFaltando(plataforma);
  return faltando;
}

async function construirTodas({ passos, registrar, plataformas, versao, commit }) {
  const artefatos = {};
  const falhas = [];
  for (const plataforma of plataformas) {
    registrar(`construindo ${plataforma} ${versao}`);
    try {
      artefatos[plataforma] = await passos.construir(plataforma, { versao, commit });
    } catch (erro) {
      registrar(`FALHA em ${plataforma}: ${erro.message}`);
      falhas.push(`${plataforma}: ${erro.message}`);
    }
  }
  return { artefatos, falhas };
}

async function publicarResultado({ passos, registrar, versao, commit, artefatos, faltando }) {
  const construidas = Object.keys(artefatos);
  const completas = construidas.filter((plataforma) => faltando[plataforma].length === 0);
  const incompletas = construidas.filter((plataforma) => faltando[plataforma].length > 0);
  const notas = notasDoRelease({ commit, faltando });
  if (completas.length) {
    registrar(`publicando v${versao} com ${completas.join(' e ')}`);
    await passos.publicar({ versao, commit, notas, rascunho: false, preRelease: versao.includes('-'), plataformas: completas, artefatos });
  }
  for (const plataforma of incompletas) {
    registrar(`${plataforma} fica em rascunho: faltam ${faltando[plataforma].join(', ')}`);
    await passos.publicar({ versao, commit, notas, rascunho: true, plataformas: [plataforma], artefatos });
  }
  return { publicadas: completas, rascunhos: incompletas };
}

async function executarRelease({ passos, registrar, plataformas = PLATAFORMAS, forcar = false, versao: versaoPedida }) {
  const fonte = await passos.prepararFonte();
  const ultimo = await passos.ultimoRelease();
  const faltando = await levantarInsumos(passos, plataformas);
  const insumosCompletos = Object.fromEntries(plataformas.map((plataforma) => [plataforma, faltando[plataforma].length === 0]));
  const arquivosAlterados = ultimo ? await passos.arquivosAlterados(ultimo.commit, fonte.commit) : [];
  const decisao = forcar ? { construir: true, motivo: 'pedido explícito' } : decidir({ ultimo, arquivosAlterados, insumosCompletos });
  registrar(`${decisao.construir ? 'construir' : 'nada a fazer'}: ${decisao.motivo}`);
  if (!decisao.construir) return { resultado: 'nada' };
  const versao = versaoPedida || proximaVersao({ versaoDoApp: fonte.versaoDoApp, tagsDosReleases: await passos.tagsDosReleases() });
  const { artefatos, falhas } = await construirTodas({ passos, registrar, plataformas, versao, commit: fonte.commit });
  const publicacao = Object.keys(artefatos).length
    ? await publicarResultado({ passos, registrar, versao, commit: fonte.commit, artefatos, faltando })
    : { publicadas: [], rascunhos: [] };
  if (falhas.length) throw new Error(`Release v${versao} incompleto: ${falhas.join('; ')}`);
  return { resultado: 'publicado', versao, ...publicacao };
}

module.exports = { executarRelease, notasDoRelease, PLATAFORMAS };
