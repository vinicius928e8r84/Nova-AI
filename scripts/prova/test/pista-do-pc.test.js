'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { executarOLote } = require('../lote');
const { criarMaquina } = require('../maquina');
const { criarPacotesNoWsl } = require('../pacotes-no-wsl');
const { corpoComRoteiro, corpoSemRoteiro, criarGhFalso, criarMaquinaFalsa, pastaTemporaria, prAberta, sha } = require('./auxiliar');

const pronto = { codigo: 0, saida: '', erro: '' };

test('pacotes no WSL: monta pelo wsl.exe sem shell no meio, com a url, o commit, a PR e a saída em barras normais', async () => {
  const chamadas = [];
  const pacotes = criarPacotesNoWsl({ rodarProcesso: async (...argumentos) => { chamadas.push(argumentos); return pronto; } });
  const saida = await pacotes.montar({ url: 'https://exemplo.invalido/r.git', commit: sha('a'), pr: 12, saida: 'C:\\Temp\\nova-lote\\pacotes-pr-12' });
  assert.equal(saida, 'C:\\Temp\\nova-lote\\pacotes-pr-12');
  const [programa, args, opcoes] = chamadas[0];
  assert.equal(programa, 'wsl.exe');
  assert.deepEqual(args.slice(0, 5), ['-d', 'Ubuntu', '--exec', 'sh', '-c']);
  assert.deepEqual(args.slice(6), ['sh', 'https://exemplo.invalido/r.git', sha('a'), '12', 'C:/Temp/nova-lote/pacotes-pr-12']);
  assert.match(args[5], /iphone\/retrato\/montar-pacotes\.sh/);
  assert.match(args[5], /git fetch -q origin "pull\/\$pr\/head"/);
  assert.equal(opcoes.tempo, 2400000);
});

test('pacotes no WSL: a main entra sem PR, e a falha mostra o fim do erro sem os bytes nulos do wsl.exe', async () => {
  const chamadas = [];
  const falha = { codigo: 1, saida: '', erro: 'f\0a\0l\0t\0a\0 o SDK\n' };
  const pacotes = criarPacotesNoWsl({ rodarProcesso: async (...argumentos) => { chamadas.push(argumentos); return falha; } });
  await assert.rejects(pacotes.montar({ url: 'u', commit: sha('b'), saida: 'C:\\x' }), error => /saiu com 1: falta o SDK/.test(error.message) && !error.message.includes('\0'));
  assert.equal(chamadas[0][1][9], '0');
});

test('pacotes no WSL: limpar apaga só a pasta de trabalho do lote', async () => {
  const chamadas = [];
  const pacotes = criarPacotesNoWsl({ rodarProcesso: async (...argumentos) => { chamadas.push(argumentos); return pronto; } });
  await pacotes.limpar();
  assert.equal(chamadas[0][1][5], 'rm -rf "$HOME/nova-lote-wsl"');
});

test('a máquina windows monta os pacotes no WSL e o mac não', () => {
  assert.equal(typeof criarMaquina('windows', { rodarProcesso: async () => pronto }).pacotes.montar, 'function');
  assert.equal(criarMaquina('mac', { rodarProcesso: async () => pronto, iniciar: () => null }).pacotes, undefined);
});

function montarOLoteDoPc(roteiro = '') {
  const montagens = [];
  const limpezas = [];
  const pacotes = {
    montar: async pedido => { montagens.push(pedido); return pedido.saida; },
    limpar: async () => { limpezas.push(1); },
  };
  const { gh } = criarGhFalso([prAberta(12, 'c', corpoSemRoteiro)], { 12: ['iphone/proxy/tool/main.m'] });
  const maquina = criarMaquinaFalsa({ commitDe: pasta => (/pr-12/.test(pasta) ? sha('c') : sha('0')), roteiroDe: () => roteiro });
  Object.assign(maquina, { nome: 'windows', pacotes, caminho: path.posix });
  const reservas = pastaTemporaria();
  const senha = path.join(reservas, 'senha');
  fs.writeFileSync(senha, 'segredo\n');
  const dependencias = { gh, maquina, rodarLocal: async () => ({ ...pronto, saida: 'Corpo gravado' }), reservas, agora: () => new Date('2026-11-30T12:00:00Z'), saida: () => null };
  return { dependencias, maquina, montagens, limpezas, senha };
}

