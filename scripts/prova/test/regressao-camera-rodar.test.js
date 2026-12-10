'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { rodarProva } = require('../camera/regressao/rodar');
const { comandoSobATrava, lerArgumentos } = require('../camera/regressao/argumentos');
const LIMITES = require('../camera/regressao/limites.json');
const TOQUES = require('../camera/regressao/toques.json');

const amostra = (pid, quadros) => ({ pid, emittedVideo: quadros, emittedStill: 0, emittedRecord: 0, redirected: 0, faulted: false, graphCommitFailures: 0, contextLimitHits: 0 });
const GUARDADO = { impressao: '0.1-41\nabc', versao: '0.1-41', anterior: '/x/anterior.deb', impressaoAntes: '/x/impressao-antes.txt' };

const RESERVA = '/casa/Nova-AI-reservas/20261202-120000-prova-camera';

const SEM_COORDENADA = structuredClone(TOQUES);
const SEM_A_VOLTA_AO_MODO_FOTO = structuredClone(TOQUES);
SEM_A_VOLTA_AO_MODO_FOTO['iPhone10,2'].toques['camera.modoFotoNoVideo'] = null;
for (const modelo of Object.values(SEM_COORDENADA)) for (const nome of Object.keys(modelo.toques)) modelo.toques[nome] = null;

function montar({ modo = 'regressao', apps = ['camera'], toques = SEM_COORDENADA, pacote = null, restaurou = true, guardarFalha = false, injecaoFalha = false, abrirFalha = false } = {}) {
  const eventos = [];
  const aparelho = {
    modelo: async () => 'iPhone10,2',
    abrir: async bundle => {
      eventos.push(`abrir ${bundle}`);
      if (abrirFalha) throw new Error('uiopen não respondeu');
    },
    esperar: async () => null,
    listarMidia: async () => [],
    comecarAAmostrar: lista => lista.push(amostra(1, 0), amostra(1, 40)),
    pararDeAmostrar: async () => null,
    capturar: async arquivo => eventos.push(`capturar ${arquivo}`),
    tocar: async (x, y) => eventos.push(`tocar ${x} ${y}`),
    fechar: async processo => eventos.push(`fechar ${processo}`),
    abrirPagina: async consulta => eventos.push(`pagina ${consulta}`),
  };
  const preparo = {
    guardarOPacote: async () => {
      eventos.push('guardar');
      if (guardarFalha) throw new Error('a pasta de reserva já existe');
      return GUARDADO;
    },
    instalarOPacoteDaPr: async (_, deb) => {
      eventos.push(`instalar ${deb}`);
      return '0.1-42';
    },
    restaurarOPacote: async () => {
      eventos.push('restaurar');
      return { restaurou, versaoDepois: restaurou ? '0.1-41' : '0.1-99' };
    },
  };
  const deps = {
    args: { modo, apps, pacote, manter: false },
    aparelho,
    preparo,
    pasta: '/tmp/x',
    toques,
    limites: LIMITES,
    desenharGrade: async (entrada, saida, passo) => eventos.push(`grade ${entrada} ${saida} ${passo}`),
    ligarAInjecao: async () => {
      eventos.push('ligar a injeção');
      if (injecaoFalha) throw new Error('nenhum iPhone por USB');
      return { desligar: async () => eventos.push('desligar a injeção') };
    },
    reservar: async () => {
      eventos.push('reservar');
      return RESERVA;
    },
  };
  return { deps, eventos };
}

test('rodada sadia: guarda, liga a injeção, roda o cenário, desliga e restaura, nessa ordem, e sai com 0', async () => {
  const { deps, eventos } = montar();
  const saida = await rodarProva(deps);
  assert.equal(saida.codigo, 0);
  assert.deepEqual([eventos[0], eventos[1], eventos[2]], ['guardar', 'reservar', 'ligar a injeção']);
  assert.deepEqual(eventos.slice(-2), ['desligar a injeção', 'restaurar']);
  assert.match(saida.linhas.join('\n'), /pacote anterior: 0\.1-41/);
  assert.match(saida.linhas.join('\n'), /ok \| preparo-e-restauracao \| R1 \| o aparelho voltou ao estado de antes/);
  assert.equal(saida.manterPasta, false);
});

