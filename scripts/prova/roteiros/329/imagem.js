'use strict';

const fs = require('fs');
const zlib = require('zlib');

const ASSINATURA = 8;
const CANAIS_POR_TIPO = { 2: 3, 6: 4 };

const paeth = (a, b, c) => {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
};

const FILTROS = [
  () => 0,
  (a) => a,
  (_a, b) => b,
  (a, b) => (a + b) >> 1,
  paeth,
];

function blocos(arquivo) {
  const bytes = fs.readFileSync(arquivo);
  const lidos = [];
  for (let posicao = ASSINATURA; posicao < bytes.length;) {
    const tamanho = bytes.readUInt32BE(posicao);
    lidos.push({ tipo: bytes.toString('ascii', posicao + 4, posicao + 8), dados: bytes.subarray(posicao + 8, posicao + 8 + tamanho) });
    posicao += 12 + tamanho;
  }
  return lidos;
}

function desfiltrar(cru, { largura, altura, canais }, bytesPorPixel = canais) {
  const passo = largura * bytesPorPixel;
  const saida = Buffer.alloc(passo * altura);
  for (let y = 0; y < altura; y++) {
    const filtro = FILTROS[cru[y * (passo + 1)]];
    for (let x = 0; x < passo; x++) {
      const esquerda = x >= bytesPorPixel ? saida[y * passo + x - bytesPorPixel] : 0;
      const acima = y > 0 ? saida[(y - 1) * passo + x] : 0;
      const diagonal = x >= bytesPorPixel && y > 0 ? saida[(y - 1) * passo + x - bytesPorPixel] : 0;
      saida[y * passo + x] = (cru[y * (passo + 1) + 1 + x] + filtro(esquerda, acima, diagonal)) & 255;
    }
  }
  return saida;
}

function bytesAltos(dados, bytesPorAmostra) {
  return Buffer.from(dados.filter((_byte, indice) => indice % bytesPorAmostra === 0));
}

function lerPng(arquivo) {
  const lidos = blocos(arquivo);
  const cabecalho = lidos.find((bloco) => bloco.tipo === 'IHDR').dados;
  const forma = { largura: cabecalho.readUInt32BE(0), altura: cabecalho.readUInt32BE(4), canais: CANAIS_POR_TIPO[cabecalho[9]] };
  const cru = zlib.inflateSync(Buffer.concat(lidos.filter((bloco) => bloco.tipo === 'IDAT').map((bloco) => bloco.dados)));
  const bytesPorAmostra = cabecalho[8] / 8;
  return { ...forma, dados: bytesAltos(desfiltrar(cru, forma, forma.canais * bytesPorAmostra), bytesPorAmostra) };
}

function pixelsDiferentes(arquivoA, arquivoB) {
  const [a, b] = [lerPng(arquivoA), lerPng(arquivoB)];
  if (a.largura !== b.largura || a.altura !== b.altura) return { diferentes: Infinity, total: a.largura * a.altura };
  let diferentes = 0;
  for (let indice = 0; indice < a.dados.length; indice += a.canais) {
    if (a.dados.compare(b.dados, indice, indice + a.canais, indice, indice + a.canais) !== 0) diferentes++;
  }
  return { diferentes, total: a.largura * a.altura };
}

module.exports = { lerPng, pixelsDiferentes };
