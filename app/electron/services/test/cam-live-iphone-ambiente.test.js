'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { PassThrough } = require('stream');

const { AmbienteDaFonte, blocoSemSom } = require('../cam-live-iphone-ambiente');
const { FilaDePcm } = require('../cam-live-iphone-pcm-fila');
const { UsbMedia } = require('../cam-live-iphone-midia');
const { enviarPcm } = require('../cam-live-iphone-pcm');

const TAXA = 48000;
const AMOSTRAS_POR_BLOCO = 1024;

function seno(amostras, amplitude = 12000, inicio = 0) {
  const bloco = Buffer.alloc(amostras * 2);
  for (let i = 0; i < amostras; i++) bloco.writeInt16LE(Math.round(Math.sin(((inicio + i) * 2 * Math.PI * 440) / TAXA) * amplitude), i * 2);
  return bloco;
}

function nivelMedio(bytes) {
  let soma = 0;
  for (let i = 0; i < bytes.length; i += 2) soma += Math.abs(bytes.readInt16LE(i)) / 32768;
  return soma / (bytes.length / 2);
}

function picoAbsoluto(bytes) {
  let pico = 0;
  for (let i = 0; i < bytes.length; i += 2) pico = Math.max(pico, Math.abs(bytes.readInt16LE(i)));
  return pico;
}

function maiorSalto(bytes) {
  let salto = 0;
  for (let i = 2; i < bytes.length; i += 2) salto = Math.max(salto, Math.abs(bytes.readInt16LE(i) - bytes.readInt16LE(i - 2)));
  return salto;
}

function passar(ambiente, blocos) {
  return Buffer.concat(Array.from({ length: blocos }, () => ambiente.preencher(Buffer.alloc(AMOSTRAS_POR_BLOCO * 2))));
}

test('fonte muda: o ambiente ocupa o lugar do silêncio com um chiado baixo e audível, sem estourar', () => {
  const saida = passar(new AmbienteDaFonte({ taxa: TAXA }), 60).subarray(TAXA / 2 * 2);
  const nivel = nivelMedio(saida);
  assert.ok(nivel > 0.001 && nivel < 0.02, `nível ${nivel}`);
  assert.ok(picoAbsoluto(saida) < 32768 * 0.15);
  assert.strictEqual(blocoSemSom(saida), false);
});

test('fonte muda: o chiado entra em rampa, sem degrau no primeiro bloco', () => {
  const saida = passar(new AmbienteDaFonte({ taxa: TAXA }), 4);
  assert.ok(picoAbsoluto(saida.subarray(0, 20)) <= 4);
  assert.ok(maiorSalto(saida) < 32768 * 0.02);
});

test('fonte com som: passa idêntico, sem ruído somado', () => {
  const ambiente = new AmbienteDaFonte({ taxa: TAXA });
  for (let bloco = 0; bloco < 10; bloco++) {
    const original = seno(AMOSTRAS_POR_BLOCO, 12000, bloco * AMOSTRAS_POR_BLOCO);
    assert.ok(ambiente.preencher(original).equals(original));
  }
  assert.strictEqual(ambiente.audivel, false);
});

test('o som volta a faltar no meio: o chiado sobe devagar e some quando o som volta', () => {
  const ambiente = new AmbienteDaFonte({ taxa: TAXA });
  const som = seno(AMOSTRAS_POR_BLOCO);
  assert.ok(ambiente.preencher(som).equals(som));
  const mudo = passar(ambiente, 40);
  assert.ok(picoAbsoluto(mudo.subarray(0, 40)) <= 4);
  assert.ok(nivelMedio(mudo.subarray(mudo.length - 4096)) > 0.001);
  const volta = ambiente.preencher(som);
  assert.ok(maiorSalto(volta) <= maiorSalto(som) + 32768 * 0.03);
  for (let i = 0; i < 6; i++) assert.strictEqual(ambiente.preencher(som).length, som.length);
  assert.ok(ambiente.preencher(som).equals(som));
  assert.strictEqual(ambiente.audivel, false);
});

