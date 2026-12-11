'use strict';

const { ErroDeDialogo } = require('./dialogo');
const { criarEvidencia } = require('./evidencia');
const { abrirAMesa, devolverOIphone, fecharAMesa, fecharSemPerderATabela, instalarOIphoneDoHead, itensQueNaoRodaram, itensSemExcecao, linhaSemRodar, pastasDosItens, registrarAProva } = require('./mesa');
const { pacotesTocados } = require('./prova-do-iphone');
const { lerAsPrsDoLote, separarAsPrs } = require('./prs-do-lote');
const { montarOLote } = require('./ramo-do-lote');
const { abrirSemMexerNosDadosDoDono, itensDoApp } = require('./roteiro-comum');
const { rodarOsItensProprios } = require('./roteiro-proprio');

const NUMERO_DO_LOTE = 'lote';

const menuSemDoLote = lote => [...new Set(lote.mescladas.flatMap(pr => (pr.roteiro && pr.roteiro.menuSem) || []))];

const menuComDoLote = lote => lote.mescladas.flatMap(pr => (pr.roteiro && pr.roteiro.menuCom) || []);

const arquivosDoLote = entraram => entraram.flatMap(pr => pr.arquivos);

const cabecasDoLote = mescladas => mescladas.map(pr => `#${pr.numero} ${pr.head.slice(0, 8)}${pr.jaProvada ? ' (já provada)' : ''}`).join(', ') || 'nenhuma';

async function rodarOsRoteiros(mesa, lote, pasta) {
  const pastas = pastasDosItens(mesa, pasta, lote.checkout);
  const proprios = [];
  for (const pr of lote.entraram) proprios.push(await itensSemExcecao(() => rodarOsItensProprios(mesa.maquina, pr.roteiro, pastas)));
  return proprios;
}

async function rodarOLote(mesa, lote, evidencia) {
  const pasta = mesa.maquina.caminho.join(mesa.raiz, 'lote-dados');
  const abertura = await abrirSemMexerNosDadosDoDono(mesa.maquina, lote.checkout, pasta);
  const comuns = itensDoApp(mesa.fumaca, abertura, { menuSem: menuSemDoLote(lote), menuCom: menuComDoLote(lote) });
  const iphone = await instalarOIphoneDoHead({ mesa, pr: { numero: NUMERO_DO_LOTE, arquivos: arquivosDoLote(lote.entraram) }, head: lote.checkout, evidencia });
  const proprios = await rodarOsRoteiros(mesa, lote, pasta);
  const devolucao = await devolverOIphone(mesa, iphone);
  return { tela: abertura.tela, comuns, iphone: iphone.itens, devolucao, proprios };
}

async function rodarSemExcecao(mesa, lote, evidencia) {
  try {
    return await rodarOLote(mesa, lote, evidencia);
  } catch (erro) {
    return { tela: null, comuns: itensQueNaoRodaram(erro), iphone: [], devolucao: [], proprios: lote.entraram.map(() => []) };
  }
}

function itensDaPrNoLote(rodada, pr, indice) {
  const tocaOIphone = pacotesTocados(pr.arquivos).length > 0;
  const doIphone = itens => (tocaOIphone ? itens : []);
  return [...rodada.comuns, ...doIphone(rodada.iphone), ...rodada.proprios[indice], ...doIphone(rodada.devolucao)];
}

async function guardarAsTelas(evidencia, mesa, rodada) {
  await evidencia.guardarArquivo(mesa.fumaca.tela, 'tela-main.png');
  if (rodada.tela) await evidencia.guardarArquivo(rodada.tela, 'tela-head.png');
}

async function registrarAsProvas(contexto, lote, rodada) {
  const { mesa, opcoes, dependencias } = contexto;
  const doLote = { commit: lote.checkout.commit, mescladas: lote.mescladas };
  const linhas = [];
  for (const [indice, pr] of lote.entraram.entries()) {
    const evidencia = criarEvidencia({ data: mesa.data, numero: pr.numero, maquina: mesa.maquina, raiz: dependencias.reservas });
    await guardarAsTelas(evidencia, mesa, rodada);
    linhas.push(await registrarAProva({ mesa, opcoes, dependencias, pr, itens: itensDaPrNoLote(rodada, pr, indice), evidencia, lote: doLote }));
  }
  return linhas;
}

function composicaoDoLote(mesa, lote) {
  const commit = lote.checkout ? lote.checkout.commit.slice(0, 8) : 'nenhum';
  const fora = [...lote.basesFora, ...lote.fora].map(({ pr, motivo }) => `#${pr.numero} (${motivo})`).join('; ') || 'nenhuma';
  return `Lote ${commit}: main ${mesa.main.commit.slice(0, 8)} com ${cabecasDoLote(lote.mescladas)}. Fora deste lote: ${fora}.`;
}

async function provarOQueEntrou(contexto, lote) {
  if (!lote.entraram.length) return [];
  const { mesa, dependencias } = contexto;
  const evidencia = criarEvidencia({ data: mesa.data, numero: NUMERO_DO_LOTE, maquina: mesa.maquina, raiz: dependencias.reservas });
  evidencia.gravarTexto('composicao.txt', `${composicaoDoLote(mesa, lote)}\n`);
  const rodada = await rodarSemExcecao(mesa, lote, evidencia);
  if (mesa.vigia.dialogo()) throw new ErroDeDialogo(mesa.vigia.dialogo());
  return registrarAsProvas(contexto, lote, rodada);
}

const linhasDeFora = (fora, opcoes) => fora.map(({ pr, motivo }) => linhaSemRodar(pr, opcoes.plataforma, [motivo]));

function naOrdemDoLote(linhas, opcoes) {
  return [...linhas].sort((a, b) => opcoes.lote.indexOf(a.numero) - opcoes.lote.indexOf(b.numero));
}

const prsDoLote = ({ aProvar, comProva }, opcoes) => naOrdemDoLote([...aProvar, ...comProva.map(pr => ({ ...pr, jaProvada: true }))], opcoes);

async function montarEProvar(contexto, separadas) {
  const lote = await montarOLote(contexto.mesa.maquina, contexto.mesa.main, prsDoLote(separadas, contexto.opcoes));
  const provadas = await provarOQueEntrou(contexto, lote);
  return { lote, linhas: [...provadas, ...linhasDeFora(lote.fora, contexto.opcoes)] };
}

async function provarNaMesa(opcoes, dependencias, separadas) {
  const mesa = await abrirAMesa(opcoes, dependencias, separadas.aProvar);
  let provado;
  try {
    provado = await montarEProvar({ mesa, opcoes, dependencias }, separadas);
  } catch (erro) {
    await fecharAMesa(mesa).catch(() => null);
    throw erro;
  }
  const avisos = await fecharSemPerderATabela(mesa);
  return { linhas: provado.linhas, avisos, composicao: composicaoDoLote(mesa, provado.lote) };
}

async function provarOLoteDePrs(opcoes, dependencias) {
  const separadas = separarAsPrs(await lerAsPrsDoLote(dependencias.gh, opcoes.lote), opcoes);
  const provado = separadas.aProvar.length ? await provarNaMesa(opcoes, dependencias, separadas) : { linhas: [], avisos: [] };
  const linhas = naOrdemDoLote([...provado.linhas, ...linhasDeFora(separadas.deFora, opcoes)], opcoes);
  return { linhas, comProva: separadas.comProva.map(pr => pr.numero), avisos: provado.avisos, composicao: provado.composicao };
}

module.exports = { provarOLoteDePrs };
