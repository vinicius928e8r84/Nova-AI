'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { adbsDentroDe, encerrarOAdbDoLote } = require('../adb-do-lote');
const { executarOLote } = require('../lote');
const { fecharAMesa } = require('../mesa');
const { imprimirATabela } = require('../tabela');
const { corpoSemRoteiro, criarGhFalso, criarMaquinaFalsa, pastaTemporaria, prAberta } = require('./auxiliar');

const RAIZ = 'C:\\Users\\usuario\\AppData\\Local\\Temp\\nova-lote';
const ADB_DO_LOTE = `${RAIZ}\\pr-12-dados\\casa\\AppData\\Roaming\\nova_dsktp\\physical_mobile\\platform-tools\\adb.exe`;
const ADB_DO_DONO = 'C:\\Android\\platform-tools\\adb.exe';
const ADB_DE_OUTRA_PASTA = 'C:\\Users\\usuario\\AppData\\Local\\Temp\\nova-lote-antiga\\adb.exe';

function maquinaDoPc({ processos = [], real = RAIZ, codigoDaLista = 0 } = {}) {
  const chamadas = [];
  const respostas = {
    'powershell.exe': () => ({ codigo: codigoDaLista, saida: processos.join('\r\n'), erro: '' }),
    node: () => ({ codigo: 0, saida: real, erro: '' }),
  };
  return {
    chamadas,
    nome: 'windows',
    caminho: path.win32,
    executar: async (argv, opcoes = {}) => {
      chamadas.push({ argv, opcoes });
      const responder = respostas[argv[0]];
      return responder ? responder() : { codigo: 0, saida: '', erro: '' };
    },
  };
}

const killServers = maquina => maquina.chamadas.filter(({ argv }) => argv[1] === 'kill-server').map(({ argv }) => argv[0]);

test('adbsDentroDe: só os executáveis dentro da pasta da rodada, sem repetir e sem ligar para maiúsculas', () => {
  const saida = [ADB_DO_LOTE, ADB_DO_DONO, ADB_DO_LOTE.toUpperCase(), ADB_DE_OUTRA_PASTA, '', ADB_DO_LOTE].join('\r\n');
  assert.deepEqual(adbsDentroDe(saida, [RAIZ], '\\'), [ADB_DO_LOTE, ADB_DO_LOTE.toUpperCase()]);
  assert.deepEqual(adbsDentroDe(saida, [`${RAIZ}\\`], '\\'), [ADB_DO_LOTE, ADB_DO_LOTE.toUpperCase()]);
});

test('no Windows, encerra com kill-server só o adb que roda de dentro da pasta do lote, com o próprio adb do lote', async () => {
  const maquina = maquinaDoPc({ processos: [ADB_DO_DONO, ADB_DO_LOTE, ADB_DE_OUTRA_PASTA] });
  assert.deepEqual(await encerrarOAdbDoLote(maquina, RAIZ), [ADB_DO_LOTE]);
  assert.deepEqual(killServers(maquina), [ADB_DO_LOTE]);
});

test('sem adb do lote rodando, nenhum kill-server: o servidor adb do dono fica de pé', async () => {
  const maquina = maquinaDoPc({ processos: [ADB_DO_DONO] });
  assert.deepEqual(await encerrarOAdbDoLote(maquina, RAIZ), []);
  assert.deepEqual(killServers(maquina), []);
});

test('a pasta temporária com nome curto (8.3) também acha o adb pelo caminho real da pasta', async () => {
  const curta = 'C:\\Users\\usuario\\APPDAT~1\\Local\\Temp\\nova-lote';
  const maquina = maquinaDoPc({ processos: [ADB_DO_LOTE], real: RAIZ });
  assert.deepEqual(await encerrarOAdbDoLote(maquina, curta), [ADB_DO_LOTE]);
});

test('se a lista de processos falha, nada é encerrado', async () => {
  const maquina = maquinaDoPc({ processos: [ADB_DO_LOTE], codigoDaLista: 1 });
  assert.deepEqual(await encerrarOAdbDoLote(maquina, RAIZ), []);
  assert.deepEqual(killServers(maquina), []);
});

test('no Mac nada é listado nem encerrado', async () => {
  const maquina = { ...maquinaDoPc({ processos: [ADB_DO_LOTE] }), nome: 'mac' };
  assert.deepEqual(await encerrarOAdbDoLote(maquina, RAIZ), []);
  assert.deepEqual(maquina.chamadas, []);
});

test('fecharAMesa no Windows encerra o adb do lote antes de apagar a pasta da rodada', async () => {
  const maquina = { ...criarMaquinaFalsa(), nome: 'windows', caminho: path.win32 };
  const ordem = [];
  maquina.executar = async argv => {
    if (argv[0] === 'powershell.exe') return { codigo: 0, saida: ADB_DO_LOTE, erro: '' };
    if (argv[1] === 'kill-server') ordem.push('kill-server');
    if (String(argv[2]).includes('rmSync')) ordem.push('apagar');
    return { codigo: 0, saida: argv[1] === '-e' ? RAIZ : '', erro: '' };
  };
  await fecharAMesa({ iphone: {}, maquina, raiz: RAIZ });
  assert.deepEqual(ordem, ['kill-server', 'apagar']);
});

function loteCujaLimpezaFalha() {
  const { gh } = criarGhFalso([prAberta(11, 'b', corpoSemRoteiro)]);
  const maquina = criarMaquinaFalsa();
  const executar = maquina.executar;
  let remocoes = 0;
  maquina.executar = async (argv, opcoes) => {
    const remocao = String(argv[2]).includes('rmSync');
    if (remocao) remocoes += 1;
    if (remocao && remocoes > 1) return { codigo: 1, saida: '', erro: 'EBUSY: resource busy or locked' };
    return executar(argv, opcoes);
  };
  const saidas = [];
  const rodarLocal = async () => ({ codigo: 0, saida: 'Corpo gravado', erro: '' });
  const dependencias = { gh, maquina, rodarLocal, reservas: pastaTemporaria(), agora: () => new Date('2026-11-30T12:00:00Z'), saida: texto => saidas.push(texto) };
  return { dependencias, maquina, saidas };
}

test('se a limpeza do fim falha, o lote devolve as linhas com um aviso e solta a trava', async () => {
  const { dependencias, maquina } = loteCujaLimpezaFalha();
  const { linhas, avisos } = await executarOLote({ plataforma: 'mac', so: [], publicar: false, semIphone: true, refazer: false }, dependencias);
  assert.deepEqual(linhas.map(linha => linha.numero), [11]);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /^AVISO: a limpeza do fim do lote falhou \(.*EBUSY.*\); as provas da tabela valem, mas apague \/tmp\/nova-lote à mão/);
  assert.deepEqual(maquina.travas, { travou: 1, destravou: 1 });
});

test('com a limpeza falhando, a tabela final sai inteira e o aviso vem depois dela, em vez de o lote sair sem tabela', async () => {
  const { dependencias, saidas } = loteCujaLimpezaFalha();
  const resultado = await executarOLote({ plataforma: 'mac', so: [], publicar: false, semIphone: true, refazer: false }, dependencias);
  imprimirATabela(resultado, { plataforma: 'mac', publicar: false }, dependencias.saida);
  assert.match(saidas[0], /^PR\s+\| head/);
  assert.match(saidas[0], /\n#11\s+\|/);
  assert.match(saidas[1], /^\nPlataforma desta rodada: mac/);
  assert.match(saidas[2], /^AVISO: a limpeza do fim do lote falhou/);
  assert.equal(saidas.length, 3);
});
