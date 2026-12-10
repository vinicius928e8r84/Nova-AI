'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { chaveDaReceita, criarFerramentasUsb } = require('../ferramentas-usb');
const { acharOsRecursosDoPc, comAsFaltasDoPc } = require('../recursos-do-pc');
const RECEITA_DO_LOTE = require('../ferramentas-usb-do-msys2.json');
const { pastaTemporaria } = require('./auxiliar');

const FERRAMENTAS = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const somaDe = texto => crypto.createHash('sha256').update(texto).digest('hex');
const CONTEUDOS = { 'libimobiledevice.pkg': 'idevice_id ideviceinfo', 'libusbmuxd.pkg': 'iproxy', 'ideviceinstaller.pkg': 'ideviceinstaller' };
const receitaDeTeste = (conteudos = CONTEUDOS) => ({
  espelho: 'https://espelho.invalido/ucrt64',
  ferramentas: FERRAMENTAS,
  pacotes: Object.entries(conteudos).map(([arquivo, conteudo]) => ({ arquivo, sha256: somaDe(conteudo) })),
});

function montarCenario({ receita = receitaDeTeste(), servidos = CONTEUDOS } = {}) {
  const baixados = [];
  const extraidos = [];
  const baixar = async endereco => {
    baixados.push(endereco);
    return Buffer.from(servidos[path.posix.basename(endereco)]);
  };
  const extrair = async (arquivo, destino) => {
    extraidos.push(path.basename(arquivo));
    const bin = path.join(destino, 'ucrt64', 'bin');
    fs.mkdirSync(bin, { recursive: true });
    for (const nome of fs.readFileSync(arquivo, 'utf8').split(' ')) fs.writeFileSync(path.join(bin, `${nome}.exe`), nome);
  };
  const ferramentas = criarFerramentasUsb({ baixar, extrair, caminho: path, receita });
  return { ferramentas, baixados, extraidos, home: pastaTemporaria(), receita };
}

const cacheDe = (home, receita) => path.join(home, 'AppData', 'Local', 'nova-prova', 'ferramentas-usb', chaveDaReceita(receita));

test('a receita do lote fixa o pacote oficial do MSYS2 ucrt64 com sha256 de cada arquivo e pede as quatro ferramentas', () => {
  assert.equal(RECEITA_DO_LOTE.espelho, 'https://mirror.msys2.org/mingw/ucrt64');
  assert.deepEqual(RECEITA_DO_LOTE.ferramentas, FERRAMENTAS);
  for (const nome of ['libimobiledevice', 'libusbmuxd', 'ideviceinstaller']) assert.ok(RECEITA_DO_LOTE.pacotes.some(pacote => pacote.arquivo.startsWith(`mingw-w64-ucrt-x86_64-${nome}-`)), nome);
  for (const pacote of RECEITA_DO_LOTE.pacotes) {
    assert.match(pacote.arquivo, /^mingw-w64-ucrt-x86_64-.+-any\.pkg\.tar\.zst$/);
    assert.match(pacote.sha256, /^[0-9a-f]{64}$/);
  }
});

test('sem cache, baixa cada pacote do espelho, confere o sha256, extrai e devolve o ucrt64\\bin com as quatro ferramentas', async () => {
  const { ferramentas, baixados, extraidos, home, receita } = montarCenario();
  const pasta = await ferramentas.montar(home);
  assert.equal(pasta, path.join(cacheDe(home, receita), 'ucrt64', 'bin'));
  assert.deepEqual(baixados, Object.keys(CONTEUDOS).map(arquivo => `https://espelho.invalido/ucrt64/${arquivo}`));
  assert.deepEqual(extraidos, Object.keys(CONTEUDOS));
  for (const nome of FERRAMENTAS) assert.ok(fs.existsSync(path.join(pasta, `${nome}.exe`)), nome);
});

test('com o cache pronto, a segunda rodada não baixa nem extrai nada', async () => {
  const { ferramentas, baixados, extraidos, home } = montarCenario();
  const primeira = await ferramentas.montar(home);
  baixados.length = 0;
  extraidos.length = 0;
  assert.equal(await ferramentas.montar(home), primeira);
  assert.deepEqual(baixados, []);
  assert.deepEqual(extraidos, []);
});

