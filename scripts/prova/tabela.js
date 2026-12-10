'use strict';

const ROTULOS = { PASSOU: 'passou', FALHOU: 'falhou', INCOMPLETA: 'incompleta', 'NÃO RODOU': 'não rodou', 'NÃO SE APLICA': 'não se aplica' };

const rotulo = estado => ROTULOS[estado] || 'não rodou';

function linhaDaTabela(linha) {
  const faltou = linha.faltou.length ? linha.faltou.join('; ') : '-';
  return [`#${linha.numero}`, linha.head.slice(0, 8), rotulo(linha.estados.mac), rotulo(linha.estados.windows), faltou];
}

function alinhar(linhas) {
  const larguras = linhas[0].map((_, coluna) => Math.max(...linhas.map(linha => linha[coluna].length)));
  return linhas.map(linha => linha.map((texto, coluna) => (coluna === linha.length - 1 ? texto : texto.padEnd(larguras[coluna]))).join(' | '));
}

function imprimirATabela(resultado, opcoes, saida) {
  imprimirAsLinhas(resultado, opcoes, saida);
  if (resultado.composicao) saida(resultado.composicao);
  for (const aviso of resultado.avisos || []) saida(aviso);
}

function imprimirAsLinhas({ linhas, comProva }, opcoes, saida) {
  if (!linhas.length) {
    saida(`Nenhuma PR aberta espera prova (com prova válida: ${comProva.map(numero => `#${numero}`).join(', ') || 'nenhuma'}).`);
    return;
  }
  const corpo = [['PR', 'head', 'mac', 'windows', 'o que faltou'], ...linhas.map(linhaDaTabela)];
  saida(alinhar(corpo).join('\n'));
  saida(`\nPlataforma desta rodada: ${opcoes.plataforma}${opcoes.publicar ? '' : ' (ensaio: nada foi publicado nas PRs)'}. PRs que já têm prova válida: ${comProva.map(numero => `#${numero}`).join(', ') || 'nenhuma'}.`);
}

module.exports = { imprimirATabela, linhaDaTabela };
