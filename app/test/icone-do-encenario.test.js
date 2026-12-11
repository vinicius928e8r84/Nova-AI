'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ASSINATURA_PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const PLACA = [0x0b, 0x0b, 0x0d];
const BRASA = [0xff, 0x6a, 0x3d];
const ANIL = [0x8e, 0xa2, 0xff];
const GRADE = 512;
const HASTE = { x: 151, y: 256 };
const BARRA_DE_CIMA = { x: 320, y: 116 };
const BARRA_DO_MEIO = { x: 308, y: 254 };
const TOLERANCIA = 6;
const CONTRASTE_MINIMO = 4.5;

const ICONES_DO_APP = {
  'icon-512.png': 512,
  'icon-192.png': 192,
  'icon.png': 180,
  'nova-icon.png': 180,
  'nova-logo.png': 180,
  'nova-moon-logo.png': 180,
  'nova-logo-2.jpg': 180,
};
const ICONES_DO_WINDOWS = ['nova.ico', 'favicon.ico'];
const TAMANHOS_DO_ICO = [16, 32, 48, 64, 128, 256];
const PASTAS = ['public', 'dist'];

const lerDoApp = (pasta, nome) => fs.readFileSync(path.join(__dirname, '..', pasta, nome));

function pixelDaLinha(linha, x) {
  return [...linha.subarray(x * 4, x * 4 + 4)];
}