test('pacote já baixado e conferido não é baixado de novo quando a pasta montada some', async () => {
  const { ferramentas, baixados, home, receita } = montarCenario();
  await ferramentas.montar(home);
  fs.rmSync(cacheDe(home, receita), { recursive: true, force: true });
  baixados.length = 0;
  await ferramentas.montar(home);
  assert.deepEqual(baixados, []);
});

test('pacote baixado com sha256 diferente do fixado para a montagem, e nada fica no cache', async () => {
  const { ferramentas, home, receita } = montarCenario({ servidos: { ...CONTEUDOS, 'libusbmuxd.pkg': 'iproxy adulterado' } });
  await assert.rejects(ferramentas.montar(home), /libusbmuxd\.pkg: sha256 [0-9a-f]{64}, a receita fixa [0-9a-f]{64}/);
  assert.equal(fs.existsSync(cacheDe(home, receita)), false);
  assert.equal(fs.existsSync(path.join(path.dirname(cacheDe(home, receita)), 'baixados', 'libusbmuxd.pkg')), false);
});

test('pacote corrompido no cache de baixados é baixado de novo e conferido', async () => {
  const { ferramentas, baixados, home, receita } = montarCenario();
  const baixadosNoCache = path.join(path.dirname(cacheDe(home, receita)), 'baixados');
  fs.mkdirSync(baixadosNoCache, { recursive: true });
  fs.writeFileSync(path.join(baixadosNoCache, 'libusbmuxd.pkg'), 'pela metade');
  await ferramentas.montar(home);
  assert.ok(baixados.includes('https://espelho.invalido/ucrt64/libusbmuxd.pkg'));
});

test('se os pacotes não trazem uma das ferramentas, a montagem falha dizendo qual', async () => {
  const conteudos = { 'libimobiledevice.pkg': 'idevice_id ideviceinfo', 'libusbmuxd.pkg': 'iproxy' };
  const { ferramentas, home } = montarCenario({ receita: receitaDeTeste(conteudos), servidos: conteudos });
  await assert.rejects(ferramentas.montar(home), /não trouxeram ideviceinstaller\.exe/);
});

const RECURSOS = '/casa/pc/AppData/Local/Programs/Nova AI/resources';
const FERRAMENTAS_DO_APP = `${RECURSOS}/ios-tools/bin`;

function maquinaDoPc({ ausentes = [], montar }) {
  const montagens = [];
  return {
    montagens,
    nome: 'windows',
    caminho: path.posix,
    iphone: { identidade: '.ssh/id_ed25519_iphone8' },
    executar: async argv => ({ codigo: ausentes.includes(argv[3]) ? 1 : 0, saida: '', erro: '' }),
    ferramentasUsb: { montar: async home => { montagens.push(home); return montar(); } },
  };
}

test('NOVA_PROVA_FERRAMENTAS_USB fora do ambiente e sem o app instalado: o lote windows monta as ferramentas e passa a pasta montada', async () => {
  const maquina = maquinaDoPc({ ausentes: [FERRAMENTAS_DO_APP], montar: () => 'C:/cache/ucrt64/bin' });
  const recursos = await acharOsRecursosDoPc(maquina, '/casa/pc', {});
  assert.equal(recursos.ambiente.NOVA_PROVA_FERRAMENTAS_USB, 'C:/cache/ucrt64/bin');
  assert.deepEqual(recursos.faltas, []);
  assert.deepEqual(maquina.montagens, ['/casa/pc']);
});

test('com as ferramentas no app instalado o lote usa as dele e não monta nada', async () => {
  const maquina = maquinaDoPc({ montar: () => assert.fail('não devia montar') });
  const recursos = await acharOsRecursosDoPc(maquina, '/casa/pc', {});
  assert.equal(recursos.ambiente.NOVA_PROVA_FERRAMENTAS_USB, FERRAMENTAS_DO_APP);
  assert.deepEqual(maquina.montagens, []);
});

test('NOVA_PROVA_FERRAMENTAS_USB definida para um caminho que não existe continua faltando: o lote não monta por cima da escolha', async () => {
  const maquina = maquinaDoPc({ ausentes: ['/discos/d/sumiu'], montar: () => assert.fail('não devia montar') });
  const recursos = await acharOsRecursosDoPc(maquina, '/casa/pc', { NOVA_PROVA_FERRAMENTAS_USB: '/discos/d/sumiu' });
  assert.deepEqual(recursos.faltas.map(falta => falta.variavel), ['NOVA_PROVA_FERRAMENTAS_USB']);
  assert.deepEqual(maquina.montagens, []);
});

