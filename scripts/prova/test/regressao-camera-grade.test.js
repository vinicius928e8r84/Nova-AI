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

function criarPng(largura, altura, canais) {
  const tipoDeCor = canais === 4 ? 6 : 2;
  const linhas = Array.from({ length: altura }, (_, y) => Buffer.from(Array.from({ length: largura * canais }, (_, i) => (y * 7 + i * 3) & 255)));
  const cabecalho = Buffer.alloc(13);
  cabecalho.writeUInt32BE(largura, 0);
  cabecalho.writeUInt32BE(altura, 4);
  cabecalho.set([8, tipoDeCor, 0, 0, 0], 8);
  return { linhas, arquivo: Buffer.concat([ASSINATURA, bloco('IHDR', cabecalho), bloco('IDAT', zlib.deflateSync(Buffer.concat(filtrar(linhas, canais)))), bloco('IEND', Buffer.alloc(0))]) };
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

function desenharGrade(canais, largura, altura, passo) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-grade-'));
  const entrada = path.join(pasta, 'entrada.png');
  const saida = path.join(pasta, 'saida.png');
  const { linhas, arquivo } = criarPng(largura, altura, canais);
  fs.writeFileSync(entrada, arquivo);
  const resposta = spawnSync('python3', ['-I', GRADE, entrada, saida, String(passo)], { encoding: 'utf8' });
  return { resposta, linhas, saida, pasta };
}

test('a grade mantém o tamanho, pinta as linhas e deixa o resto da captura como estava (RGB e RGBA, os cinco filtros do PNG)', () => {
  for (const canais of [3, 4]) {
    const { resposta, linhas, saida } = desenharGrade(canais, 130, 120, 10);
    assert.equal(resposta.status, 0, resposta.stderr);
    assert.match(resposta.stdout, /130x120 grade de 10 px/);
    const { largura, altura, pixels } = lerPixels(fs.readFileSync(saida));
    assert.deepEqual([largura, altura], [130, 120]);
    assert.deepEqual([...pixels[50].subarray(95 * 3, 95 * 3 + 3)], [0, 90, 255]);
    assert.deepEqual([...pixels[70].subarray(100 * 3, 100 * 3 + 3)], [255, 0, 0]);
    const original = [...linhas[75]].filter((_, i) => i % canais < 3);
    assert.deepEqual([...pixels[75].subarray(65 * 3, 65 * 3 + 3)], original.slice(65 * 3, 65 * 3 + 3));
  }
});

test('os números dos eixos aparecem em amarelo no topo e na esquerda', () => {
  const { saida } = desenharGrade(3, 260, 260, 100);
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

test('arquivo que não é PNG de 8 bits sai com erro e diz o motivo', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-grade-'));
  fs.writeFileSync(path.join(pasta, 'a.png'), 'texto');
  const resposta = spawnSync('python3', ['-I', GRADE, path.join(pasta, 'a.png'), path.join(pasta, 'b.png'), '100'], { encoding: 'utf8' });
  assert.notEqual(resposta.status, 0);
  assert.match(resposta.stderr, /o arquivo não é PNG/);
});
