'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ErroDeUso, lerArgumentos } = require('../argumentos');
const { prepararANota } = require('../nota-da-prova');
const { faltaDaProva } = require('../../regras/registro-da-pr');
const { corpoComRoteiro, corpoSemRoteiro, sha } = require('./auxiliar');

const passou = nome => ({ nome, origem: 'comum', estado: 'passou', detalhe: 'ok' });
const prDe = (corpo, extras = {}) => ({ numero: 7, head: sha('b'), corpo, roteiro: null, plataformasPedidas: ['mac'], anteriores: {}, ...extras });
const comRoteiro = (plataformas, anteriores = {}) => prDe(corpoComRoteiro([['A', 'node --version']], plataformas.join(', ')), { roteiro: { plataformas, itens: [] }, plataformasPedidas: plataformas, anteriores });

test('prepararANota: o Mac passando dá cobertura total e o check aceita a nota', () => {
  const pr = comRoteiro(['mac']);
  const resultado = prepararANota({ pr, plataforma: 'mac', itens: [passou('A'), passou('B')], data: '20261130', main: sha('a') });
  assert.equal(resultado.cobertura, 'total');
  const corpo = `${pr.corpo}\n## Prova real\n\nPROVADO 100% REAL\nHead: ${pr.head}\n\n${resultado.nota}\n`;
  assert.equal(faltaDaProva(corpo, pr.head), null);
});

const comRoteiroDeWindows = (anteriores = {}) => {
  const pr = comRoteiro(['windows'], anteriores);
  return { ...pr, roteiro: { ...pr.roteiro, soWindows: true } };
};

test('prepararANota: roteiro só de Windows com o Windows passando dá cobertura total e o check aceita a nota', () => {
  const pr = comRoteiroDeWindows();
  const resultado = prepararANota({ pr, plataforma: 'windows', itens: [passou('A'), passou('B')], data: '20261130', main: sha('a') });
  assert.equal(resultado.cobertura, 'total');
  assert.deepEqual(resultado.faltou, []);
  assert.deepEqual(resultado.estados, { mac: 'NÃO SE APLICA', windows: 'PASSOU' });
  assert.match(resultado.nota, /\| A \| comum \| passou \| ok \|/);
  assert.match(resultado.nota, /o roteiro é só de Windows e o Windows passou/);
  const corpo = `${pr.corpo}
## Prova real

PROVADO 100% REAL
Head: ${pr.head}

${resultado.nota}
`;
  assert.equal(faltaDaProva(corpo, pr.head), null);
});

const doIphone = nome => ({ nome, origem: 'comum', estado: 'passou', detalhe: 'instalou e respondeu igual à main' });
const soMac = nome => ({ nome, origem: 'pr', estado: 'so-mac', detalhe: 'depende do modelo do aparelho (8 Plus): só vale no Mac, o PC não roda este item' });
const roteiroComItemDoModelo = () => {
  const pr = comRoteiro(['windows']);
  return { ...pr, roteiro: { ...pr.roteiro, soWindows: false, itens: [{ nome: 'EXIF', soMac: true }] } };
};

test('prepararANota: item genérico e itens do iPhone passando no PC fecham a prova de PR do iPhone, sem o Mac', () => {
  const resultado = prepararANota({ pr: comRoteiroDeWindows(), plataforma: 'windows', itens: [passou('A'), doIphone('iPhone camera: o pacote do head instala e os comandos respondem igual à main'), doIphone('iPhone camera: volta ao estado anterior')], data: '20261130', main: sha('a') });
  assert.equal(resultado.cobertura, 'total');
  assert.deepEqual(resultado.faltou, []);
  assert.deepEqual(resultado.estados, { mac: 'NÃO SE APLICA', windows: 'PASSOU' });
});

test('prepararANota: item preso ao 8 Plus não roda no PC e a cobertura não fecha sem o Mac', () => {
  const pr = roteiroComItemDoModelo();
  const resultado = prepararANota({ pr, plataforma: 'windows', itens: [passou('A'), doIphone('iPhone camera: volta ao estado anterior'), soMac('EXIF')], data: '20261130', main: sha('a') });
  assert.equal(resultado.cobertura, 'parcial');
  assert.deepEqual(resultado.estados, { mac: 'NÃO RODOU', windows: 'PASSOU' });
  assert.deepEqual(resultado.faltou, ['EXIF: só vale no Mac (8 Plus), não rodou no PC', 'plataforma mac (não rodou)']);
  assert.match(resultado.nota, /Plataforma mac: NÃO RODOU/);
});

test('prepararANota: o Mac passando o item preso ao 8 Plus fecha a prova', () => {
  const pr = roteiroComItemDoModelo();
  const resultado = prepararANota({ pr, plataforma: 'mac', itens: [passou('A'), { ...passou('EXIF'), origem: 'pr' }], data: '20261130', main: sha('a') });
  assert.equal(resultado.cobertura, 'total');
  assert.deepEqual(resultado.faltou, []);
});

test('prepararANota: roteiro só de Windows com item que falhou ou foi pulado fica parcial e diz o que faltou', () => {
  for (const estado of ['falhou', 'pulado']) {
    const resultado = prepararANota({ pr: comRoteiroDeWindows(), plataforma: 'windows', itens: [passou('A'), { ...passou('B'), estado, detalhe: 'sem aparelho' }], data: '20261130', main: sha('a') });
    assert.equal(resultado.cobertura, 'parcial');
    assert.deepEqual(resultado.faltou, ['B: sem aparelho', `plataforma windows (${estado === 'falhou' ? 'falhou' : 'incompleta'})`]);
  }
});