test('com --pacote, o pacote da PR é instalado antes da injeção e a versão sai no relatório', async () => {
  const { deps, eventos } = montar({ pacote: '/tmp/camera.deb' });
  const saida = await rodarProva(deps);
  assert.ok(eventos.indexOf('instalar /tmp/camera.deb') < eventos.indexOf('ligar a injeção'));
  assert.match(saida.linhas.join('\n'), /pacote da PR instalado: 0\.1-42/);
});

test('a injeção que não liga falha a rodada (código 1) e o pacote anterior volta mesmo assim', async () => {
  const { deps, eventos } = montar({ injecaoFalha: true });
  const saida = await rodarProva(deps);
  assert.equal(saida.codigo, 1);
  assert.match(saida.linhas.join('\n'), /FALHOU \| preparo-e-restauracao \| preparo \| nenhum iPhone por USB/);
  assert.equal(eventos.at(-1), 'restaurar');
  assert.equal(saida.manterPasta, true);
});

test('a restauração que não bate com o antes falha a rodada e diz que a reserva ficou', async () => {
  const saida = await rodarProva(montar({ restaurou: false }).deps);
  assert.equal(saida.codigo, 1);
  assert.match(saida.linhas.join('\n'), /FALHOU \| preparo-e-restauracao \| R1 \| a impressão de depois difere.*reserva ficou no aparelho/);
});

test('se o pacote anterior não foi guardado, nada é restaurado e o relatório manda olhar a reserva do aparelho', async () => {
  const { deps, eventos } = montar({ guardarFalha: true });
  const saida = await rodarProva(deps);
  assert.equal(saida.codigo, 1);
  assert.ok(!eventos.includes('restaurar'));
  assert.ok(!eventos.includes('ligar a injeção'));
  assert.match(saida.linhas.join('\n'), /a pasta de reserva já existe/);
  assert.match(saida.linhas.join('\n'), /veja se há reserva/);
});

test('modo calibrar não liga a injeção, captura cada app com grade na pasta de reserva, lista os toques a preencher e guarda a pasta', async () => {
  const { deps, eventos } = montar({ modo: 'calibrar', apps: ['camera', 'safari'] });
  const saida = await rodarProva(deps);
  assert.equal(saida.codigo, 0);
  assert.ok(!eventos.includes('ligar a injeção'));
  assert.ok(eventos.includes('abrir com.apple.camera'));
  assert.ok(eventos.some(evento => evento.startsWith('pagina modo=ciclos')));
  assert.ok(eventos.includes(`grade ${RESERVA}/camera.png ${RESERVA}/camera-grade.png 100`));
  assert.ok(saida.linhas.includes(`calibrar | camera | ${RESERVA}/camera-grade.png | toques a preencher: camera.modoFoto, camera.modoFotoNoVideo, camera.modoVideo, camera.obturador, camera.trocarCamera`));
  assert.ok(!eventos.includes(`capturar ${RESERVA}/camera-video.png`), 'sem o toque do modo vídeo não há como chegar à tela dele');
  assert.match(saida.linhas.join('\n'), /calibrar \| safari \| .* \| toques a preencher: safari\.permitirCamera/);
  assert.equal(saida.manterPasta, true);
});

test('com o modo vídeo calibrado, o calibrar captura também a Câmera no modo vídeo e avisa que ela ficou nele', async () => {
  const { deps, eventos } = montar({ modo: 'calibrar', apps: ['camera'], toques: SEM_A_VOLTA_AO_MODO_FOTO });
  const saida = await rodarProva(deps);
  assert.ok(eventos.indexOf('tocar 425 1862') < eventos.indexOf(`capturar ${RESERVA}/camera-video.png`));
  assert.ok(eventos.includes(`grade ${RESERVA}/camera-video.png ${RESERVA}/camera-video-grade.png 100`));
  assert.ok(saida.linhas.includes(`calibrar | camera | ${RESERVA}/camera-grade.png | todos os toques já têm coordenada`));
  assert.ok(saida.linhas.includes(`calibrar | camera | ${RESERVA}/camera-video-grade.png | toques a preencher: camera.modoFotoNoVideo; a Câmera ficou no modo vídeo: volte ao modo foto à mão antes da próxima prova`));
});