test('a mesma semente dá o mesmo chiado e sementes diferentes não repetem', () => {
  const a = passar(new AmbienteDaFonte({ taxa: TAXA, semente: 7 }), 3);
  const b = passar(new AmbienteDaFonte({ taxa: TAXA, semente: 7 }), 3);
  const c = passar(new AmbienteDaFonte({ taxa: TAXA, semente: 8 }), 3);
  assert.ok(a.equals(b));
  assert.ok(!a.equals(c));
});

test('o chiado não tem tom: nenhum bloco de 20 ms repete o anterior', () => {
  const saida = passar(new AmbienteDaFonte({ taxa: TAXA }), 40).subarray(TAXA);
  const bloco = (n) => saida.subarray(n * 1920, (n + 1) * 1920);
  for (let n = 1; n < 10; n++) assert.ok(!bloco(n).equals(bloco(n - 1)));
});

test('blocoSemSom: tolera o ruído de dither e acusa som verdadeiro', () => {
  assert.strictEqual(blocoSemSom(Buffer.alloc(64)), true);
  const dither = Buffer.alloc(64);
  dither.writeInt16LE(6, 10); dither.writeInt16LE(-8, 20);
  assert.strictEqual(blocoSemSom(dither), true);
  dither.writeInt16LE(40, 30);
  assert.strictEqual(blocoSemSom(dither), false);
});

function servicoComEncoder({ taxa = TAXA, comAmbiente = true } = {}) {
  const gravado = [];
  const stdin = new PassThrough();
  stdin.on('data', (parte) => gravado.push(Buffer.from(parte)));
  const servico = {
    running: true, generation: 0, sampleRate: taxa, pcmBlocked: false, pcmWaiting: false, droppedPcm: 0,
    encoder: { stdin }, media: new UsbMedia(), ambiente: comAmbiente ? new AmbienteDaFonte({ taxa }) : null,
  };
  return { servico, gravado };
}

test('enviarPcm: o codificador recebe o ambiente no lugar do silêncio da fonte', async () => {
  const { servico, gravado } = servicoComEncoder();
  for (let i = 0; i < 40; i++) assert.strictEqual((await enviarPcm(servico, { data: Buffer.alloc(2048), sampleRate: TAXA })).ok, true);
  const todo = Buffer.concat(gravado);
  assert.strictEqual(todo.length, 40 * 2048);
  assert.ok(nivelMedio(todo.subarray(todo.length / 2)) > 0.001);
});

test('enviarPcm: com som na fonte o codificador recebe exatamente o som da fonte', async () => {
  const { servico, gravado } = servicoComEncoder();
  const original = seno(AMOSTRAS_POR_BLOCO);
  await enviarPcm(servico, { data: original, sampleRate: TAXA });
  assert.ok(Buffer.concat(gravado).equals(original));
});

test('enviarPcm: sem ambiente no serviço, o silêncio segue silêncio', async () => {
  const { servico, gravado } = servicoComEncoder({ comAmbiente: false });
  await enviarPcm(servico, { data: Buffer.alloc(2048), sampleRate: TAXA });
  assert.ok(Buffer.concat(gravado).equals(Buffer.alloc(2048)));
});

function pedir(porta, caminho) {
  return new Promise((resolver, rejeitar) => {
    http.get({ host: '127.0.0.1', port: porta, path: caminho }, (resposta) => {
      const partes = [];
      resposta.on('data', (parte) => partes.push(parte));
      resposta.on('end', () => resolver({ status: resposta.statusCode, corpo: Buffer.concat(partes) }));
    }).on('error', rejeitar);
  });
}

function registros(corpo) {
  const lista = [];
  for (let i = 4; i + 10 <= corpo.length; i += 10 + corpo.readUInt16BE(i + 8)) {
    lista.push({ sequencia: Number(corpo.readBigUInt64BE(i)), dados: corpo.subarray(i + 10, i + 10 + corpo.readUInt16BE(i + 8)) });
  }
  return lista;
}

