'use strict';

const { calibrar, linhasDaCalibracao } = require('./calibrar');
const { cenariosDos } = require('./cenarios');
const { executarCenarios } = require('./executor');
const { resumir } = require('./resumo');

const resultadoDoAparelho = (medida, passou, detalhe) => ({ app: 'aparelho', cenario: 'preparo-e-restauracao', medida, estado: passou ? 'passou' : 'falhou', detalhe });

async function restaurar(deps, guardado) {
  if (!guardado) return resultadoDoAparelho('R1', false, 'o pacote anterior não chegou a ser guardado; veja se há reserva em /var/mobile/.nova-lote/prova-camera no aparelho antes de rodar de novo');
  try {
    const { restaurou, versaoDepois } = await deps.preparo.restaurarOPacote(deps.aparelho, guardado);
    if (restaurou) return resultadoDoAparelho('R1', true, `o aparelho voltou ao estado de antes (pacote ${versaoDepois})`);
    return resultadoDoAparelho('R1', false, `a impressão de depois difere da de antes (pacote ${versaoDepois}); a reserva ficou no aparelho e a trava não deve ser solta`);
  } catch (erro) {
    return resultadoDoAparelho('R1', false, `a restauração parou: ${erro.message}`);
  }
}

async function prepararERodar(deps, saida) {
  const { args, aparelho, preparo, pasta, toques, limites } = deps;
  const modelo = await aparelho.modelo();
  saida.guardado = await preparo.guardarOPacote(aparelho, pasta);
  await deps.reservar(saida.guardado);
  saida.linhas.push(`pacote anterior: ${saida.guardado.versao}`);
  if (args.pacote) saida.linhas.push(`pacote da PR instalado: ${await preparo.instalarOPacoteDaPr(aparelho, args.pacote)}`);
  if (args.modo === 'calibrar') {
    const apps = args.apps.length ? args.apps : undefined;
    saida.capturas = await calibrar({ aparelho, desenharGrade: deps.desenharGrade, modelo, toques, pasta, apps });
    return;
  }
  saida.injecao = await deps.ligarAInjecao();
  saida.resultados.push(...await executarCenarios(cenariosDos(args.apps), { ambiente: aparelho, modelo, toques, limites }));
}

function relatorioDa(args, saida) {
  const resumo = resumir(saida.resultados);
  const calibrando = args.modo === 'calibrar';
  const corpo = calibrando ? [...linhasDaCalibracao(saida.capturas), ...resumo.linhas] : resumo.linhas;
  return { codigo: resumo.codigo, linhas: [...saida.linhas, ...corpo], manterPasta: args.manter || calibrando || resumo.codigo !== 0 };
}

async function rodarProva(deps) {
  const saida = { linhas: [], resultados: [], capturas: [], guardado: null, injecao: null };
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
