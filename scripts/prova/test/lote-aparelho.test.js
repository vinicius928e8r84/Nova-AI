'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { executarOLote } = require('../lote');
const { CONSERTO_DO_PYMOBILEDEVICE3 } = require('../ferramentas-da-maquina');
const { corpoComRoteiro, corpoSemRoteiro, criarGhFalso, criarMaquinaFalsa, pastaTemporaria, prAberta, sha } = require('./auxiliar');

const PRONTO = { codigo: 0, saida: '', erro: '' };
const ROTEIRO = corpoComRoteiro([['A ponte do aparelho', 'node --test scripts/prova/test/ponte.test.js']]);
const PYMOBILEDEVICE3_DO_MAC = '/opt/prova/.nova-prova/bin/pymobiledevice3';

function respostaDoIphone(remoto, estado) {
  if (remoto.includes("'/var/jb/usr/bin/dpkg-deb' '-f'") || remoto.includes("'/var/jb/usr/bin/dpkg-query' '-W'")) return { ...PRONTO, saida: '0.1-41\n' };
  if (remoto.includes('instalado difere do deb')) return { ...PRONTO, saida: 'abcdef0123456789\n' };
  if (remoto.includes('SpringBoard$')) return { ...PRONTO, saida: `${++estado.pid} /SpringBoard\n` };
  if (remoto.endsWith("'mediaserverd'")) return { ...PRONTO, saida: `${++estado.pid} /usr/sbin/mediaserverd\n` };
  return PRONTO;
}

const achaOPymobiledevice3 = argv => argv[0] === 'sh' && String(argv[2]).includes('NOVA_PYMOBILEDEVICE3');
const respostaDaBusca = achou => (achou ? { ...PRONTO, saida: `${PYMOBILEDEVICE3_DO_MAC}\n` } : { ...PRONTO, codigo: 1 });

function respostaDoMacFalso(argv, simulado) {
  if (argv[0] === 'ssh') return respostaDoIphone(argv.at(-1), simulado.estado);
  if (argv[0] === 'scp') return PRONTO;
  return achaOPymobiledevice3(argv) ? respostaDaBusca(simulado.achouOPymobiledevice3) : null;
}

function montarAmbiente({ arquivos = ['app/a.js'], achouOPymobiledevice3 = false, saidaDoItem, itemFalha = false, semIphone = true }) {
  const pr = prAberta(12, 'c', corpoSemRoteiro);
  const { gh } = criarGhFalso([pr], { 12: arquivos });
  const maquina = criarMaquinaFalsa({
    commitDe: pasta => (pasta.includes('pr-12') ? sha('c') : sha('0')),
    roteiroDe: pasta => (pasta.includes('pr-12') ? ROTEIRO : ''),
    itemFalha: () => itemFalha,
    ...(saidaDoItem ? { saidaDoItem: () => saidaDoItem } : {}),
  });
  const linhaDoTempo = [];
  const simulado = { estado: { pid: 100 }, achouOPymobiledevice3 };
  const executar = maquina.executar;
  maquina.executar = async (argv, opcoes = {}) => {
    linhaDoTempo.push({ argv, opcoes });
    return respostaDoMacFalso(argv, simulado) || executar(argv, opcoes);
  };
  const reservas = pastaTemporaria();
  const senha = path.join(reservas, 'senha');
  fs.writeFileSync(senha, 'segredo\n');
  const dependencias = { gh, maquina, rodarLocal: async () => ({ ...PRONTO, saida: 'Corpo gravado' }), reservas, agora: () => new Date('2026-11-30T12:00:00Z'), saida: () => null };
  const opcoes = { plataforma: 'mac', so: [], publicar: false, semIphone, refazer: false, senhaIphone: senha };
  return { dependencias, opcoes, linhaDoTempo, reservas };
}

