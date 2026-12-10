'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { executarCenario, executarCenarios } = require('../camera/regressao/executor');
const { CENARIOS, cenariosDos, toquesObrigatorios } = require('../camera/regressao/cenarios');
const LIMITES = require('../camera/regressao/limites.json');
const TOQUES_DO_REPOSITORIO = require('../camera/regressao/toques.json');

const gravado = nome => fs.readFileSync(path.join(__dirname, 'fixtures', 'regressao-camera', nome), 'utf8');
const MODELO = 'iPhone10,2';
const cenarioDe = id => CENARIOS.find(cenario => cenario.id === id);
const toquesTodosCom = valor => {
  const preenchidos = structuredClone(TOQUES_DO_REPOSITORIO);
  for (const modelo of Object.values(preenchidos)) for (const nome of Object.keys(modelo.toques)) modelo.toques[nome] = valor;
  return preenchidos;
};
const todosOsToques = () => toquesTodosCom([100, 200]);
const SEM_COORDENADA = toquesTodosCom(null);
const amostra = (pid, quadros) => ({ pid, emittedVideo: quadros, emittedStill: 0, emittedRecord: 0, redirected: 0, faulted: false, graphCommitFailures: 0, contextLimitHits: 0 });
const AMOSTRAS_SADIAS = [amostra(10, 0), amostra(10, 50), amostra(10, 120)];

function criarAmbiente({ amostras = AMOSTRAS_SADIAS, exif = '', ffprobe = '', pagina = '', midiaNova = 'foto.heic', falharEm } = {}) {
  const chamadas = [];
  const registrar = (nome, ...args) => {
    chamadas.push([nome, ...args]);
    if (falharEm === nome) throw new Error(`${nome} quebrou`);
  };
  let destino = null;
  return {
    chamadas,
    fechar: async processo => registrar('fechar', processo),
    abrir: async bundle => registrar('abrir', bundle),
    tocar: async (x, y) => registrar('tocar', x, y),
    esperar: async () => null,
    listarMidia: async () => ['IMG_0001.HEIC'],
    comecarAAmostrar: lista => { destino = lista; lista.push(...amostras); },
    pararDeAmostrar: async () => { destino = null; },
    trazerMidiaNova: async (antes, padrao) => {
      registrar('trazerMidiaNova', antes, String(padrao));
      return midiaNova;
    },
    lerExif: async () => exif,
    lerFfprobe: async () => ffprobe,
    abrirPagina: async consulta => registrar('abrirPagina', consulta),
    aguardarPagina: async limite => {
      registrar('aguardarPagina', limite);
      return pagina;
    },
    estaAmostrando: () => destino !== null,
  };
}

const rodar = (id, ambiente, toques = todosOsToques(), limites = LIMITES) => executarCenario(cenarioDe(id), { ambiente, modelo: MODELO, toques, limites });
const estados = resultados => resultados.map(resultado => `${resultado.medida}:${resultado.estado}`);

test('sem coordenada nos toques, o cenário que precisa de toque dá NÃO DEU e não mexe no aparelho', async () => {
  const ambiente = criarAmbiente();
  const resultados = await rodar('camera-foto-traseira', ambiente, SEM_COORDENADA);
  assert.equal(resultados.length, 1);
  assert.equal(resultados[0].estado, 'nao-deu');
  assert.equal(resultados[0].app, 'camera');
  assert.match(resultados[0].detalhe, /falta calibrar o toque camera\.modoFoto, camera\.obturador/);
  assert.deepEqual(resultados[0].toquesQueFaltam, ['camera.modoFoto', 'camera.obturador']);
  assert.deepEqual(ambiente.chamadas, []);
});

test('o modelo que não está em toques.json também dá NÃO DEU, com o nome do modelo', async () => {
  const resultados = await executarCenario(cenarioDe('tiktok-abrir-a-camera'), { ambiente: criarAmbiente(), modelo: 'iPhone99,9', toques: todosOsToques(), limites: LIMITES });
  assert.equal(resultados[0].estado, 'nao-deu');
  assert.match(resultados[0].detalhe, /iPhone99,9/);
});