test('se a montagem falha, a variável continua faltando e o conserto diz o motivo antes do conserto de sempre', async () => {
  const maquina = maquinaDoPc({ ausentes: [FERRAMENTAS_DO_APP], montar: () => { throw new Error('HTTP 404'); } });
  const recursos = await acharOsRecursosDoPc(maquina, '/casa/pc', {});
  assert.equal('NOVA_PROVA_FERRAMENTAS_USB' in recursos.ambiente, false);
  const [falta] = recursos.faltas;
  assert.equal(falta.variavel, 'NOVA_PROVA_FERRAMENTAS_USB');
  assert.match(falta.conserto, /^o lote não conseguiu montá-las pelo MSYS2 \(HTTP 404\); faltam as ferramentas do iPhone por USB/);
});

async function faltasDaMontagemQueFalhou() {
  const maquina = maquinaDoPc({ ausentes: [FERRAMENTAS_DO_APP], montar: () => { throw new Error('ENOSPC: no space left on device'); } });
  return (await acharOsRecursosDoPc(maquina, '/casa/pc', {})).faltas;
}

const MOTIVO_DA_MONTAGEM = /^o lote não conseguiu montá-las pelo MSYS2 \(ENOSPC: no space left on device\); faltam as ferramentas do iPhone por USB/;
const NAO_DEU_DO_ITEM = { oQue: 'iproxy do app ao fechar o Nova', motivo: 'falta NOVA_PROVA_FERRAMENTAS_USB (não definida ou o caminho não existe)' };

for (const codigo of [0, 1]) {
  test(`montagem que falhou e item que sai com ${codigo} e já diz NÃO DEU da variável: a nota ganha o erro da montagem`, async () => {
    const resposta = { codigo, naoDeu: [NAO_DEU_DO_ITEM], texto: `NÃO DEU | ${NAO_DEU_DO_ITEM.oQue} | ${NAO_DEU_DO_ITEM.motivo}` };
    const [doItem, daMontagem, ...outras] = comAsFaltasDoPc(resposta, await faltasDaMontagemQueFalhou()).naoDeu;
    assert.deepEqual(doItem, NAO_DEU_DO_ITEM);
    assert.equal(daMontagem.oQue, 'NOVA_PROVA_FERRAMENTAS_USB: a montagem pelo MSYS2 falhou');
    assert.match(daMontagem.motivo, MOTIVO_DA_MONTAGEM);
    assert.deepEqual(outras, []);
  });
}

test('montagem que falhou e item que cai citando a variável sem NÃO DEU: uma parte só, com o erro da montagem no conserto', async () => {
  const resposta = { codigo: 1, naoDeu: [], texto: 'saída 1\nNOVA_PROVA_FERRAMENTAS_USB undefined' };
  const [parte, ...outras] = comAsFaltasDoPc(resposta, await faltasDaMontagemQueFalhou()).naoDeu;
  assert.equal(parte.oQue, 'NOVA_PROVA_FERRAMENTAS_USB falta neste PC');
  assert.match(parte.motivo, MOTIVO_DA_MONTAGEM);
  assert.deepEqual(outras, []);
});

test('variável que falta sem montagem que falhou e já dita pelo item não ganha parte nova', () => {
  const resposta = { codigo: 0, naoDeu: [NAO_DEU_DO_ITEM], texto: '' };
  const faltas = [{ variavel: 'NOVA_PROVA_FERRAMENTAS_USB', conserto: 'instale o app' }];
  assert.equal(comAsFaltasDoPc(resposta, faltas), resposta);
});

test('montagem que falhou e item que passa sem citar a variável: nada muda', async () => {
  const resposta = { codigo: 0, naoDeu: [], texto: 'PASSOU | outra coisa | ok' };
  assert.equal(comAsFaltasDoPc(resposta, await faltasDaMontagemQueFalhou()), resposta);
});

test('a máquina windows do lote sabe montar as ferramentas USB e a do Mac não', () => {
  const { criarMaquina } = require('../maquina');
  assert.equal(typeof criarMaquina('windows', { iniciar: () => null }).ferramentasUsb.montar, 'function');
  assert.equal(criarMaquina('mac', { iniciar: () => null }).ferramentasUsb, undefined);
});
