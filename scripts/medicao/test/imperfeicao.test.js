'use strict';

const test = require('node:test');
const assert = require('node:assert');
const medicao = require('../imperfeicao');
const { lerArgumentos, pontoDaTabela } = require('../imperfeicao-do-video');

const LARGURA = 480;
const ALTURA = 360;
const LADO_DA_TEXTURA = 240;
const FUNDO = 100;

function geradorComSemente(semente) {
  let estado = semente >>> 0;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 4294967296;
  };
}

function normal(aleatorio) {
  return Math.sqrt(-2 * Math.log(Math.max(aleatorio(), 1e-12))) * Math.cos(2 * Math.PI * aleatorio());
}

const textura = (x, y) => 40 * Math.sin(x / 7.3) + 30 * Math.cos(y / 5.1) + 20 * Math.sin((x + y) / 11);

function quadro({ dx = 0, dy = 0, ganho = 1, ruido = [0, 0, 0], aleatorio = Math.random }) {
  const dados = new Uint8Array(LARGURA * ALTURA * 3);
  const inicioX = (LARGURA - LADO_DA_TEXTURA) / 2, inicioY = (ALTURA - LADO_DA_TEXTURA) / 2;
  for (let y = 0; y < ALTURA; y++) {
    for (let x = 0; x < LARGURA; x++) {
      const dentro = x >= inicioX && x < inicioX + LADO_DA_TEXTURA && y >= inicioY && y < inicioY + LADO_DA_TEXTURA;
      const base = FUNDO + (dentro ? textura(x - dx, y - dy) : 0);
      for (let canal = 0; canal < 3; canal++) dados[(y * LARGURA + x) * 3 + canal] = Math.round(base * ganho + ruido[canal] * normal(aleatorio));
    }
  }
  return { largura: LARGURA, altura: ALTURA, canais: 3, dados };
}

const perto = (atual, esperado, tolerancia, rotulo) => assert.ok(Math.abs(atual - esperado) <= tolerancia, `${rotulo}: ${atual} longe de ${esperado}`);

test('o deslocamento entre dois quadros sai com fração de pixel, nos dois eixos e nos dois sentidos', () => {
  const referencia = medicao.lumaDe(quadro({}));
  for (const [dx, dy] of [[0.4, -0.3], [-1.6, 2.25], [3, 0], [0, 0]]) {
    const medido = medicao.deslocamento({ referencia, movido: medicao.lumaDe(quadro({ dx, dy })), largura: LARGURA, altura: ALTURA });
    perto(medido.dx, dx, 0.1, `dx ${dx}`);
    perto(medido.dy, dy, 0.1, `dy ${dy}`);
  }
});

test('o ruído temporal de cada canal sai do par de quadros, só nos blocos planos', () => {
  const aleatorio = geradorComSemente(11), sigma = [2, 3, 4.5];
  const anterior = quadro({ ruido: sigma, aleatorio }), atual = quadro({ ruido: sigma, aleatorio });
  const medido = medicao.ruidoTemporal(anterior, atual, medicao.lumaDe(anterior));
  medido.forEach((valor, canal) => perto(valor, sigma[canal], sigma[canal] * 0.15, `canal ${canal}`));
  const semRuido = quadro({});
  assert.deepStrictEqual(medicao.ruidoTemporal(semRuido, semRuido, medicao.lumaDe(semRuido)), [0, 0, 0]);
});

test('o tremor é o quanto a trajetória sai da média móvel; a deriva lenta não conta', () => {
  const vaiEVolta = Array.from({ length: 60 }, (_, indice) => ({ dx: indice % 2 ? -2 : 2, dy: 0 }));
  perto(medicao.tremorDosDeslocamentos(vaiEVolta).maximo, 1, 0.1, 'vai e volta de 1 px');
  const deriva = Array.from({ length: 60 }, () => ({ dx: 0.5, dy: -0.5 }));
  perto(medicao.tremorDosDeslocamentos(deriva).p95, 0, 0.01, 'deriva constante');
});

