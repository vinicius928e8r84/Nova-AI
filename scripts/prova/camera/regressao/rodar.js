'use strict';

const { calibrar, comAviso, linhasDaCalibracao } = require('./calibrar');
const { cenariosDos } = require('./cenarios');
const { executarCenarios } = require('./executor');
const { resumir } = require('./resumo');

const PREFIXO_DA_CAPTURA = 'captura com grade para calibrar';

const faltaToque = resultado => Boolean(resultado.toquesQueFaltam?.length);

const resultadoDoAparelho = (medida, passou, detalhe) => ({ app: 'aparelho', cenario: 'preparo-e-restauracao', medida, estado: passou ? 'passou' : 'falhou', detalhe });

async function restaurar(deps, guardado) {
  if (!guardado) return resultadoDoAparelho('R1', false, 'o pacote anterior não chegou a ser guardado; veja se há reserva em /var/mobile/.nova-prova-camera no aparelho antes de rodar de novo');
  try {
    const { restaurou, versaoDepois } = await deps.preparo.restaurarOPacote(deps.aparelho, guardado);
    if (restaurou) return resultadoDoAparelho('R1', true, `o aparelho voltou ao estado de antes (pacote ${versaoDepois})`);
    return resultadoDoAparelho('R1', false, `a impressão de depois difere da de antes (pacote ${versaoDepois}); a reserva ficou no aparelho e a trava não deve ser solta`);
  } catch (erro) {
    return resultadoDoAparelho('R1', false, `a restauração parou: ${erro.message}`);
  }
}

const calibrarOs = (deps, saida, modelo, apps) => calibrar({ aparelho: deps.aparelho, desenharGrade: deps.desenharGrade, modelo, toques: deps.toques, pasta: saida.reserva || deps.pasta, apps });

function capturaQueMostra(capturas, resultado) {
  const doApp = capturas.filter(captura => captura.app === resultado.app);
  return doApp.find(captura => resultado.toquesQueFaltam.some(nome => captura.toques.includes(nome))) || doApp[0];
}

function apontarACaptura(resultados, capturas) {
  return resultados.map(resultado => {
    if (!faltaToque(resultado)) return resultado;
    const captura = capturaQueMostra(capturas, resultado);
    return { ...resultado, detalhe: comAviso(`${resultado.detalhe}; ${PREFIXO_DA_CAPTURA}: ${captura?.imagem}`, captura?.aviso) };
  });
}

async function calibrarOQueFaltou(deps, saida, modelo, resultados) {
  const apps = [...new Set(resultados.filter(faltaToque).map(resultado => resultado.app))];
  if (!apps.length) return resultados;
  try {
    return apontarACaptura(resultados, await calibrarOs(deps, saida, modelo, apps));
  } catch (erro) {
    return [...resultados, { app: 'aparelho', cenario: 'calibrar-o-que-faltou', medida: 'calibrar', estado: 'falhou', detalhe: `as capturas para calibrar ${apps.join(', ')} pararam: ${erro.message}` }];
  }
}

async function prepararERodar(deps, saida) {
  const { args, aparelho, preparo, pasta, toques, limites } = deps;
  const modelo = await aparelho.modelo();
  saida.guardado = await preparo.guardarOPacote(aparelho, pasta);
  saida.reserva = await deps.reservar(saida.guardado);
  saida.linhas.push(`pacote anterior: ${saida.guardado.versao}`);
  if (args.pacote) saida.linhas.push(`pacote da PR instalado: ${await preparo.instalarOPacoteDaPr(aparelho, args.pacote)}`);
  if (args.modo === 'calibrar') {
    saida.capturas = await calibrarOs(deps, saida, modelo, args.apps.length ? args.apps : undefined);
    return;
  }
  saida.injecao = await deps.ligarAInjecao();
  const resultados = await executarCenarios(cenariosDos(args.apps), { ambiente: aparelho, modelo, toques, limites });
  saida.resultados.push(...await calibrarOQueFaltou(deps, saida, modelo, resultados));
}

function relatorioDa(args, saida) {
  const resumo = resumir(saida.resultados);
  const calibrando = args.modo === 'calibrar';
  const corpo = calibrando ? [...linhasDaCalibracao(saida.capturas), ...resumo.linhas] : resumo.linhas;
  return { codigo: resumo.codigo, linhas: [...saida.linhas, ...corpo], manterPasta: args.manter || calibrando || resumo.codigo !== 0 };
}

async function rodarProva(deps) {
  const saida = { linhas: [], resultados: [], capturas: [], guardado: null, reserva: null, injecao: null };
  try {
    await prepararERodar(deps, saida);
  } catch (erro) {
    saida.resultados.push(resultadoDoAparelho('preparo', false, erro.message));
  } finally {
    if (saida.injecao) await saida.injecao.desligar();
  }
  saida.resultados.push(await restaurar(deps, saida.guardado));
  return relatorioDa(deps.args, saida);
}

module.exports = { rodarProva };
