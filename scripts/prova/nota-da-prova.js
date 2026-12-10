'use strict';

const { BLOQUEADA, FRASE, SECAO_DA_PROVA, marcaDeProvaParcial } = require('../regras/registro-da-pr');
const { linhasDoCorpo, trechoDaSecao, valoresDe } = require('../regras/corpo-da-pr');
const { ESTADO_SO_MAC, PLATAFORMAS } = require('./roteiro-da-pr');

const MARCA_DO_LOTE = 'Prova do lote (scripts/prova/lote)';

const NAO_SE_APLICA = 'NÃO SE APLICA';

const soWindows = pr => Boolean(pr.roteiro && pr.roteiro.soWindows);
const plataformaQueConta = pr => (soWindows(pr) ? 'windows' : 'mac');

const estadoDaPlataforma = todos => {
  const itens = todos.filter(item => item.estado !== ESTADO_SO_MAC);
  if (itens.some(item => item.estado === 'falhou')) return 'FALHOU';
  return itens.every(item => item.estado === 'passou') ? 'PASSOU' : 'INCOMPLETA';
};

function plataformasDaRodada(pr, plataforma, itens) {
  const doLote = Object.fromEntries(PLATAFORMAS.map(nome => [nome, pr.anteriores[nome] || 'NÃO RODOU']));
  const estados = { ...doLote, [plataforma]: itens.length ? estadoDaPlataforma(itens) : doLote[plataforma] };
  return soWindows(pr) ? { ...estados, mac: NAO_SE_APLICA } : estados;
}

const itensDaPlataformaQueConta = (pr, plataforma, itens) => (plataforma === plataformaQueConta(pr) ? itens : []);

function oQueFaltou(pr, estados, itensQueContam, itensDaRodada) {
  const conta = plataformaQueConta(pr);
  const soMac = estados.mac === 'PASSOU' ? [] : itensDaRodada.filter(item => item.estado === ESTADO_SO_MAC).map(item => `${item.nome}: só vale no Mac (8 Plus), não rodou no PC`);
  const faltas = [...itensQueContam.filter(item => item.estado !== 'passou').map(item => `${item.nome}: ${item.detalhe || item.estado}`), ...soMac];
  const semBloco = pr.roteiro ? [] : ['o head não tem o arquivo do roteiro de prova: só o roteiro comum rodou'];
  const plataforma = estados[conta] === 'PASSOU' ? [] : [`plataforma ${conta} (${estados[conta].toLowerCase()})`];
  return [...faltas, ...semBloco, ...plataforma];
}

const celula = texto => String(texto).replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

function tabelaDeItens(itens) {
  const linhas = itens.map(item => `| ${celula(item.nome)} | ${item.origem === 'pr' ? 'da PR' : 'comum'} | ${item.estado} | ${celula(item.detalhe || '')} |`);
  return ['| Item | Roteiro | Resultado | Detalhe |', '| --- | --- | --- | --- |', ...linhas].join('\n');
}

function listaDoNaoDeu(itens) {
  const partes = itens.flatMap(item => (item.naoDeu || []).map(parte => `- ${celula(item.nome)}: ${celula(parte.oQue)}. Motivo: ${celula(parte.motivo)}`));
  return partes.length ? ['O que deu NÃO DEU (não foi provado):', ...partes, ''] : [];
}

const trechoTemAMarcaDoLote = trecho => trecho.some(linha => linha.crua.includes(MARCA_DO_LOTE));

const provaEscritaPeloLote = corpo => trechoTemAMarcaDoLote(trechoDaSecao(linhasDoCorpo(corpo), SECAO_DA_PROVA) || []);

function registroAnterior(corpo, head) {
  const trecho = trechoDaSecao(linhasDoCorpo(corpo), SECAO_DA_PROVA);
  if (!trecho) return '';
  const textos = trecho.filter(linha => linha.vale).map(linha => linha.texto);
  const mesmoHead = valoresDe(textos, 'Head').some(valor => valor.toLowerCase() === head);
  if (!mesmoHead || trechoTemAMarcaDoLote(trecho)) return '';
  const descartar = linha => [FRASE, BLOQUEADA].includes(linha.texto) || /^(Head|Plataforma \w+):/.test(linha.texto) || !linha.crua.trim();
  return trecho.filter(linha => !descartar(linha)).map(linha => linha.crua).join('\n').trim();
}

