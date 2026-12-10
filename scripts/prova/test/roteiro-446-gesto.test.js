'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const CASA_DE_VERDADE = os.userInfo().homedir;

function automacaoDeMentira(pasta) {
  const registro = path.join(pasta, 'chamada.txt');
  fs.copyFileSync(path.join(RAIZ, 'iphone', 'automacao-de-prova', 'iphone.sh'), path.join(pasta, 'iphone.sh'));
  fs.mkdirSync(path.join(pasta, 'venv', 'bin'), { recursive: true });
  const python = path.join(pasta, 'venv', 'bin', 'python');
  fs.writeFileSync(python, `#!/bin/bash\nprintf '%s\\n' "HOME=$HOME" "$@" > '${registro}'\n`);
  fs.chmodSync(python, 0o755);
  return registro;
}

test('o toque do roteiro 446 usa a chave, o pino e o host 127.0.0.1 da casa de verdade, mesmo com o HOME do lote', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-gesto-446-'));
  const ambienteAntes = { ...process.env };
  try {
    const registro = automacaoDeMentira(pasta);
    Object.assign(process.env, {
      HOME: path.join(pasta, 'lote', 'casa'),
      IPHONE_AUTO_DIR: pasta,
      NOVA_LOTE_RAIZ: RAIZ
    });
    delete process.env.IPHONE_SSH_HOST;
    const { gesto } = require('../roteiros/446-aparelho.js');
    gesto('tap', 621, 1950);
    const chamada = fs.readFileSync(registro, 'utf8').trim().split('\n');
    assert.strictEqual(chamada[0], `HOME=${CASA_DE_VERDADE}`);
    assert.strictEqual(chamada[chamada.indexOf('-i') + 1], path.join(CASA_DE_VERDADE, '.ssh', 'id_ed25519'));
    assert.ok(chamada.includes(`UserKnownHostsFile=${path.join(CASA_DE_VERDADE, '.ssh', 'known_hosts_iphone')}`));
    assert.strictEqual(chamada[chamada.indexOf('--') + 1], '127.0.0.1');
  } finally {
    for (const nome of Object.keys(process.env)) if (!(nome in ambienteAntes)) delete process.env[nome];
    Object.assign(process.env, ambienteAntes);
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('o arraste do roteiro 446 vai da esquerda para a direita, da FOTO para o VÍDEO, na mesma altura', () => {
  const { ARRASTE_DA_FOTO_PARA_O_VIDEO: [xInicial, yInicial, xFinal, yFinal] } = require('../roteiros/446-aparelho.js');
  assert.ok(xInicial < xFinal, `o dedo sai em x=${xInicial} e chega em x=${xFinal}`);
  assert.strictEqual(yInicial, yFinal);
});

test('depois de gravar, o roteiro 446 arrasta de volta, da direita para a esquerda, e a Câmera volta para a FOTO', () => {
  const { ARRASTE_DA_FOTO_PARA_O_VIDEO: [xInicial, yInicial, xFinal, yFinal], ARRASTE_DO_VIDEO_PARA_A_FOTO } = require('../roteiros/446-aparelho.js');
  assert.deepStrictEqual(ARRASTE_DO_VIDEO_PARA_A_FOTO, [xFinal, yFinal, xInicial, yInicial]);
});

test('o arraste do roteiro 446 anda metade dos 600 px que levaram a FOTO dois modos adiante', () => {
  const { ARRASTE_DA_FOTO_PARA_O_VIDEO: [xInicial, , xFinal] } = require('../roteiros/446-aparelho.js');
  assert.strictEqual(xFinal - xInicial, 300);
});

function telaComObturador(miolo) {
  const largura = 1242;
  const altura = 2208;
  const dados = Buffer.alloc(largura * altura * 4);
  for (let y = 1930; y < 2150; y++) {
    for (let x = 510; x < 735; x++) {
      const raio = Math.hypot(x - 621, y - 2039);
      const cor = raio <= 75 ? miolo : raio >= 84 && raio <= 99 ? [255, 255, 255] : null;
      if (cor) dados.set([...cor, 255], (y * largura + x) * 4);
    }
  }
  return { largura, altura, canais: 4, dados };
}

test('o roteiro 446 lê o miolo do obturador da Câmera do iPhone 8 Plus, não o anel branco em volta, e só grava com o vermelho do VÍDEO', () => {
  const { corDoObturador } = require('../roteiros/446-aparelho.js');
  assert.deepStrictEqual(corDoObturador(telaComObturador([226, 71, 62])), { r: 226, g: 71, b: 62, deVideo: true });
  assert.strictEqual(corDoObturador(telaComObturador([255, 255, 255])).deVideo, false);
  assert.strictEqual(corDoObturador(telaComObturador([40, 40, 40])).deVideo, false);
});

test('a gravação do roteiro 446 só passa perto de 30 qps, e a câmera lenta de 120 ou 240 qps falha', () => {
  const { perto30Qps } = require('../roteiros/446-aparelho.js');
  for (const qps of [27, 29.97, 30, 33]) assert.strictEqual(perto30Qps(qps), true, `${qps} qps`);
  for (const qps of [15, 26.9, 33.1, 60, 120, 240]) assert.strictEqual(perto30Qps(qps), false, `${qps} qps`);
});

function pngDe16Bits(pasta, largura, linhas) {
  const zlib = require('zlib');
  const bloco = (tipo, dados) => {
    const tamanho = Buffer.alloc(4);
    tamanho.writeUInt32BE(dados.length);
    return Buffer.concat([tamanho, Buffer.from(tipo, 'ascii'), dados, Buffer.alloc(4)]);
  };
  const cabecalho = Buffer.alloc(13);
  cabecalho.writeUInt32BE(largura, 0);
  cabecalho.writeUInt32BE(linhas.length, 4);
  cabecalho[8] = 16;
  cabecalho[9] = 2;
  const passo = largura * 6;
  const filtradas = linhas.map((cores) => {
    const cru = Buffer.alloc(passo);
    cores.forEach((cor, x) => cor.forEach((valor, canal) => cru.writeUInt16BE(valor * 257, x * 6 + canal * 2)));
    const linha = Buffer.alloc(passo + 1, 1);
    for (let i = 0; i < passo; i++) linha[i + 1] = (cru[i] - (i >= 6 ? cru[i - 6] : 0)) & 255;
    return linha;
  });
  const arquivo = path.join(pasta, 'tela-16-bits.png');
  fs.writeFileSync(arquivo, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    bloco('IHDR', cabecalho),
    bloco('IDAT', zlib.deflateSync(Buffer.concat(filtradas))),
    bloco('IEND', Buffer.alloc(0))
  ]));
  return arquivo;
}

test('o roteiro 446 lê a captura do iPhone, que é PNG RGB de 16 bits por canal', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-png-446-'));
  try {
    const linhas = [
      [[10, 200, 30], [255, 59, 48], [0, 0, 0]],
      [[255, 255, 255], [40, 40, 40], [255, 59, 48]]
    ];
    const { lerPng } = require('../roteiros/329/imagem');
    const png = lerPng(pngDe16Bits(pasta, 3, linhas));
    assert.deepStrictEqual({ largura: png.largura, altura: png.altura, canais: png.canais }, { largura: 3, altura: 2, canais: 3 });
    assert.deepStrictEqual([...png.dados], linhas.flat(2));
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});
