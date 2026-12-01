'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { rodarProva } = require('../camera/regressao/rodar');
const { comandoSobATrava, lerArgumentos } = require('../camera/regressao/argumentos');
const LIMITES = require('../camera/regressao/limites.json');
const TOQUES = require('../camera/regressao/toques.json');

const amostra = (pid, quadros) => ({ pid, emittedVideo: quadros, emittedStill: 0, emittedRecord: 0, redirected: 0, faulted: false, graphCommitFailures: 0, contextLimitHits: 0 });
const GUARDADO = { impressao: '0.1-41\nabc', versao: '0.1-41', anterior: '/x/anterior.deb', impressaoAntes: '/x/impressao-antes.txt' };

function montar({ modo = 'regressao', apps = ['camera'], pacote = null, restaurou = true, guardarFalha = false, injecaoFalha = false, abrirFalha = false } = {}) {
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
    toques: TOQUES,
    limites: LIMITES,
    desenharGrade: async (entrada, saida, passo) => eventos.push(`grade ${entrada} ${saida} ${passo}`),
    ligarAInjecao: async () => {
      eventos.push('ligar a injeção');
      if (injecaoFalha) throw new Error('nenhum iPhone por USB');
      return { desligar: async () => eventos.push('desligar a injeção') };
    },
    reservar: async () => eventos.push('reservar'),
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

test('modo calibrar não liga a injeção, captura cada app com grade, lista os toques a preencher e guarda a pasta', async () => {
  const { deps, eventos } = montar({ modo: 'calibrar', apps: ['camera', 'safari'] });
  const saida = await rodarProva(deps);
  assert.equal(saida.codigo, 0);
  assert.ok(!eventos.includes('ligar a injeção'));
  assert.ok(eventos.includes('abrir com.apple.camera'));
  assert.ok(eventos.some(evento => evento.startsWith('pagina modo=ciclos')));
  assert.ok(eventos.includes('grade /tmp/x/camera.png /tmp/x/camera-grade.png 100'));
  assert.match(saida.linhas.join('\n'), /calibrar \| camera \| \/tmp\/x\/camera-grade\.png \| toques a preencher: camera\.modoFoto, camera\.modoVideo, camera\.obturador, camera\.trocarCamera/);
  assert.match(saida.linhas.join('\n'), /calibrar \| safari \| .* \| toques a preencher: safari\.permitirCamera/);
  assert.equal(saida.manterPasta, true);
});

test('a grade usa 50 px de passo na captura pequena do iPhone 8', async () => {
  const { deps, eventos } = montar({ modo: 'calibrar', apps: ['instagram'] });
  deps.aparelho.modelo = async () => 'iPhone10,1';
  await rodarProva(deps);
  assert.ok(eventos.includes('grade /tmp/x/instagram.png /tmp/x/instagram-grade.png 50'));
});

test('modo calibrar com modelo fora de toques.json falha dizendo que falta a chave', async () => {
  const { deps } = montar({ modo: 'calibrar' });
  deps.aparelho.modelo = async () => 'iPhone99,9';
  const saida = await rodarProva(deps);
  assert.equal(saida.codigo, 1);
  assert.match(saida.linhas.join('\n'), /iPhone99,9 não está em toques\.json/);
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