test('com o toques.json do repositório, a foto frontal toca o modo foto, a troca e o obturador calibrados do iPhone 8 Plus', async () => {
  const ambiente = criarAmbiente({ exif: gravado('exif-traseira-sem-injecao.txt') });
  await rodar('camera-foto-frontal', ambiente, TOQUES_DO_REPOSITORIO);
  const toques = ambiente.chamadas.filter(([nome]) => nome === 'tocar').map(([, x, y]) => [x, y]);
  assert.deepEqual(toques, [[620, 1862], [1131, 2038], [620, 2038], [1131, 2038]]);
});

test('com o toques.json do repositório, o vídeo traseiro grava e volta ao modo foto pelo FOTO da captura no modo vídeo (815, 1862)', async () => {
  const ambiente = criarAmbiente({ midiaNova: 'video.mov', ffprobe: gravado('ffprobe-injetado.txt') });
  await rodar('camera-video-traseiro', ambiente, TOQUES_DO_REPOSITORIO);
  const toques = ambiente.chamadas.filter(([nome]) => nome === 'tocar').map(([, x, y]) => [x, y]);
  assert.deepEqual(toques, [[425, 1862], [620, 2038], [620, 2038], [815, 1862]]);
});

test('com o toques.json do repositório, o Instagram toca a história e depois a câmera da galeria "Agregar a historia"', async () => {
  const ambiente = criarAmbiente();
  await rodar('instagram-abrir-a-camera', ambiente, TOQUES_DO_REPOSITORIO);
  const toques = ambiente.chamadas.filter(([nome]) => nome === 'tocar').map(([, x, y]) => [x, y]);
  assert.deepEqual(toques, [[241, 442], [204, 1035]]);
});

test('sem a câmera da galeria do Instagram calibrada, o Instagram dá NÃO DEU e não abre o app (antes media 0 quadros na galeria e dava FALHOU)', async () => {
  const toques = structuredClone(TOQUES_DO_REPOSITORIO);
  toques[MODELO].toques['instagram.cameraDaHistoria'] = null;
  const ambiente = criarAmbiente({ amostras: [amostra(10, 0), amostra(10, 0)] });
  const resultados = await rodar('instagram-abrir-a-camera', ambiente, toques);
  assert.deepEqual(estados(resultados), ['null:nao-deu']);
  assert.deepEqual(resultados[0].toquesQueFaltam, ['instagram.cameraDaHistoria']);
  assert.deepEqual(ambiente.chamadas, []);
});

test('abrir e fechar a Câmera não usa toque: roda com os toques nulos e mede a injeção', async () => {
  const ambiente = criarAmbiente();
  const resultados = await rodar('camera-abrir-e-fechar', ambiente, SEM_COORDENADA);
  assert.deepEqual(estados(resultados), ['E0:passou', 'E1:passou', 'E2:passou', 'E3:passou']);
  assert.equal(ambiente.chamadas.filter(([nome]) => nome === 'abrir').length, 6);
  assert.equal(ambiente.chamadas.filter(([nome]) => nome === 'tocar').length, 0);
});

test('a foto traseira toca nas coordenadas do modelo, traz só a mídia nova e confere o EXIF', async () => {
  const toques = todosOsToques();
  toques[MODELO].toques['camera.obturador'] = [621, 1900];
  const ambiente = criarAmbiente({ exif: gravado('exif-traseira-sem-injecao.txt') });
  const resultados = await rodar('camera-foto-traseira', ambiente, toques);
  assert.deepEqual(estados(resultados), ['E0:passou', 'E1:passou', 'E2:passou', 'E3:passou', 'F2a:passou', 'F2b:passou', 'F2c:passou', 'F2d:passou']);
  assert.ok(ambiente.chamadas.some(([nome, x, y]) => nome === 'tocar' && x === 621 && y === 1900));
  const [, antes, padrao] = ambiente.chamadas.find(([nome]) => nome === 'trazerMidiaNova');
  assert.deepEqual(antes, ['IMG_0001.HEIC']);
  assert.match(padrao, /heic/i);
});

test('a foto injetada de hoje dá "ainda não exigido" em F2 e o resultado sai sem falha', async () => {
  const ambiente = criarAmbiente({ exif: gravado('exif-traseira-com-injecao.txt') });
  const resultados = await rodar('camera-foto-traseira', ambiente);
  assert.equal(resultados.filter(resultado => resultado.estado === 'falhou').length, 0);
  assert.equal(resultados.filter(resultado => resultado.estado === 'ainda-nao-exigido').length, 3);
});

