'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');

const GRADE = path.join(__dirname, '..', 'camera', 'regressao', 'grade.py');
const ASSINATURA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function bloco(tipo, corpo) {
  const cabeca = Buffer.alloc(4);
  cabeca.writeUInt32BE(corpo.length);
  const dentro = Buffer.concat([Buffer.from(tipo), corpo]);
  const fim = Buffer.alloc(4);
  fim.writeUInt32BE(crc32(dentro));
  return Buffer.concat([cabeca, dentro, fim]);
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
};

function filtrar(linhas, canais) {
  return linhas.map((linha, y) => {
    const tipo = y % 5;
    const anterior = y ? linhas[y - 1] : Buffer.alloc(linha.length);
    const saida = Buffer.from(linha.map((valor, i) => {
      const esquerda = i >= canais ? linha[i - canais] : 0;
      const cima = anterior[i];
      const diagonal = i >= canais ? anterior[i - canais] : 0;
      return (valor - [0, esquerda, cima, (esquerda + cima) >> 1, paeth(esquerda, cima, diagonal)][tipo]) & 255;
    }));
    return Buffer.concat([Buffer.from([tipo]), saida]);
  });
}

const PASSADAS_DO_ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

const amostrasEm16Bits = linha => Buffer.from([...linha].flatMap(valor => [valor, (valor * 13) & 255]));

function recortarAPassada(linhas, canais, [x0, y0, dx, dy]) {
  const recorte = [];
  for (let y = y0; y < linhas.length; y += dy) {
    const pixels = [];
    for (let x = x0; x * canais < linhas[y].length; x += dx) pixels.push(...linhas[y].subarray(x * canais, (x + 1) * canais));
    if (pixels.length) recorte.push(Buffer.from(pixels));
  }
  return recorte;
}

function dadosDaImagem(linhas, canais, { profundidade, entrelacado }) {
  const bytesPorPixel = canais * profundidade / 8;
  const naProfundidade = profundidade === 16 ? linhas.map(amostrasEm16Bits) : linhas;
  const passadas = entrelacado ? PASSADAS_DO_ADAM7 : [[0, 0, 1, 1]];
  return Buffer.concat(passadas.flatMap(passada => filtrar(recortarAPassada(naProfundidade, bytesPorPixel, passada), bytesPorPixel)));
}

function criarPng(largura, altura, canais, formato = { profundidade: 8, entrelacado: 0 }) {
  const tipoDeCor = canais === 4 ? 6 : 2;
  const linhas = Array.from({ length: altura }, (_, y) => Buffer.from(Array.from({ length: largura * canais }, (_, i) => (y * 7 + i * 3) & 255)));
  const cabecalho = Buffer.alloc(13);
  cabecalho.writeUInt32BE(largura, 0);
  cabecalho.writeUInt32BE(altura, 4);
  cabecalho.set([formato.profundidade, tipoDeCor, 0, 0, formato.entrelacado], 8);
  return { linhas, arquivo: Buffer.concat([ASSINATURA, bloco('IHDR', cabecalho), bloco('IDAT', zlib.deflateSync(dadosDaImagem(linhas, canais, formato))), bloco('IEND', Buffer.alloc(0))]) };
}

function lerPixels(arquivo) {
  const largura = arquivo.readUInt32BE(16);
  const altura = arquivo.readUInt32BE(20);
  const dados = zlib.inflateSync(Buffer.concat(arquivoIDAT(arquivo)));
  const pixels = Array.from({ length: altura }, (_, y) => dados.subarray(y * (largura * 3 + 1) + 1, (y + 1) * (largura * 3 + 1)));
  return { largura, altura, pixels };
}

function arquivoIDAT(arquivo) {
  const partes = [];
  for (let posicao = 8; posicao < arquivo.length;) {
    const tamanho = arquivo.readUInt32BE(posicao);
    if (arquivo.toString('latin1', posicao + 4, posicao + 8) === 'IDAT') partes.push(arquivo.subarray(posicao + 8, posicao + 8 + tamanho));
    posicao += 12 + tamanho;
  }
  return partes;
}