test('/pcm: serve o mesmo som que foi ao codificador, em blocos numerados, depois da sequência pedida', async () => {
  const { servico, gravado } = servicoComEncoder();
  const porta = await servico.media.listen();
  try {
    for (let i = 0; i < 3; i++) await enviarPcm(servico, { data: seno(AMOSTRAS_POR_BLOCO, 9000, i * AMOSTRAS_POR_BLOCO), sampleRate: TAXA });
    const todos = await pedir(porta, servico.media.pcmPath + '?after=0');
    assert.strictEqual(todos.status, 200);
    assert.strictEqual(todos.corpo.subarray(0, 4).toString(), 'OBP1');
    const lista = registros(todos.corpo);
    assert.deepStrictEqual(lista.map((r) => r.sequencia), [1, 2, 3]);
    assert.ok(Buffer.concat(lista.map((r) => r.dados)).equals(Buffer.concat(gravado)));
    const depois = registros((await pedir(porta, servico.media.pcmPath + '?after=2')).corpo);
    assert.deepStrictEqual(depois.map((r) => r.sequencia), [3]);
    assert.strictEqual((await pedir(porta, servico.media.pcmPath + '?after=x')).status, 400);
  } finally {
    await servico.media.close();
  }
});

test('/pcm: o ambiente do silêncio também sai por ali, para o app que grava pela fila de áudio', async () => {
  const { servico } = servicoComEncoder();
  const porta = await servico.media.listen();
  try {
    for (let i = 0; i < 40; i++) await enviarPcm(servico, { data: Buffer.alloc(2048), sampleRate: TAXA });
    const lista = registros((await pedir(porta, servico.media.pcmPath + '?after=0')).corpo);
    assert.ok(lista.length > 0);
    assert.ok(nivelMedio(Buffer.concat(lista.map((r) => r.dados))) > 0.001);
  } finally {
    await servico.media.close();
  }
});

test('/pcm: fonte que não é de 48 kHz não alimenta a fila (o aparelho só troca PCM de 48 kHz)', async () => {
  const { servico } = servicoComEncoder({ taxa: 44100 });
  const porta = await servico.media.listen();
  try {
    await enviarPcm(servico, { data: seno(AMOSTRAS_POR_BLOCO), sampleRate: 44100 });
    assert.strictEqual((await pedir(porta, servico.media.pcmPath + '?after=0')).status, 503);
  } finally {
    await servico.media.close();
  }
});

test('/pcm: sem fonte ou com fonte parada, 503; o token errado não serve nada', async () => {
  const media = new UsbMedia();
  const porta = await media.listen();
  try {
    assert.strictEqual((await pedir(porta, media.pcmPath + '?after=0')).status, 503);
    assert.strictEqual((await pedir(porta, '/s/00000000000000000000000000000000/pcm?after=0')).status, 404);
  } finally {
    await media.close();
  }
});

test('FilaDePcm: guarda os 12 blocos mais novos, descarta o que passou de 200 ms e a fonte parada some em 1 s', () => {
  let agora = 1000;
  const fila = new FilaDePcm(() => agora);
  for (let i = 0; i < 15; i++) fila.guardar(Buffer.alloc(64));
  assert.deepStrictEqual(fila.blocos.map((b) => Number(b.sequence)), Array.from({ length: 12 }, (_, i) => i + 4));
  assert.deepStrictEqual(fila.lote(0n).map((b) => Number(b.sequence)), Array.from({ length: 8 }, (_, i) => i + 8));
  agora += 250;
  fila.guardar(Buffer.alloc(64));
  assert.deepStrictEqual(fila.lote(0n).map((b) => Number(b.sequence)), [16]);
  agora += 1200;
  assert.strictEqual(fila.lote(0n), null);
});

test('FilaDePcm: bloco grande vira fatias de até 4096 bytes e byte solto no fim é ignorado', () => {
  const fila = new FilaDePcm(() => 1);
  fila.guardar(Buffer.alloc(4096 * 2 + 10));
  assert.deepStrictEqual(fila.blocos.map((b) => b.data.length), [4096, 4096, 10]);
  const impar = new FilaDePcm(() => 1);
  impar.guardar(Buffer.alloc(7));
  assert.deepStrictEqual(impar.blocos.map((b) => b.data.length), [6]);
});