test('a exposição é a variação do brilho médio em torno da média móvel', () => {
  const medias = Array.from({ length: 90 }, (_, indice) => 120 * (indice % 2 ? 1.015 : 0.985));
  perto(medicao.exposicaoDasMedias(medias).maximo, 0.015, 0.002, 'alternando 1,5 %');
  assert.strictEqual(medicao.exposicaoDasMedias(Array(40).fill(80)).maximo, 0);
});

test('a linha da luz segue os limiares do módulo: 0,4 para cima é boa, 0,15 para baixo é pouca', () => {
  assert.deepStrictEqual([0.5, 0.4, 0.3, 0.15, 0.05].map(medicao.linhaDaLuz), ['boa', 'boa', 'entre', 'pouca', 'pouca']);
});

test('o medidor junta tremor na escala de 1080, ruído por canal, exposição e luz de uma sequência', () => {
  const aleatorio = geradorComSemente(3), medidor = medicao.criarMedidor(), sigma = [1.5, 1.5, 2];
  for (let indice = 0; indice < 48; indice++) {
    const lado = indice % 2 ? 0.5 : -0.5;
    medidor.adicionar(quadro({ dx: lado, dy: -lado, ganho: indice % 2 ? 1.01 : 0.99, ruido: sigma, aleatorio }));
  }
  const resumo = medidor.resumo('suporte');
  assert.deepStrictEqual([resumo.quadros, resumo.ladoMenor, resumo.apoio, resumo.luz], [48, 360, 'suporte', 'entre']);
  perto(resumo.tremorEmPixels.maximo, 1.5, 0.35, 'meio pixel a 360 vira 1,5 a 1080');
  resumo.ruido.forEach((valor, canal) => perto(valor, sigma[canal], 0.5, `canal ${canal}`));
  perto(resumo.exposicao.maximo, 0.01, 0.004, 'exposição de 1 %');
});

test('o desvio e a média numa região medem o grão e o brilho de um retalho', () => {
  const aleatorio = geradorComSemente(5), regiao = { x: 0, y: 0, lado: 50 };
  const comGrao = quadro({ ruido: [3, 0, 6], aleatorio });
  const desvios = medicao.desvioNaRegiao(comGrao, regiao);
  perto(desvios[0], 3, 0.4, 'vermelho');
  assert.strictEqual(desvios[1], 0);
  perto(desvios[2], 6, 0.6, 'azul');
  assert.strictEqual(medicao.mediaNaRegiao(quadro({}), regiao), FUNDO);
});

test('a linha de comando pede o vídeo, aceita só mão ou suporte e resume o ponto da tabela', () => {
  assert.deepStrictEqual(lerArgumentos(['a.mov', '--apoio', 'mao', '--quadros', '90', '--ffmpeg', '/x/ffmpeg']), { arquivo: 'a.mov', apoio: 'mao', quadros: 90, ffmpeg: '/x/ffmpeg', ffprobe: process.env.NOVA_FFPROBE || 'ffprobe' });
  assert.throws(() => lerArgumentos([]), /uso:/);
  assert.throws(() => lerArgumentos(['a.mov', '--apoio', 'tripe']), /mao ou suporte/);
  assert.throws(() => lerArgumentos(['a.mov', '--quadros', '1']), /inteiro/);
  assert.throws(() => lerArgumentos(['a.mov', '--cor', 'x']), /desconhecida/);
  const resumo = { apoio: 'suporte', luz: 'boa', tremorEmPixels: { maximo: 0.2345 }, ruido: [1.234, 1.0, 1.456], exposicao: { maximo: 0.012345 } };
  assert.deepStrictEqual(pontoDaTabela(resumo), { apoio: 'suporte', luz: 'boa', tremorEmPixelsA1080: 0.23, ruidoPorCanalEm255: [1.23, 1, 1.46], exposicao: 0.0123 });
});