test('foto que não foi salva: F2d falha na traseira', async () => {
  const resultados = await rodar('camera-foto-traseira', criarAmbiente({ midiaNova: null }));
  assert.equal(resultados.find(resultado => resultado.medida === 'F2d').estado, 'falhou');
});

test('o vídeo traseiro mede o ritmo com o ffprobe da mídia nova', async () => {
  const ambiente = criarAmbiente({ ffprobe: gravado('ffprobe-real.txt') });
  const resultados = await rodar('camera-video-traseiro', ambiente);
  assert.equal(resultados.find(resultado => resultado.medida === 'F1a').estado, 'passou');
  const [, , padrao] = ambiente.chamadas.find(([nome]) => nome === 'trazerMidiaNova');
  assert.match(padrao, /mov/i);
});

test('o vídeo a 13,3 quadros por segundo de hoje não derruba a rodada: F1 ainda não é exigido', async () => {
  const resultados = await rodar('camera-video-traseiro', criarAmbiente({ ffprobe: gravado('ffprobe-injetado.txt') }));
  assert.equal(resultados.find(resultado => resultado.medida === 'F1a').estado, 'ainda-nao-exigido');
});

test('a injeção que cai (contadores parados) falha em qualquer app', async () => {
  const parada = [amostra(10, 5), amostra(10, 5), amostra(10, 5)];
  for (const id of ['instagram-abrir-a-camera', 'tiktok-abrir-a-camera', 'whatsapp-abrir-a-camera']) {
    const resultados = await rodar(id, criarAmbiente({ amostras: parada }));
    assert.deepEqual(estados(resultados).slice(0, 1), ['E0:falhou'], id);
    assert.equal(resultados[0].app, id.split('-')[0]);
  }
});

test('Instagram e WhatsApp são fechados antes de abrir, para não reabrirem na tela onde pararam (o WhatsApp preso numa conversa dava 0 quadros)', async () => {
  const esperados = { 'instagram-abrir-a-camera': ['Instagram', 'com.burbn.instagram'], 'whatsapp-abrir-a-camera': ['WhatsApp', 'net.whatsapp.WhatsApp'] };
  for (const [id, [processo, bundle]] of Object.entries(esperados)) {
    const ambiente = criarAmbiente();
    await rodar(id, ambiente, TOQUES_DO_REPOSITORIO);
    assert.deepEqual(ambiente.chamadas.slice(0, 2), [['fechar', processo], ['abrir', bundle]], id);
  }
});

test('a Câmera da Apple, o Safari e o TikTok não são fechados: a Câmera é aberta e fechada de propósito, o Safari abre pela página e o TikTok aberto a frio apareceu sem a conta', async () => {
  for (const id of ['camera-abrir-e-fechar', 'camera-foto-traseira', 'safari-aberturas-rapidas', 'tiktok-abrir-a-camera']) {
    const ambiente = criarAmbiente({ exif: gravado('exif-traseira-sem-injecao.txt') });
    await rodar(id, ambiente, TOQUES_DO_REPOSITORIO);
    assert.ok(!ambiente.chamadas.some(([nome]) => nome === 'fechar'), id);
  }
});

test('o Safari abre a página com a consulta do cenário, espera até o limite e confere os ciclos', async () => {
  const ciclo = i => ({ tipo: 'ciclo', i, fps: 29 });
  const pagina = JSON.stringify({ eventos: [1, 2, 3, 4, 5, 6].map(ciclo).concat({ tipo: 'fim' }) });
  const ambiente = criarAmbiente({ pagina });
  const resultados = await rodar('safari-aberturas-espacadas', ambiente, TOQUES_DO_REPOSITORIO);
  assert.deepEqual(estados(resultados), ['E0:passou', 'E1:passou', 'E2:passou', 'E3:passou', 'E5:passou']);
  const ordem = ambiente.chamadas.map(([nome]) => nome);
  assert.ok(ordem.indexOf('abrirPagina') < ordem.indexOf('tocar') && ordem.indexOf('tocar') < ordem.indexOf('aguardarPagina'));
  assert.deepEqual(ambiente.chamadas.find(([nome]) => nome === 'tocar'), ['tocar', 822, 1257]);
  assert.deepEqual(ambiente.chamadas.find(([nome]) => nome === 'abrirPagina'), ['abrirPagina', 'modo=ciclos&vezes=6&aberta=3000&fechada=10000']);
  assert.deepEqual(ambiente.chamadas.find(([nome]) => nome === 'aguardarPagina'), ['aguardarPagina', 6 * 13000 + 30000]);
});

