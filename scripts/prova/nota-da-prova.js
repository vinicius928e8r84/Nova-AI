'use strict';

const { BLOQUEADA, FRASE, SECAO_DA_PROVA, marcaDeProvaParcial } = require('../regras/registro-da-pr');
const { linhasDoCorpo, trechoDaSecao, valoresDe } = require('../regras/corpo-da-pr');
const { PLATAFORMAS } = require('./roteiro-da-pr');

const MARCA_DO_LOTE = 'Prova do lote (scripts/prova/lote)';

const estadoDaPlataforma = itens => {
  if (itens.some(item => item.estado === 'falhou')) return 'FALHOU';
  return itens.every(item => item.estado === 'passou') ? 'PASSOU' : 'INCOMPLETA';
};

function plataformasDaRodada(pr, plataforma, itens) {
  const doLote = Object.fromEntries(PLATAFORMAS.map(nome => [nome, pr.anteriores[nome] || 'NÃO RODOU']));
  return { ...doLote, [plataforma]: itens.length ? estadoDaPlataforma(itens) : doLote[plataforma] };
}

function oQueFaltou(pr, estados, itens) {
  const faltas = itens.filter(item => item.estado !== 'passou').map(item => `${item.nome}: ${item.detalhe || item.estado}`);
  const semBloco = pr.roteiro ? [] : ['a PR não tem a seção "Roteiro de prova": só o roteiro comum rodou'];
  const plataformas = pr.plataformasPedidas.filter(nome => estados[nome] !== 'PASSOU').map(nome => `plataforma ${nome} (${estados[nome].toLowerCase()})`);
  return [...faltas, ...semBloco, ...plataformas];
}

const celula = texto => String(texto).replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

function tabelaDeItens(itens) {
  const linhas = itens.map(item => `| ${celula(item.nome)} | ${item.origem === 'pr' ? 'da PR' : 'comum'} | ${item.estado} | ${celula(item.detalhe || '')} |`);
  return ['| Item | Roteiro | Resultado | Detalhe |', '| --- | --- | --- | --- |', ...linhas].join('\n');
}

function registroAnterior(corpo, head) {
  const trecho = trechoDaSecao(linhasDoCorpo(corpo), SECAO_DA_PROVA);
  if (!trecho) return '';
  const textos = trecho.filter(linha => linha.vale).map(linha => linha.texto);
  const mesmoHead = valoresDe(textos, 'Head').some(valor => valor.toLowerCase() === head);
  const proprio = trecho.some(linha => linha.crua.includes(MARCA_DO_LOTE));
  if (!mesmoHead || proprio) return '';
  const descartar = linha => [FRASE, BLOQUEADA].includes(linha.texto) || /^(Head|Plataforma \w+):/.test(linha.texto) || !linha.crua.trim();
  return trecho.filter(linha => !descartar(linha)).map(linha => linha.crua).join('\n').trim();
}

function montarANota({ pr, plataforma, itens, data, main, estados }) {
  const faltou = oQueFaltou(pr, estados, itens);
  const anterior = registroAnterior(pr.corpo, pr.head);
  return [
    `${MARCA_DO_LOTE}, plataforma ${plataforma}, rodada de ${data}. Head provado: ${pr.head.slice(0, 8)}; main usada: ${main.slice(0, 8)}.`,
    '',
    ...PLATAFORMAS.map(nome => `Plataforma ${nome}: ${estados[nome]}`),
    '',
    tabelaDeItens(itens),
    '',
    faltou.length ? `O que faltou: ${faltou.join('; ')}.` : 'O que faltou: nada, todos os itens passaram nas plataformas pedidas.',
    `A evidência (main e head, item a item) está em ~/Nova-AI-reservas/${data}-lote/${pr.numero}/ na máquina que rodou o lote.`,
    ...(anterior ? ['', 'Registro anterior desta seção (mantido):', ...anterior.split('\n').map(linha => `> ${linha}`)] : []),
  ].join('\n');
}

function decidirACobertura(pr, estados, itens) {
  if (!pr.roteiro) return 'parcial';
  const todasPassaram = pr.plataformasPedidas.every(nome => estados[nome] === 'PASSOU');
  return todasPassaram && itens.length > 0 ? 'total' : 'parcial';
}

function prepararANota(entrada) {
  const estados = plataformasDaRodada(entrada.pr, entrada.plataforma, entrada.itens);
  const dados = { ...entrada, estados };
  const total = decidirACobertura(entrada.pr, estados, entrada.itens) === 'total';
  const nota = montarANota(dados);
  const marca = total && marcaDeProvaParcial(nota);
  const aviso = marca ? `\n\nA nota cita "${marca}", e isso é cobertura parcial.` : '';
  return { nota: `${nota}${aviso}`, estados, cobertura: total && !marca ? 'total' : 'parcial', faltou: oQueFaltou(entrada.pr, estados, entrada.itens) };
}

module.exports = { MARCA_DO_LOTE, estadoDaPlataforma, prepararANota };