function paeth(a, b, c) {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

const PREDITORES = [
  () => 0,
  (esquerda) => esquerda,
  (esquerda, cima) => cima,
  (esquerda, cima) => (esquerda + cima) >> 1,
  (esquerda, cima, diagonal) => paeth(esquerda, cima, diagonal),
];

function desfiltrar(filtro, atual, anterior) {
  for (let i = 0; i < atual.length; i++) {
    const esquerda = i >= 4 ? atual[i - 4] : 0;
    const diagonal = i >= 4 ? anterior[i - 4] : 0;
    atual[i] = (atual[i] + PREDITORES[filtro](esquerda, anterior[i], diagonal)) & 255;
  }
}

function decodificarPng(buffer) {
  assert.deepStrictEqual(buffer.subarray(0, 8), ASSINATURA_PNG);
  const largura = buffer.readUInt32BE(16);
  const altura = buffer.readUInt32BE(20);
  assert.strictEqual(buffer[24], 8);
  assert.strictEqual(buffer[25], 6);
  const dados = [];
  for (let pos = 8; pos < buffer.length;) {
    const tamanho = buffer.readUInt32BE(pos);
    if (buffer.toString('latin1', pos + 4, pos + 8) === 'IDAT') dados.push(buffer.subarray(pos + 8, pos + 8 + tamanho));
    pos += 12 + tamanho;
  }
  const bruto = zlib.inflateSync(Buffer.concat(dados));
  const passo = largura * 4;
  const linhas = [];
  for (let y = 0; y < altura; y++) {
    const linha = Buffer.from(bruto.subarray(y * (passo + 1) + 1, (y + 1) * (passo + 1)));
    desfiltrar(bruto[y * (passo + 1)], linha, linhas[y - 1] || Buffer.alloc(passo));
    linhas.push(linha);
  }
  return { largura, altura, pixel: (x, y) => pixelDaLinha(linhas[y], x) };
}

function entradasDoIco(buffer) {
  assert.strictEqual(buffer.readUInt16LE(0), 0);
  assert.strictEqual(buffer.readUInt16LE(2), 1);
  return Array.from({ length: buffer.readUInt16LE(4) }, (_, i) => {
    const base = 6 + 16 * i;
    const tamanho = buffer.readUInt32LE(base + 8);
    const inicio = buffer.readUInt32LE(base + 12);
    return { lado: buffer[base] || 256, png: buffer.subarray(inicio, inicio + tamanho) };
  });
}

const pixelNaGrade = (imagem, ponto) => {
  const escala = imagem.largura / GRADE;
  return imagem.pixel(Math.floor(ponto.x * escala), Math.floor(ponto.y * escala));
};

const perto = (pixel, cor) => cor.every((canal, i) => Math.abs(pixel[i] - canal) <= TOLERANCIA);

function luminancia(cor) {
  const [r, g, b] = cor.map((canal) => {
    const c = canal / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a, b) {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
}

function confereOIconeB(imagem) {
  assert.ok(perto(pixelNaGrade(imagem, HASTE), BRASA), 'a haste é brasa');
  assert.ok(perto(pixelNaGrade(imagem, BARRA_DE_CIMA), ANIL), 'a barra de cima é anil');
  assert.ok(perto(pixelNaGrade(imagem, BARRA_DO_MEIO), ANIL), 'a barra do meio é anil');
  assert.ok(perto(pixelNaGrade(imagem, { x: 40, y: 256 }), PLACA), 'a placa é escura');
  assert.ok(imagem.pixel(0, 0)[3] < 16, 'o canto da placa é transparente');
}

for (const pasta of PASTAS) {
  for (const [nome, lado] of Object.entries(ICONES_DO_APP)) {
    test(`${pasta}/${nome} é o ícone B (E partido) em ${lado} px`, () => {
      const imagem = decodificarPng(lerDoApp(pasta, nome));
      assert.deepStrictEqual([imagem.largura, imagem.altura], [lado, lado]);
      confereOIconeB(imagem);
    });
  }

  for (const nome of ICONES_DO_WINDOWS) {
    test(`${pasta}/${nome} tem o ícone B nos tamanhos ${TAMANHOS_DO_ICO.join(', ')}`, () => {
      const entradas = entradasDoIco(lerDoApp(pasta, nome));
      assert.deepStrictEqual(entradas.map((e) => e.lado), TAMANHOS_DO_ICO);
      for (const { lado, png } of entradas) {
        const imagem = decodificarPng(png);
        assert.deepStrictEqual([imagem.largura, imagem.altura], [lado, lado]);
        confereOIconeB(imagem);
      }
    });
  }
}

test('public e dist têm os mesmos bytes em cada arquivo de ícone', () => {
  for (const nome of [...Object.keys(ICONES_DO_APP), ...ICONES_DO_WINDOWS]) {
    assert.ok(lerDoApp('public', nome).equals(lerDoApp('dist', nome)), nome);
  }
});

test('favicon.ico e nova.ico são o mesmo desenho', () => {
  assert.ok(lerDoApp('public', 'favicon.ico').equals(lerDoApp('public', 'nova.ico')));
});

test('a bandeja lê a haste e as barras sobre a placa em 16 e 32 px, com contraste de texto', () => {
  assert.ok(contraste(BRASA, PLACA) >= CONTRASTE_MINIMO);
  assert.ok(contraste(ANIL, PLACA) >= CONTRASTE_MINIMO);
  const pequenos = entradasDoIco(lerDoApp('public', 'nova.ico')).filter((e) => e.lado <= 32);
  assert.deepStrictEqual(pequenos.map((e) => e.lado), [16, 32]);
  for (const { png } of pequenos) {
    const imagem = decodificarPng(png);
    assert.ok(contraste(pixelNaGrade(imagem, HASTE), pixelNaGrade(imagem, { x: 40, y: 256 })) >= CONTRASTE_MINIMO);
  }
});

test('os nomes dos arquivos que o app e o pacote leem continuam os mesmos', () => {
  const pacote = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.strictEqual(pacote.build.mac.icon, 'public/icon-512.png');
  assert.strictEqual(pacote.build.win.icon, 'public/nova.ico');
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'nova-icon.png')));
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'dist', 'index.html'), 'utf8'), /href="\.\/icon\.png"/);
});

test('a marca da interface (marca.svg) é o desenho do ícone B sem a placa: haste em brasa e três barras em anil', () => {
  const marca = fs.readFileSync(path.join(__dirname, '..', 'dist', 'marca.svg'), 'utf8');
  assert.match(marca, /<rect x="0" y="0" width="78\.55" height="320" fill="#ff6a3d"\/>/);
  const barras = marca.match(/<path fill="#8ea2ff" d="([^"]+)"/)[1].match(/z/g);
  assert.strictEqual(barras.length, 3);
  assert.doesNotMatch(marca, /#0b0b0d/i);
  assert.doesNotMatch(marca, /#(?!ff6a3d|8ea2ff)[0-9a-f]{6}\b/i);
});
