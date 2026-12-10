'use strict';

function eventosDaUltimaRodada(texto) {
  const linhas = String(texto || '').split('\n').filter(Boolean);
  for (let i = linhas.length - 1; i >= 0; i--) {
    const eventos = eventosDaLinha(linhas[i]);
    if (eventos.length > 0) return eventos;
  }
  return [];
}

function eventosDaLinha(linha) {
  try {
    const eventos = JSON.parse(linha).eventos;
    return Array.isArray(eventos) ? eventos : [];
  } catch (_) {
    return [];
  }
}

function medidaDoSom(texto) {
  const eventos = eventosDaUltimaRodada(texto);
  const erro = eventos.find(e => e.tipo === 'erro');
  const som = eventos.find(e => e.tipo === 'som');
  if (erro) return { erro: `${erro.nome}: ${erro.mensagem}` };
  if (!som) return null;
  return { nivelMaximo: som.nivelMaximo, frequenciaHz: som.frequenciaHz, taxa: som.taxa };
}

module.exports = { medidaDoSom };
