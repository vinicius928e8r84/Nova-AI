'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { lerExif, lerFfprobe, lerResultadoDoSafari } = require('../camera/regressao/leitores');
const { verificarFoto, verificarInjecao, verificarPagina, verificarRitmo } = require('../camera/regressao/verificacoes');
const { resumir } = require('../camera/regressao/resumo');
const LIMITES = require('../camera/regressao/limites.json');

const gravado = nome => fs.readFileSync(path.join(__dirname, 'fixtures', 'regressao-camera', nome), 'utf8');
const exigindoTudo = () => {
  const copia = structuredClone(LIMITES);
  for (const limite of Object.values(copia.medidas)) {
    limite.exigido = true;
    delete limite.naoExigidoEm;
  }
  return copia;
};
const contexto = (cenario, limites = LIMITES) => ({ limites, cenario, app: 'camera' });
const estados = resultados => Object.fromEntries(resultados.map(resultado => [resultado.medida, resultado.estado]));
const amostra = (pid, emittedVideo, extras = {}) => ({ pid, emittedVideo, emittedStill: 0, emittedRecord: 0, redirected: 0, faulted: false, graphCommitFailures: 0, contextLimitHits: 0, ...extras });
const AMOSTRAS_SADIAS = [amostra(100, 0), amostra(100, 40), amostra(100, 95)];

test('a injeção sadia passa nas quatro medidas de estabilidade', () => {
  assert.deepEqual(estados(verificarInjecao(contexto('camera-abrir-e-fechar'), AMOSTRAS_SADIAS)), { E0: 'passou', E1: 'passou', E2: 'passou', E3: 'passou' });
});

test('os contadores parados com a câmera aberta derrubam E0: a injeção caiu', () => {
  const parada = [amostra(100, 7), amostra(100, 7), amostra(100, 7)];
  const resultados = verificarInjecao(contexto('camera-abrir-e-fechar'), parada);
  assert.equal(estados(resultados).E0, 'falhou');
  assert.match(resultados[0].detalhe, /0 quadro/);
});

test('o serviço de mídia que reinicia (outro pid) derruba E1 e soma os quadros dos dois pids em E0', () => {
  const reiniciou = [amostra(100, 0), amostra(100, 10), amostra(200, 0), amostra(200, 5)];
  const resultados = verificarInjecao(contexto('camera-video-traseiro'), reiniciou);
  assert.equal(estados(resultados).E1, 'falhou');
  assert.match(resultados[0].detalhe, /^15 quadro/);
  assert.match(resultados[1].detalhe, /100, 200/);
});