test('lote windows: monta a main e o head no WSL, sem pular os itens do iPhone, e limpa o WSL no começo e no fim', async () => {
  const { dependencias, maquina, montagens, limpezas, senha } = montarOLoteDoPc();
  const { linhas } = await executarOLote({ plataforma: 'windows', so: [], publicar: false, semIphone: false, refazer: false, senhaIphone: senha }, dependencias);
  assert.equal(montagens.length, 2);
  assert.deepEqual(montagens.map(montagem => [montagem.commit, montagem.pr]), [[sha('0'), undefined], [sha('c'), 12]]);
  assert.ok(montagens.every(montagem => montagem.url === 'https://github.com/dono/repo.git'));
  assert.deepEqual(montagens.map(montagem => montagem.saida), ['/tmp/nova-lote/pacotes-main', '/tmp/nova-lote/pacotes-pr-12']);
  assert.equal(limpezas.length, 2);
  assert.doesNotMatch(linhas[0].faltou.join(' '), /não monta os pacotes/);
  assert.ok(maquina.chamadas.some(({ argv }) => argv[0] === 'ssh' && argv.at(-1).endsWith("'uname' '-m'")));
  assert.ok(!maquina.chamadas.some(({ argv }) => argv.join(' ').includes('fm-mac')));
  assert.deepEqual(maquina.travas, { travou: 1, destravou: 1 });
});

test('lote windows: se a montagem no WSL falha, o item do iPhone falha com o motivo, o WSL é limpo e a trava solta', async () => {
  const { dependencias, maquina, limpezas, senha } = montarOLoteDoPc();
  maquina.pacotes.montar = async () => { throw new Error('montar os pacotes no WSL saiu com 1: falta o SDK do iOS 16.5'); };
  const { linhas } = await executarOLote({ plataforma: 'windows', so: [], publicar: false, semIphone: false, refazer: false, senhaIphone: senha }, dependencias);
  assert.match(linhas[0].faltou.join(' ') + linhas[0].estados.windows, /FALHOU/);
  assert.equal(limpezas.length, 2);
  assert.deepEqual(maquina.travas, { travou: 1, destravou: 1 });
});

test('lote windows: a montagem no WSL falhando não derruba os itens do roteiro da PR nem diz que o head não tem roteiro', async () => {
  const roteiro = corpoComRoteiro([['Teste do botão', 'node --test app/test/botao.test.js']], 'windows');
  const { dependencias, maquina, senha } = montarOLoteDoPc(roteiro);
  maquina.pacotes.montar = async () => { throw new Error('montar os pacotes no WSL saiu com 1: falta o SDK do iOS 16.5'); };
  const { linhas } = await executarOLote({ plataforma: 'windows', so: [], publicar: false, semIphone: false, refazer: false, senhaIphone: senha }, dependencias);
  assert.doesNotMatch(linhas[0].faltou.join(' '), /arquivo do roteiro/);
  assert.match(linhas[0].faltou.join(' '), /iPhone: pacotes do head: a montagem dos pacotes falhou: .*falta o SDK/);
  assert.equal(linhas[0].estados.windows, 'FALHOU');
  assert.ok(maquina.chamadas.some(({ argv }) => argv.includes('app/test/botao.test.js')));
});

test('lote windows com --sem-iphone não monta nada nem mexe no aparelho', async () => {
  const { dependencias, maquina, montagens, senha } = montarOLoteDoPc();
  await executarOLote({ plataforma: 'windows', so: [], publicar: false, semIphone: true, refazer: false, senhaIphone: senha }, dependencias);
  assert.equal(montagens.length, 0);
  assert.ok(!maquina.chamadas.some(({ argv }) => argv[0] === 'ssh'));
});

test('lote mac sem WSL: continua montando pelo montar-pacotes.sh do clone, na própria máquina', async () => {
  const { dependencias, maquina, senha } = montarOLoteDoPc();
  delete maquina.pacotes;
  maquina.nome = 'mac';
  await executarOLote({ plataforma: 'mac', so: [], publicar: false, semIphone: false, refazer: false, senhaIphone: senha }, dependencias);
  const montagens = maquina.chamadas.filter(({ argv }) => argv[0] === 'sh' && argv[1].endsWith('iphone/retrato/montar-pacotes.sh'));
  assert.equal(montagens.length, 2);
  assert.deepEqual(montagens.map(({ argv }) => argv[3]), ['/tmp/nova-lote/pacotes-main', '/tmp/nova-lote/pacotes-pr-12']);
});
