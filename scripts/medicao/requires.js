'use strict';

const path = require('path');

const SEPARADOR = /[\\/]/;
const PASTA_DE_PACOTES = 'node_modules';

function nomeDoPacote(arquivo) {
  const partes = arquivo.split(SEPARADOR);
  const posicao = partes.lastIndexOf(PASTA_DE_PACOTES);
  if (posicao < 0) return null;
  const primeiro = partes[posicao + 1];
  return primeiro.startsWith('@') ? `${primeiro}/${partes[posicao + 2]}` : primeiro;
}

function nomeRelativo(raiz, arquivo) {
  return path.relative(raiz, arquivo).split(path.sep).join('/');
}

function criarMedidorDeRequires({ Module, raiz, agora }) {
  const originalDoCarregamento = Module._load;
  const arquivos = {};
  const pacotes = {};
  const pilha = [];
  const limites = { primeiroInicio: null, ultimoFim: null };

  function resolver(pedido, pai) {
    try {
      return Module._resolveFilename(pedido, pai, false);
    } catch (erro) {
      return null;
    }
  }

  function registrar(arquivo, inclusivo, filhos, inicio) {
    const proprio = inclusivo - filhos;
    const pacote = nomeDoPacote(arquivo);
    limites.ultimoFim = inicio + inclusivo;
    if (pacote) {
      const atual = pacotes[pacote] || { proprio: 0, modulos: 0 };
      pacotes[pacote] = { proprio: atual.proprio + proprio, modulos: atual.modulos + 1 };
      return;
    }
    if (limites.primeiroInicio === null) limites.primeiroInicio = inicio;
    arquivos[nomeRelativo(raiz, arquivo)] = { inicio, inclusivo, proprio };
  }

  function medir(arquivo, carregar) {
    const quadro = { filhos: 0 };
    const inicio = agora();
    pilha.push(quadro);
    try {
      return carregar();
    } finally {
      pilha.pop();
      const inclusivo = agora() - inicio;
      if (pilha.length) pilha[pilha.length - 1].filhos += inclusivo;
      registrar(arquivo, inclusivo, quadro.filhos, inicio);
    }
  }

  function carregarMedindo(pedido, pai, ehPrincipal) {
    const arquivo = resolver(pedido, pai);
    const jaCarregado = !arquivo || path.isAbsolute(arquivo) === false || Module._cache[arquivo];
    const original = () => originalDoCarregamento.call(Module, pedido, pai, ehPrincipal);
    return jaCarregado ? original() : medir(arquivo, original);
  }

  return {
    ligar() { Module._load = carregarMedindo; },
    desligar() { Module._load = originalDoCarregamento; },
    resultado: () => ({ arquivos, pacotes }),
    limites: () => ({ ...limites }),
  };
}

module.exports = { criarMedidorDeRequires, nomeDoPacote, nomeRelativo };