test('com a volta ao modo foto calibrada, o calibrar toca nela antes de sair e não avisa nada', async () => {
  const toques = structuredClone(TOQUES);
  toques['iPhone10,2'].toques['camera.modoFotoNoVideo'] = [815, 1862];
  const { deps, eventos } = montar({ modo: 'calibrar', apps: ['camera'], toques });
  const saida = await rodarProva(deps);
  assert.ok(eventos.indexOf(`capturar ${RESERVA}/camera-video.png`) < eventos.indexOf('tocar 815 1862'));
  assert.ok(saida.linhas.includes(`calibrar | camera | ${RESERVA}/camera-video-grade.png | todos os toques já têm coordenada`));
});

test('na regressão, o vídeo sem a volta ao modo foto aponta a captura da Câmera no modo vídeo', async () => {
  const { deps } = montar({ apps: ['camera'], toques: SEM_A_VOLTA_AO_MODO_FOTO });
  const saida = await rodarProva(deps);
  assert.match(saida.linhas.join('\n'), new RegExp(`NÃO DEU \\| camera \\| falta calibrar o toque camera\\.modoFotoNoVideo .*; captura com grade para calibrar: ${RESERVA}/camera-video-grade\\.png; a Câmera ficou no modo vídeo`));
});

test('com a história do Instagram calibrada, o calibrar captura também a galeria "Agregar a historia" para o toque da câmera dela', async () => {
  const toques = structuredClone(TOQUES);
  toques['iPhone10,2'].toques['instagram.cameraDaHistoria'] = null;
  const { deps, eventos } = montar({ modo: 'calibrar', apps: ['instagram'], toques });
  const saida = await rodarProva(deps);
  assert.ok(eventos.indexOf('tocar 241 442') < eventos.indexOf(`capturar ${RESERVA}/instagram-historia.png`));
  assert.deepEqual(eventos.filter(evento => /^(fechar|abrir com\.burbn)/.test(evento)), ['fechar Instagram', 'abrir com.burbn.instagram', 'fechar Instagram', 'abrir com.burbn.instagram'], 'o calibrar também fecha o app antes de abrir, para capturar a tela que a regressão vê');
  assert.ok(saida.linhas.includes(`calibrar | instagram | ${RESERVA}/instagram-grade.png | todos os toques já têm coordenada`));
  assert.ok(saida.linhas.includes(`calibrar | instagram | ${RESERVA}/instagram-historia-grade.png | toques a preencher: instagram.cameraDaHistoria`));
});

test('na regressão, o Instagram sem a câmera da galeria aponta a captura da galeria "Agregar a historia"', async () => {
  const toques = structuredClone(TOQUES);
  toques['iPhone10,2'].toques['instagram.cameraDaHistoria'] = null;
  const { deps } = montar({ apps: ['instagram'], toques });
  const saida = await rodarProva(deps);
  assert.match(saida.linhas.join('\n'), new RegExp(`NÃO DEU \\| instagram \\| falta calibrar o toque instagram\\.cameraDaHistoria .*; captura com grade para calibrar: ${RESERVA}/instagram-historia-grade\\.png$`, 'm'));
});

test('a grade usa 50 px de passo na captura pequena do iPhone 8', async () => {
  const { deps, eventos } = montar({ modo: 'calibrar', apps: ['instagram'] });
  deps.aparelho.modelo = async () => 'iPhone10,1';
  await rodarProva(deps);
  assert.ok(eventos.includes(`grade ${RESERVA}/instagram.png ${RESERVA}/instagram-grade.png 50`));
});

test('modo calibrar com modelo fora de toques.json falha dizendo que falta a chave', async () => {
  const { deps } = montar({ modo: 'calibrar' });
  deps.aparelho.modelo = async () => 'iPhone99,9';
  const saida = await rodarProva(deps);
  assert.equal(saida.codigo, 1);
  assert.match(saida.linhas.join('\n'), /iPhone99,9 não está em toques\.json/);
});