const versaoDoNodeNaNota = node => (node ? `node ${node}` : 'node não medido');

const quemFechouAProva = pr => (soWindows(pr) ? 'o roteiro é só de Windows e o Windows passou' : 'o Mac passou');

const fechamentoDaNota = (pr, faltou) => (faltou.length ? `O que faltou: ${faltou.join('; ')}.` : `O que faltou para o merge: nada; ${quemFechouAProva(pr)}.`);

const cabecasDoLote = lote => lote.mescladas.map(mesclada => `#${mesclada.numero} ${mesclada.head.slice(0, 8)}`).join(', ');

const linhaDoLote = lote => (lote ? [`Prova em lote: o commit ${lote.commit.slice(0, 8)} é a main com os heads ${cabecasDoLote(lote)} mesclados, nessa ordem; o app, o iPhone e os itens de cada roteiro rodaram uma vez, nesse commit.`, ''] : []);

function montarANota({ pr, plataforma, itens, data, main, node, estados, lote }) {
  const conta = plataformaQueConta(pr);
  const faltou = oQueFaltou(pr, estados, itensDaPlataformaQueConta(pr, plataforma, itens), itens);
  const anterior = registroAnterior(pr.corpo, pr.head);
  return [
    `${MARCA_DO_LOTE}, plataforma ${plataforma}, rodada de ${data}. Head provado: ${pr.head.slice(0, 8)}; main usada: ${main.slice(0, 8)}; ${versaoDoNodeNaNota(node)}.`,
    '',
    ...linhaDoLote(lote),
    ...PLATAFORMAS.map(nome => `Plataforma ${nome}: ${estados[nome]}`),
    '',
    plataforma === conta ? tabelaDeItens(itens) : `O resultado do ${plataforma === 'windows' ? 'Windows' : 'Mac'} é informativo; os detalhes estão na evidência local.`,
    '',
    ...listaDoNaoDeu(itens),
    fechamentoDaNota(pr, faltou),
    `A evidência (main e head, item a item) está em ~/Nova-AI-reservas/${data}-lote/${pr.numero}/ na máquina que rodou o lote.`,
    ...(anterior ? ['', 'Registro anterior desta seção (mantido):', ...anterior.split('\n').map(linha => `> ${linha}`)] : []),
  ].join('\n');
}

const passouNa = (plataforma, estados, itens) => itens.length > 0 && estados[plataforma] === 'PASSOU';

function decidirACobertura(pr, plataforma, estados, itens) {
  if (!pr.roteiro) return 'parcial';
  const rodouOndeConta = !soWindows(pr) || plataforma === 'windows';
  return rodouOndeConta && passouNa(plataformaQueConta(pr), estados, itens) ? 'total' : 'parcial';
}

function prepararANota(entrada) {
  const estados = plataformasDaRodada(entrada.pr, entrada.plataforma, entrada.itens);
  const dados = { ...entrada, estados };
  const total = decidirACobertura(entrada.pr, entrada.plataforma, estados, entrada.itens) === 'total';
  const nota = montarANota(dados);
  const marca = total && marcaDeProvaParcial(nota);
  const aviso = marca ? `\n\nA nota cita "${marca}", e isso é cobertura parcial.` : '';
  const faltou = oQueFaltou(entrada.pr, estados, itensDaPlataformaQueConta(entrada.pr, entrada.plataforma, entrada.itens), entrada.itens);
  return { nota: `${nota}${aviso}`, estados, cobertura: total && !marca ? 'total' : 'parcial', faltou };
}

module.exports = { MARCA_DO_LOTE, estadoDaPlataforma, prepararANota, provaEscritaPeloLote };