const posicao = (linhaDoTempo, achar) => linhaDoTempo.findIndex(achar);
const instalouODeb = deb => ({ argv }) => argv[0] === 'ssh' && argv.at(-1).includes(`'/var/jb/usr/bin/dpkg' '-i' '/var/mobile/.nova-lote/${deb}'`);
const rodouOItemNo = pasta => ({ argv, opcoes }) => argv[1] === '--test' && opcoes.cwd.endsWith(pasta);
const notaDe = reservas => fs.readFileSync(path.join(reservas, '20261130-lote', '12', 'nota.md'), 'utf8');
const itensDe = reservas => JSON.parse(fs.readFileSync(path.join(reservas, '20261130-lote', '12', 'itens.json'), 'utf8'));

test('a PR que toca a ponte: o lote instala o pacote do head antes dos itens do roteiro e só devolve o anterior depois deles', async () => {
  const { dependencias, opcoes, linhaDoTempo, reservas } = montarAmbiente({ arquivos: ['iphone/camera/Quadros.m'], semIphone: false });
  await executarOLote(opcoes, dependencias);
  const head = posicao(linhaDoTempo, instalouODeb('camera-head.deb'));
  const itemNoHead = posicao(linhaDoTempo, rodouOItemNo('/pr-12'));
  const itemNaMain = posicao(linhaDoTempo, rodouOItemNo('/main'));
  const anterior = posicao(linhaDoTempo, instalouODeb('com.aquiles.obsgraph-bridge-anterior.deb'));
  assert.ok(head >= 0 && itemNoHead >= 0 && itemNaMain >= 0 && anterior >= 0);
  assert.ok(head < itemNoHead && itemNoHead < anterior && itemNaMain < anterior, `head ${head}, item ${itemNoHead}/${itemNaMain}, anterior ${anterior}`);
  const itens = itensDe(reservas);
  assert.deepEqual(itens.slice(-3).map(item => [item.nome, item.estado]), [
    ['iPhone: o respring volta com o head instalado', 'passou'],
    ['A ponte do aparelho', 'passou'],
    ['iPhone camera: volta ao estado anterior', 'passou'],
  ]);
  assert.match(itens.find(item => item.nome.startsWith('iPhone camera: o pacote do head')).detalhe, /instalou 0\.1-41 \(build abcdef012345\) no lugar da 0\.1-41 \(build abcdef012345\)/);
});

test('o pymobiledevice3 achado no Mac vai para o item em NOVA_PYMOBILEDEVICE3, com o HOME ainda isolado', async () => {
  const { dependencias, opcoes, linhaDoTempo } = montarAmbiente({ achouOPymobiledevice3: true });
  await executarOLote(opcoes, dependencias);
  const item = linhaDoTempo.find(rodouOItemNo('/pr-12'));
  assert.equal(item.opcoes.env.NOVA_PYMOBILEDEVICE3, PYMOBILEDEVICE3_DO_MAC);
  assert.match(item.opcoes.env.HOME, /pr-12-dados\/casa$/);
});

test('sem o pymobiledevice3 no Mac, o item que falha por ele vira NÃO DEU com o conserto na nota', async () => {
  const { dependencias, opcoes, reservas } = montarAmbiente({ itemFalha: true, saidaDoItem: 'FALHOU: o pymobiledevice3 não foi achado (defina NOVA_PYMOBILEDEVICE3)\n' });
  await executarOLote(opcoes, dependencias);
  const nota = notaDe(reservas);
  assert.ok(nota.includes(`- A ponte do aparelho: o pymobiledevice3 falta na máquina. Motivo: ${CONSERTO_DO_PYMOBILEDEVICE3}`));
  assert.match(itensDe(reservas).at(-1).detalhe, /NÃO DEU \(o pymobiledevice3 falta na máquina\)/);
});

test('sem o pymobiledevice3 no Mac, item que passa ou que falha por outro motivo não ganha o NÃO DEU dele', async () => {
  const passou = montarAmbiente({ saidaDoItem: 'ok, o pymobiledevice3 nem foi usado\n' });
  await executarOLote(passou.opcoes, passou.dependencias);
  assert.doesNotMatch(notaDe(passou.reservas), /falta na máquina/);
  const outro = montarAmbiente({ itemFalha: true, saidaDoItem: 'FALHOU: a câmera não abriu\n' });
  await executarOLote(outro.opcoes, outro.dependencias);
  assert.doesNotMatch(notaDe(outro.reservas), /falta na máquina/);
});