test('na regressão, o app com toque sem coordenada é calibrado na mesma rodada e o NÃO DEU aponta a captura com grade da reserva', async () => {
  const { deps, eventos } = montar({ apps: ['camera', 'safari', 'tiktok'] });
  const saida = await rodarProva(deps);
  const texto = saida.linhas.join('\n');
  assert.ok(eventos.includes(`capturar ${RESERVA}/camera.png`));
  assert.ok(eventos.includes(`grade ${RESERVA}/tiktok.png ${RESERVA}/tiktok-grade.png 100`));
  assert.ok(!eventos.includes('fechar TikTok'), 'o TikTok aberto a frio apareceu sem a conta: o calibrar não o fecha');
  assert.ok(eventos.includes(`capturar ${RESERVA}/safari.png`), 'o Safari precisa do Permitir calibrado');
  assert.ok(!eventos.some(evento => evento.startsWith('pagina modo=ciclos&vezes=6')), 'sem o Permitir, a página da regressão não é aberta');
  assert.match(texto, new RegExp(`NÃO DEU \\| safari \\| falta calibrar o toque safari\\.permitirCamera .*; captura com grade para calibrar: ${RESERVA}/safari-grade\\.png`));
  assert.ok(eventos.indexOf(`capturar ${RESERVA}/tiktok.png`) < eventos.indexOf('desligar a injeção'));
  assert.match(texto, new RegExp(`NÃO DEU \\| camera \\| falta calibrar o toque camera\\.modoFoto, camera\\.obturador \\(camera-foto-traseira, modelo iPhone10,2\\); captura com grade para calibrar: ${RESERVA}/camera-grade\\.png`));
  assert.match(texto, new RegExp(`NÃO DEU \\| tiktok \\| falta calibrar o toque tiktok\\.botaoMais .*; captura com grade para calibrar: ${RESERVA}/tiktok-grade\\.png`));
  assert.equal(eventos.filter(evento => evento === `capturar ${RESERVA}/camera.png`).length, 1, 'uma captura por app, mesmo com três cenários sem toque');
});

test('na regressão, a captura para calibrar que para vira FALHOU e os NÃO DEU continuam no relatório', async () => {
  const { deps } = montar({ apps: ['tiktok'] });
  deps.desenharGrade = async () => {
    throw new Error('grade.py saiu com 1: o arquivo não é PNG');
  };
  const saida = await rodarProva(deps);
  const texto = saida.linhas.join('\n');
  assert.equal(saida.codigo, 1);
  assert.match(texto, /FALHOU \| calibrar-o-que-faltou \| calibrar \| as capturas para calibrar tiktok pararam: grade\.py saiu com 1/);
  assert.match(texto, /NÃO DEU \| tiktok \| falta calibrar o toque tiktok\.botaoMais/);
  assert.match(texto, /ok \| preparo-e-restauracao \| R1/);
});

test('sem pasta de reserva, as capturas para calibrar ficam na pasta da rodada', async () => {
  const { deps, eventos } = montar({ apps: ['whatsapp'] });
  deps.reservar = async () => undefined;
  await rodarProva(deps);
  assert.ok(eventos.includes('capturar /tmp/x/whatsapp.png'));
});

test('os argumentos: padrão é a regressão nos cinco apps; --app repete; valor ruim é erro', () => {
  assert.deepEqual(lerArgumentos([]), { modo: 'regressao', apps: [], pacote: null, manter: false });
  assert.deepEqual(lerArgumentos(['--modo', 'calibrar', '--app', 'camera', '--app', 'tiktok', '--pacote', 'a.deb', '--manter']), { modo: 'calibrar', apps: ['camera', 'tiktok'], pacote: 'a.deb', manter: true });
  assert.throws(() => lerArgumentos(['--modo', 'x']), /--modo vale regressao ou calibrar/);
  assert.throws(() => lerArgumentos(['--app', 'telegram']), /--app vale um de/);
  assert.throws(() => lerArgumentos(['--pacote']), /--pacote pede um valor/);
  assert.throws(() => lerArgumentos(['--rapido']), /argumento desconhecido/);
});

test('fora do lote, o comando se refaz sob o lockf do Mac; dentro do lote ou já travado, não pega a trava de novo', () => {
  const sob = comandoSobATrava({ PATH: '/bin' }, 'node', 'principal.js', ['--modo', 'calibrar']);
  assert.equal(sob.comando, 'lockf');
  assert.deepEqual(sob.args, ['-t', '3600', '/tmp/fm-mac.lock', 'node', 'principal.js', '--modo', 'calibrar']);
  assert.equal(sob.env.NOVA_PROVA_CAMERA_TRAVADA, '1');
  assert.equal(comandoSobATrava({ NOVA_LOTE_PLATAFORMA: 'mac' }, 'node', 'principal.js', []), null);
  assert.equal(comandoSobATrava(sob.env, 'node', 'principal.js', []), null);
});
