'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { executarOLote } = require('../lote');
const { corpoComRoteiro, corpoSemRoteiro, criarGhFalso, criarMaquinaFalsa, pastaTemporaria, prAberta, sha } = require('./auxiliar');

const RECURSOS = '/casa/pc/AppData/Local/Programs/Nova AI/resources';
const ONDE_ESTA = {
  NOVA_PROVA_CHAVE_IPHONE: '/casa/pc/.ssh/id_ed25519_iphone8',
  NOVA_PROVA_FERRAMENTAS_USB: `${RECURSOS}/ios-tools/bin`,
  NOVA_PROVA_APK: `${RECURSOS}/nova-cam-spoofer.apk`,
  NOVA_PROVA_RECURSOS_EMPACOTADOS: RECURSOS,
};
const VARIAVEIS = Object.keys(ONDE_ESTA);
const CONSERTOS = {
  NOVA_PROVA_CHAVE_IPHONE: /^copie a chave ssh do iPhone 8 para ~\/\.ssh\/id_ed25519_iphone8 neste PC/,
  NOVA_PROVA_FERRAMENTAS_USB: /^faltam as ferramentas do iPhone por USB .*instale o Encenario neste PC pelo instalador mais recente/,
  NOVA_PROVA_APK: /^falta o nova-cam-spoofer\.apk em resources do app instalado: instale o Encenario/,
  NOVA_PROVA_RECURSOS_EMPACOTADOS: /^falta a pasta resources de um app instalado: instale o Encenario/,
};
const SAIDA_DO_TYPEERROR = 'FALHOU | a prova parou | TypeError [ERR_INVALID_ARG_TYPE]: The "src" argument must be of type string or an instance of Buffer or URL. Received undefined\n';

function montarAmbiente({ ausentes = [], plataforma = 'windows', ambiente = {}, itemFalha = false, saidaDoItem = 'ok' }) {
  const { gh } = criarGhFalso([prAberta(12, 'c', corpoSemRoteiro)]);
  const roteiro = corpoComRoteiro([['Item que usa o PC', 'node --test scripts/prova/roteiros/lote2/iphone.test.js']], 'windows');
  const maquina = criarMaquinaFalsa({
    commitDe: pasta => (pasta.includes('pr-12') ? sha('c') : sha('0')),
    roteiroDe: pasta => (pasta.includes('pr-12') ? roteiro : ''),
    existe: caminho => !ausentes.includes(caminho),
    itemFalha: () => itemFalha,
    saidaDoItem: () => saidaDoItem,
  });
  Object.assign(maquina, { nome: plataforma, home: async () => '/casa/pc', iphone: { porta: 2223, identidade: '.ssh/id_ed25519_iphone8', conhecidos: '.ssh/known_hosts_iphone8', sudo: '.config/iphone8-sudo' } });
  const reservas = pastaTemporaria();
  const rodarLocal = async () => ({ codigo: 0, saida: 'Corpo gravado', erro: '' });
  const dependencias = { gh, maquina, rodarLocal, reservas, ambiente, agora: () => new Date('2026-11-30T12:00:00Z'), saida: () => null };
  return { dependencias, maquina, reservas };
}

const opcoes = plataforma => ({ plataforma, so: [], publicar: false, semIphone: true, refazer: false });
const envDoItem = maquina => maquina.chamadas.find(({ argv, opcoes: o }) => argv[1] === '--test' && o.cwd.endsWith('/pr-12')).opcoes.env;
const pastaDaEvidencia = reservas => path.join(reservas, '20261130-lote', '12');
const itemDe = reservas => JSON.parse(fs.readFileSync(path.join(pastaDaEvidencia(reservas), 'itens.json'), 'utf8')).find(item => item.nome === 'Item que usa o PC');
const notaDe = reservas => fs.readFileSync(path.join(pastaDaEvidencia(reservas), 'nota.md'), 'utf8');
const naoDeuDaNota = reservas => [...notaDe(reservas).matchAll(/^- Item que usa o PC: (.*?)\. Motivo: (.*)$/gm)].map(([, oQue, motivo]) => ({ oQue, motivo }));

for (const variavel of VARIAVEIS) {
  test(`${variavel} presente na máquina: o item do roteiro recebe o caminho do recurso`, async () => {
    const { dependencias, maquina, reservas } = montarAmbiente({});
    await executarOLote(opcoes('windows'), dependencias);
    assert.equal(envDoItem(maquina)[variavel], ONDE_ESTA[variavel]);
    assert.equal(itemDe(reservas).estado, 'passou');
  });

  test(`${variavel} ausente: o item que cai com TypeError sai com NÃO DEU e o conserto, e a variável não vai ao ambiente`, async () => {
    const { dependencias, maquina, reservas } = montarAmbiente({ ausentes: [ONDE_ESTA[variavel]], itemFalha: true, saidaDoItem: SAIDA_DO_TYPEERROR });
    await executarOLote(opcoes('windows'), dependencias);
    assert.equal(variavel in envDoItem(maquina), false);
    const item = itemDe(reservas);
    assert.equal(item.estado, 'falhou');
    const [parte, ...outras] = naoDeuDaNota(reservas);
    assert.equal(parte.oQue, `${variavel} falta neste PC`);
    assert.deepEqual(outras, []);
    assert.match(parte.motivo, CONSERTOS[variavel]);
    assert.match(item.detalhe, new RegExp(`1 parte\\(s\\) deram NÃO DEU \\(${variavel} falta neste PC\\)`));
  });
}