test('o reinício nas aberturas rápidas do Safari é "ainda não exigido" e aponta o ticket', () => {
  const reiniciou = [amostra(100, 0), amostra(100, 10), amostra(200, 3)];
  const resultados = verificarInjecao(contexto('safari-aberturas-rapidas'), reiniciou);
  assert.equal(estados(resultados).E1, 'ainda-nao-exigido');
  assert.match(resultados[1].detalhe, /ainda não exigido: #432/);
});

test('a marca de falha presa derruba E2 e falha de commit ou limite de contextos derruba E3', () => {
  const presa = [...AMOSTRAS_SADIAS, amostra(100, 120, { faulted: true })];
  assert.equal(estados(verificarInjecao(contexto('camera-abrir-e-fechar'), presa)).E2, 'falhou');
  const commit = [...AMOSTRAS_SADIAS, amostra(100, 120, { graphCommitFailures: 1 })];
  assert.equal(estados(verificarInjecao(contexto('camera-abrir-e-fechar'), commit)).E3, 'falhou');
  const limite = [...AMOSTRAS_SADIAS, amostra(100, 120, { contextLimitHits: 2 })];
  assert.equal(estados(verificarInjecao(contexto('camera-abrir-e-fechar'), limite)).E3, 'falhou');
});

test('sem nenhuma leitura do estado da ponte, as quatro medidas falham', () => {
  assert.deepEqual(estados(verificarInjecao(contexto('instagram-abrir-a-camera'), [])), { E0: 'falhou', E1: 'falhou', E2: 'falhou', E3: 'falhou' });
});

test('a foto real tem os 14 campos, o modelo da lente e o MakerNote: tudo passa', () => {
  const exif = lerExif(gravado('exif-traseira-sem-injecao.txt'));
  assert.deepEqual(estados(verificarFoto(contexto('camera-foto-traseira'), { camera: 'traseira', exif })), { F2a: 'passou', F2b: 'passou', F2c: 'passou', F2d: 'passou' });
});

test('a foto injetada de hoje perde os 14 campos, a lente e o MakerNote, mas F2 ainda não é exigido', () => {
  const exif = lerExif(gravado('exif-traseira-com-injecao.txt'));
  const resultados = verificarFoto(contexto('camera-foto-traseira'), { camera: 'traseira', exif });
  assert.deepEqual(estados(resultados), { F2a: 'ainda-nao-exigido', F2b: 'ainda-nao-exigido', F2c: 'ainda-nao-exigido', F2d: 'passou' });
  assert.match(resultados[0].detalhe, /faltam 14: .*ExposureTime.*WhiteBalance/);
  assert.match(resultados[1].detalhe, /iPhone 8 Plus back camera/);
  assert.match(resultados[2].detalhe, /^16 chave/);
});

test('com F2 exigido, a mesma foto injetada falha em F2a, F2b e F2c, e a identidade segue passando', () => {
  const exif = lerExif(gravado('exif-traseira-com-injecao.txt'));
  const resultados = verificarFoto(contexto('camera-foto-traseira', exigindoTudo()), { camera: 'traseira', exif });
  assert.deepEqual(estados(resultados), { F2a: 'falhou', F2b: 'falhou', F2c: 'falhou', F2d: 'passou' });
});

test('a lente frontal é a da frontal, e a lente da traseira numa foto frontal falha com F2 exigido', () => {
  const frontal = lerExif(gravado('exif-frontal-sem-injecao.txt'));
  assert.equal(estados(verificarFoto(contexto('camera-foto-frontal', exigindoTudo()), { camera: 'frontal', exif: frontal })).F2b, 'passou');
  const traseira = lerExif(gravado('exif-traseira-sem-injecao.txt'));
  assert.equal(estados(verificarFoto(contexto('camera-foto-frontal', exigindoTudo()), { camera: 'frontal', exif: traseira })).F2b, 'falhou');
});

test('a identidade da foto (marca, modelo, orientação, horário) é exigida desde já', () => {
  const exif = lerExif(gravado('exif-traseira-sem-injecao.txt'));
  exif.delete('{TIFF}.Orientation');
  exif.set('{TIFF}.Model', 'iPhone 14');
  const resultado = verificarFoto(contexto('camera-foto-traseira'), { camera: 'traseira', exif }).find(item => item.medida === 'F2d');
  assert.equal(resultado.estado, 'falhou');
  assert.match(resultado.detalhe, /\{TIFF\}\.Model.*\{TIFF\}\.Orientation/);
});

test('a foto frontal sem arquivo é "ainda não exigido: #438"; a traseira sem arquivo falha em F2d', () => {
  const frontal = verificarFoto(contexto('camera-foto-frontal'), { camera: 'frontal', exif: null });
  assert.equal(estados(frontal).F2d, 'ainda-nao-exigido');
  assert.match(frontal[3].detalhe, /#438/);
  assert.equal(estados(verificarFoto(contexto('camera-foto-traseira'), { camera: 'traseira', exif: null })).F2d, 'falhou');
});

test('o ffprobe gravado: 30 quadros por segundo passa; 13,3 com a injeção de hoje é "ainda não exigido"', () => {
  const real = lerFfprobe(gravado('ffprobe-real.txt'));
  assert.equal(real.quadrosPorSegundo, 30);
  assert.equal(estados(verificarRitmo(contexto('camera-video-traseiro'), real)).F1a, 'passou');
  const injetado = lerFfprobe(gravado('ffprobe-injetado.txt'));
  assert.equal(Math.round(injetado.quadrosPorSegundo * 10) / 10, 13.3);
  assert.equal(estados(verificarRitmo(contexto('camera-video-traseiro'), injetado)).F1a, 'ainda-nao-exigido');
});

test('com F1 exigido, o vídeo a 13,3 quadros por segundo falha e o detalhe diz o valor e o mínimo', () => {
  const resultado = verificarRitmo(contexto('camera-video-traseiro', exigindoTudo()), lerFfprobe(gravado('ffprobe-injetado.txt')))[0];
  assert.equal(resultado.estado, 'falhou');
  assert.match(resultado.detalhe, /13\.3 quadros por segundo.*mínimo 28/);
});

test('vídeo que não saiu, ou ffprobe sem medida, falha com F1 exigido', () => {
  assert.equal(verificarRitmo(contexto('camera-video-traseiro', exigindoTudo()), null)[0].estado, 'falhou');
  assert.deepEqual(lerFfprobe('nb_read_frames=N/A\nduration=N/A\n'), { quadros: 0, duracao: 0, quadrosPorSegundo: 0 });
});

const ciclo = (i, fps = 29.7) => ({ t: i * 1000, tipo: 'ciclo', i, largura: 480, altura: 640, fps, muda: false, estado: 'live' });
const pagina = (...eventos) => ({ modo: 'ciclos', lado: 'environment', eventos: [...eventos, { t: 9999, tipo: 'fim' }] });

test('a página do Safari que termina os ciclos com quadros passa em E5', () => {
  const resultado = pagina(ciclo(1), ciclo(2), ciclo(3));
  assert.equal(verificarPagina(contexto('safari-aberturas-espacadas'), { resultado, vezes: 3 })[0].estado, 'passou');
});

test('a câmera que cai no meio dos ciclos (sem-quadro, erro, ciclo a menos) falha em E5 com o motivo', () => {
  const resultado = pagina(ciclo(1), { t: 2000, tipo: 'sem-quadro', depois: 0 }, ciclo(2, 0), { t: 3000, tipo: 'erro', i: 3, nome: 'NotReadableError', mensagem: 'sem resposta em 2000 ms' });
  const [item] = verificarPagina(contexto('safari-aberturas-espacadas'), { resultado, vezes: 3 });
  assert.equal(item.estado, 'falhou');
  assert.match(item.detalhe, /sem-quadro.*erro no ciclo 3 \(sem resposta em 2000 ms\).*2 de 3 ciclos.*ciclo sem quadros/);
});

test('sem resultado da página, ou sem o evento fim, E5 falha; nas aberturas rápidas é "ainda não exigido: #432"', () => {
  assert.equal(verificarPagina(contexto('safari-aberturas-espacadas'), { resultado: null, vezes: 3 })[0].estado, 'falhou');
  const semFim = { eventos: [ciclo(1)] };
  assert.match(verificarPagina(contexto('safari-aberturas-espacadas'), { resultado: semFim, vezes: 1 })[0].detalhe, /não chegou ao fim/);
  const [rapido] = verificarPagina(contexto('safari-aberturas-rapidas'), { resultado: null, vezes: 10 });
  assert.equal(rapido.estado, 'ainda-nao-exigido');
});

test('a última linha do arquivo da página é o resultado; texto que não é JSON dá nulo', () => {
  const linhas = `${JSON.stringify(pagina(ciclo(1)))}\n${JSON.stringify(pagina(ciclo(1), ciclo(2)))}\n`;
  assert.equal(lerResultadoDoSafari(linhas).eventos.length, 3);
  assert.equal(lerResultadoDoSafari('lixo\n'), null);
  assert.equal(lerResultadoDoSafari(''), null);
});

test('o resumo sai com 1 quando alguma medida falha e com 0 quando só há "ainda não exigido" e "não deu"', () => {
  const passou = { app: 'camera', cenario: 'a', medida: 'E0', estado: 'passou', detalhe: 'ok' };
  const adiado = { app: 'camera', cenario: 'a', medida: 'F1a', estado: 'ainda-nao-exigido', detalhe: '13.3 (ainda não exigido: #433)' };
  const naoDeu = { app: 'tiktok', cenario: 'tiktok-abrir-a-camera', medida: null, estado: 'nao-deu', detalhe: 'falta calibrar o toque tiktok.botaoMais' };
  const falhou = { app: 'camera', cenario: 'a', medida: 'E1', estado: 'falhou', detalhe: 'pid(s) vistos: 1, 2' };
  assert.equal(resumir([passou, adiado, naoDeu]).codigo, 0);
  const comFalha = resumir([passou, adiado, naoDeu, falhou]);
  assert.equal(comFalha.codigo, 1);
  assert.deepEqual(comFalha.linhas, [
    'ok | a | E0 | ok',
    'ainda não exigido | a | F1a | 13.3 (ainda não exigido: #433)',
    'NÃO DEU | tiktok-abrir-a-camera | falta calibrar o toque tiktok.botaoMais',
    'FALHOU | a | E1 | pid(s) vistos: 1, 2',
    '1 passaram, 1 falharam, 1 ainda não exigidas, 1 não rodaram',
  ]);
});

test('uma medida sem limite em limites.json é erro, não passa em silêncio', () => {
  assert.throws(() => verificarRitmo({ limites: { medidas: {} }, cenario: 'x', app: 'camera' }, null), /F1a não tem limite/);
});

test('todo limite exigido tem a base escrita, e todo limite adiado diz o ticket que o entrega', () => {
  for (const [medida, limite] of Object.entries(LIMITES.medidas)) {
    assert.ok(limite.base && limite.descricao, `${medida} sem base ou descrição`);
    if (limite.exigido === false) assert.match(limite.entrega, /^#\d+$/, `${medida} adiada sem ticket`);
  }
});