function desenharGrade({ canais, largura, altura, formato }, passo) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-grade-'));
  const entrada = path.join(pasta, 'entrada.png');
  const saida = path.join(pasta, 'saida.png');
  const { linhas, arquivo } = criarPng(largura, altura, canais, formato);
  fs.writeFileSync(entrada, arquivo);
  const resposta = spawnSync('python3', ['-I', GRADE, entrada, saida, String(passo)], { encoding: 'utf8' });
  return { resposta, linhas, saida, pasta };
}

function conferirAGrade(canais, formato) {
  const { resposta, linhas, saida } = desenharGrade({ canais, largura: 130, altura: 121, formato }, 10);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.match(resposta.stdout, /130x121 grade de 10 px/);
  const { largura, altura, pixels } = lerPixels(fs.readFileSync(saida));
  assert.deepEqual([largura, altura], [130, 121]);
  assert.deepEqual([...pixels[50].subarray(95 * 3, 95 * 3 + 3)], [0, 90, 255]);
  assert.deepEqual([...pixels[70].subarray(100 * 3, 100 * 3 + 3)], [255, 0, 0]);
  for (const [y, x] of [[75, 65], [76, 65], [72, 64], [84, 68], [86, 62], [119, 129]]) {
    const original = [...linhas[y]].filter((_, i) => i % canais < 3);
    assert.deepEqual([...pixels[y].subarray(x * 3, x * 3 + 3)], original.slice(x * 3, x * 3 + 3), `pixel ${x},${y}`);
  }
}

test('a grade mantém o tamanho, pinta as linhas e deixa o resto da captura como estava (RGB e RGBA, os cinco filtros do PNG)', () => {
  for (const canais of [3, 4]) conferirAGrade(canais, { profundidade: 8, entrelacado: 0 });
});

test('a captura de 16 bits ou entrelaçada (Adam7) vira RGB de 8 bits com a grade, sem perder pixel', () => {
  for (const canais of [3, 4]) {
    for (const formato of [{ profundidade: 16, entrelacado: 0 }, { profundidade: 8, entrelacado: 1 }, { profundidade: 16, entrelacado: 1 }]) conferirAGrade(canais, formato);
  }
});

test('PNG em tons de cinza ou paleta sai com erro e diz os formatos aceitos', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-grade-'));
  const { arquivo } = criarPng(4, 4, 3);
  arquivo[25] = 3;
  fs.writeFileSync(path.join(pasta, 'a.png'), arquivo);
  const resposta = spawnSync('python3', ['-I', GRADE, path.join(pasta, 'a.png'), path.join(pasta, 'b.png'), '100'], { encoding: 'utf8' });
  assert.notEqual(resposta.status, 0);
  assert.match(resposta.stderr, /só PNG RGB ou RGBA, de 8 ou 16 bits/);
});

test('os números dos eixos aparecem em amarelo no topo e na esquerda', () => {
  const { saida } = desenharGrade({ canais: 3, largura: 260, altura: 260 }, 100);
  const { pixels } = lerPixels(fs.readFileSync(saida));
  const ehAmarelo = (y, x) => [...pixels[y].subarray(x * 3, x * 3 + 3)].join() === '255,255,0';
  const amarelos = ({ y0, y1, x0, x1 }) => {
    let achados = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) achados += ehAmarelo(y, x);
    return achados;
  };
  assert.ok(amarelos({ y0: 0, y1: 25, x0: 100, x1: 160 }) > 0, 'rótulo do x=100');
  assert.ok(amarelos({ y0: 100, y1: 130, x0: 0, x1: 60 }) > 0, 'rótulo do y=100');
});

test('arquivo que não é PNG sai com erro e diz o motivo', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-grade-'));
  fs.writeFileSync(path.join(pasta, 'a.png'), 'texto');
  const resposta = spawnSync('python3', ['-I', GRADE, path.join(pasta, 'a.png'), path.join(pasta, 'b.png'), '100'], { encoding: 'utf8' });
  assert.notEqual(resposta.status, 0);
  assert.match(resposta.stderr, /o arquivo não é PNG/);
});