test('com tudo ausente, o TypeError sem nome de variável cita cada recurso que falta e as outras variáveis não aparecem no ambiente', async () => {
  const { dependencias, maquina, reservas } = montarAmbiente({ ausentes: Object.values(ONDE_ESTA), itemFalha: true, saidaDoItem: SAIDA_DO_TYPEERROR });
  await executarOLote(opcoes('windows'), dependencias);
  assert.deepEqual(VARIAVEIS.filter(variavel => variavel in envDoItem(maquina)), []);
  assert.deepEqual(naoDeuDaNota(reservas).map(parte => parte.oQue), VARIAVEIS.map(variavel => `${variavel} falta neste PC`));
});

test('item que falha por outro motivo, sem citar a variável nem TypeError, não ganha NÃO DEU do recurso ausente', async () => {
  const { dependencias, reservas } = montarAmbiente({ ausentes: [ONDE_ESTA.NOVA_PROVA_APK], itemFalha: true, saidaDoItem: 'FALHOU | o app não abriu | saída 3\n' });
  await executarOLote(opcoes('windows'), dependencias);
  assert.deepEqual(naoDeuDaNota(reservas), []);
});

test('item que falha citando a variável ausente e já tem o próprio NÃO DEU dela não repete o aviso', async () => {
  const saida = 'NÃO DEU | instalar um APK pelo app | sem o APK do Nova (NOVA_PROVA_APK)\nFALHOU | outra parte | x\n';
  const { dependencias, reservas } = montarAmbiente({ ausentes: [ONDE_ESTA.NOVA_PROVA_APK], itemFalha: true, saidaDoItem: saida });
  await executarOLote(opcoes('windows'), dependencias);
  assert.deepEqual(naoDeuDaNota(reservas).map(parte => parte.oQue), ['instalar um APK pelo app']);
});

test('item que passa não ganha NÃO DEU mesmo com recurso ausente', async () => {
  const { dependencias, reservas } = montarAmbiente({ ausentes: [ONDE_ESTA.NOVA_PROVA_CHAVE_IPHONE] });
  await executarOLote(opcoes('windows'), dependencias);
  const item = itemDe(reservas);
  assert.equal(item.estado, 'passou');
  assert.deepEqual(naoDeuDaNota(reservas), []);
});

test('a variável já definida no ambiente do lote vale mais que o lugar de sempre, e some se o caminho dela não existe', async () => {
  const definido = { NOVA_PROVA_APK: '/discos/d/nova-cam-spoofer.apk', NOVA_PROVA_CHAVE_IPHONE: '/discos/d/sumiu' };
  const { dependencias, maquina, reservas } = montarAmbiente({ ambiente: definido, ausentes: ['/discos/d/sumiu'], itemFalha: true, saidaDoItem: 'TypeError NOVA_PROVA_CHAVE_IPHONE' });
  await executarOLote(opcoes('windows'), dependencias);
  const env = envDoItem(maquina);
  assert.equal(env.NOVA_PROVA_APK, '/discos/d/nova-cam-spoofer.apk');
  assert.equal(env.NOVA_PROVA_CHAVE_IPHONE, undefined);
  assert.deepEqual(naoDeuDaNota(reservas).map(parte => parte.oQue), ['NOVA_PROVA_CHAVE_IPHONE falta neste PC']);
});

test('no Mac o lote não preenche nenhuma das quatro variáveis e não procura nada no PC', async () => {
  const { dependencias, maquina } = montarAmbiente({ plataforma: 'mac' });
  await executarOLote(opcoes('mac'), dependencias);
  assert.deepEqual(VARIAVEIS.filter(variavel => variavel in envDoItem(maquina)), []);
  const procurou = maquina.chamadas.some(({ argv }) => argv[1] === '-e' && argv.slice(3).some(argumento => String(argumento).includes('resources')));
  assert.equal(procurou, false);
});

test('instalação limpa do Encenario: sem a pasta Programs\\Nova AI, o lote usa os recursos de Programs\\Encenario', async () => {
  const { dependencias, maquina, reservas } = montarAmbiente({ ausentes: ['/casa/pc/AppData/Local/Programs/Nova AI'] });
  await executarOLote(opcoes('windows'), dependencias);
  const encenario = '/casa/pc/AppData/Local/Programs/Encenario/resources';
  assert.equal(envDoItem(maquina).NOVA_PROVA_RECURSOS_EMPACOTADOS, encenario);
  assert.equal(envDoItem(maquina).NOVA_PROVA_APK, `${encenario}/nova-cam-spoofer.apk`);
  assert.equal(itemDe(reservas).estado, 'passou');
});

test('quem atualizou o Nova AI continua em Programs\\Nova AI, que o lote prefere quando ela existe', async () => {
  const { dependencias, maquina } = montarAmbiente({});
  await executarOLote(opcoes('windows'), dependencias);
  assert.equal(envDoItem(maquina).NOVA_PROVA_RECURSOS_EMPACOTADOS, RECURSOS);
});