test('prepararANota: roteiro só de Windows rodado no Mac, ou sem o roteiro no head, não vira total', () => {
  const noMac = prepararANota({ pr: comRoteiroDeWindows({ windows: 'PASSOU' }), plataforma: 'mac', itens: [passou('A')], data: '20261130', main: sha('a') });
  assert.equal(noMac.cobertura, 'parcial');
  const semBloco = prepararANota({ pr: prDe(corpoComRoteiro([['A', 'node --version']], 'windows')), plataforma: 'windows', itens: [passou('A')], data: '20261130', main: sha('a') });
  assert.equal(semBloco.cobertura, 'parcial');
});

test('prepararANota: o NÃO DEU de um item entra na nota com o motivo, e sem NÃO DEU a seção não aparece', () => {
  const item = { ...passou('A'), estado: 'falhou', detalhe: 'x', naoDeu: [{ oQue: 'o ssh real', motivo: 'porta 2222 em uso' }] };
  const com = prepararANota({ pr: comRoteiro(['mac']), plataforma: 'mac', itens: [item], data: '20261130', main: sha('a') });
  assert.match(com.nota, /O que deu NÃO DEU \(não foi provado\):\n- A: o ssh real\. Motivo: porta 2222 em uso/);
  const sem = prepararANota({ pr: comRoteiro(['mac']), plataforma: 'mac', itens: [passou('A')], data: '20261130', main: sha('a') });
  assert.doesNotMatch(sem.nota, /deu NÃO DEU/);
});

test('prepararANota: roteiro com passo de Mac continua exigindo o Mac, mesmo com o Windows passando', () => {
  const pr = comRoteiro(['mac', 'windows']);
  const resultado = prepararANota({ pr, plataforma: 'windows', itens: [passou('A')], data: '20261130', main: sha('a') });
  assert.equal(resultado.cobertura, 'parcial');
  assert.deepEqual(resultado.faltou, ['plataforma mac (não rodou)']);
  assert.match(resultado.nota, /Plataforma windows: PASSOU/);
  assert.match(resultado.nota, /Plataforma mac: NÃO RODOU/);
});

test('prepararANota: Windows pedido é registrado e nunca bloqueia, mesmo em caso de falha', () => {
  const itens = [{ ...passou('A'), estado: 'falhou', detalhe: 'operação BLOQUEADA' }];
  const resultado = prepararANota({ pr: comRoteiro(['mac', 'windows'], { mac: 'PASSOU' }), plataforma: 'windows', itens, data: '20261130', main: sha('a') });
  assert.match(resultado.nota, /Plataforma windows: FALHOU/);
  assert.equal(resultado.cobertura, 'total');
});

test('prepararANota: item que falhou ou foi pulado, ou PR sem o bloco, deixa a cobertura parcial e diz o que faltou', () => {
  const falhou = prepararANota({ pr: comRoteiro(['mac']), plataforma: 'mac', itens: [{ ...passou('A'), estado: 'falhou', detalhe: 'saiu com 1' }], data: '20261130', main: sha('a') });
  assert.equal(falhou.cobertura, 'parcial');
  assert.deepEqual(falhou.faltou, ['A: saiu com 1', 'plataforma mac (falhou)']);
  const semBloco = prepararANota({ pr: prDe(corpoSemRoteiro), plataforma: 'mac', itens: [passou('A')], data: '20261130', main: sha('a') });
  assert.equal(semBloco.cobertura, 'parcial');
  assert.match(semBloco.faltou[0], /não tem o arquivo do roteiro de prova/);
});

test('prepararANota: a nota que cita NÃO COBERTO ou BLOQUEADA não sai como total', () => {
  const itens = [{ ...passou('A'), detalhe: 'a faixa estava bloqueada' }];
  const resultado = prepararANota({ pr: comRoteiro(['mac']), plataforma: 'mac', itens, data: '20261130', main: sha('a') });
  assert.equal(resultado.cobertura, 'parcial');
  assert.match(resultado.nota, /cobertura parcial/);
});

test('prepararANota: a prova parcial anterior do mesmo head é mantida em citação, e a do próprio lote é trocada', () => {
  const anterior = `${corpoSemRoteiro}\n## Prova real\n\nBLOQUEADA-iPhone\nHead: ${sha('b')}\n\nSessão com o iPhone: a prévia injetada apareceu nos dois lados.\n`;
  const itens = [passou('A')];
  const mantida = prepararANota({ pr: prDe(anterior), plataforma: 'mac', itens, data: '20261130', main: sha('a') });
  assert.match(mantida.nota, /> Sessão com o iPhone: a prévia injetada apareceu nos dois lados\./);
  const dolote = `${corpoSemRoteiro}\n## Prova real\n\nBLOQUEADA-iPhone\nHead: ${sha('b')}\n\n${mantida.nota}\n`;
  const trocada = prepararANota({ pr: prDe(dolote), plataforma: 'mac', itens, data: '20261201', main: sha('a') });
  assert.doesNotMatch(trocada.nota, /Registro anterior/);
});

test('lerArgumentos: plataforma, opções e erros de uso', () => {
  assert.deepEqual(lerArgumentos(['mac', '--pr', '4', '--pr', '9', '--publicar', '--sem-iphone']), { plataforma: 'mac', so: [4, 9], lote: [], publicar: true, semIphone: true, refazer: false });
  assert.deepEqual(lerArgumentos(['--help']), { ajuda: true });
  assert.deepEqual(lerArgumentos([]), { ajuda: true });
  assert.equal(lerArgumentos(['windows', '--senha-iphone', 'arq', '--repo', 'a/b', '--refazer']).senhaIphone, 'arq');
  for (const ruim of [['linux'], ['mac', '--pr'], ['mac', '--pr', 'x'], ['mac', '--nada']]) assert.throws(() => lerArgumentos(ruim), ErroDeUso);
});