test('sem o Permitir do Safari calibrado, o Safari dá NÃO DEU e não abre a página: o pedido de permissão ficava aberto, a página não respondia e a rodada dava FALHOU com 0 quadros', async () => {
  const semResposta = i => ({ tipo: 'erro', i, nome: 'Error', mensagem: 'sem resposta em 10000 ms' });
  const pagina = JSON.stringify({ eventos: [1, 2, 3, 4, 5, 6].map(semResposta).concat({ tipo: 'fim' }) });
  for (const id of ['safari-aberturas-espacadas', 'safari-aberturas-rapidas']) {
    const ambiente = criarAmbiente({ amostras: [amostra(10, 0), amostra(10, 0)], pagina });
    const resultados = await rodar(id, ambiente, SEM_COORDENADA);
    assert.deepEqual(estados(resultados), ['null:nao-deu'], id);
    assert.deepEqual(resultados[0].toquesQueFaltam, ['safari.permitirCamera'], id);
    assert.deepEqual(ambiente.chamadas, [], id);
  }
});

test('o Safari que nega a permissão mesmo com o toque calibrado dá NÃO DEU apontando o toque, não regressão', async () => {
  const pagina = JSON.stringify({ eventos: [{ tipo: 'erro', i: 1, nome: 'NotAllowedError', mensagem: 'x' }, { tipo: 'fim' }] });
  const resultados = await rodar('safari-aberturas-rapidas', criarAmbiente({ pagina }));
  assert.deepEqual(estados(resultados), ['null:nao-deu']);
  assert.match(resultados[0].detalhe, /safari\.permitirCamera não caiu em Permitir/);
  assert.deepEqual(resultados[0].toquesQueFaltam, ['safari.permitirCamera']);
});

test('o Safari com a câmera caída nas aberturas rápidas fica "ainda não exigido: #432"', async () => {
  const reiniciou = [amostra(10, 0), amostra(10, 30), amostra(11, 4)];
  const pagina = JSON.stringify({ eventos: [{ tipo: 'sem-quadro', depois: 0 }, { tipo: 'fim' }] });
  const resultados = await rodar('safari-aberturas-rapidas', criarAmbiente({ amostras: reiniciou, pagina }));
  assert.equal(resultados.find(resultado => resultado.medida === 'E1').estado, 'ainda-nao-exigido');
  assert.equal(resultados.find(resultado => resultado.medida === 'E5').estado, 'ainda-nao-exigido');
});

test('erro no meio do cenário vira falha daquele cenário e o vigia é parado; o seguinte ainda roda', async () => {
  const quebrado = criarAmbiente({ falharEm: 'tocar' });
  const resultados = await executarCenarios([cenarioDe('instagram-abrir-a-camera'), cenarioDe('camera-abrir-e-fechar')], { ambiente: quebrado, modelo: MODELO, toques: todosOsToques(), limites: LIMITES });
  assert.equal(resultados[0].estado, 'falhou');
  assert.match(resultados[0].detalhe, /o cenário parou: tocar quebrou/);
  assert.equal(quebrado.estaAmostrando(), false);
  assert.equal(resultados.length, 5);
});

test('os cenários cobrem os cinco apps e os toques obrigatórios existem em toques.json de cada modelo', () => {
  assert.deepEqual([...new Set(CENARIOS.map(cenario => cenario.app))], ['camera', 'safari', 'instagram', 'tiktok', 'whatsapp']);
  assert.deepEqual(cenariosDos(['tiktok']).map(cenario => cenario.id), ['tiktok-abrir-a-camera']);
  const usados = new Set(CENARIOS.flatMap(cenario => cenario.passos.filter(passo => passo.toque).map(passo => passo.toque)));
  for (const [modelo, dados] of Object.entries(TOQUES_DO_REPOSITORIO)) {
    assert.deepEqual([...usados].sort(), Object.keys(dados.toques).sort(), modelo);
    for (const valor of Object.values(dados.toques)) {
      if (valor === null) continue;
      assert.ok(valor[0] >= 0 && valor[0] <= dados.captura[0] && valor[1] >= 0 && valor[1] <= dados.captura[1], `${modelo}: toque fora da captura`);
    }
  }
  assert.deepEqual(toquesObrigatorios(cenarioDe('safari-aberturas-rapidas')), ['safari.permitirCamera']);
});
