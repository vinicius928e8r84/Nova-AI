'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { ErroDeUso, lerArgumentos } = require('../argumentos');
const { executarOLote } = require('../lote');
const { issuesQueAPrFecha } = require('../prs-do-lote');
const { imprimirATabela } = require('../tabela');
const { corpoComProva, corpoComRoteiro, corpoSemRoteiro, criarMaquinaFalsa, pastaTemporaria, prAberta, sha } = require('./auxiliar');

const COMMIT_DO_LOTE = sha('f');
const MENU_DA_MAIN = ['NOVA', 'ASSISTENTE DE IA', 'GRAVAÇÃO DE TELA', 'CAM LIVE'];

const roteiroCom = (arquivo, extras = '') => corpoComRoteiro([[`Teste ${arquivo}`, `node --test ${arquivo}`]]).replace('Plataformas: mac', `Plataformas: mac${extras}`);
const textoDoMenu = entradas => JSON.stringify({ title: 'Nova AI', rootChildren: 1, api: 'object', text: `${entradas.join('\n')}\n12:00:00` });

function criarGhDoLote(prs, arquivos) {
  const chamadas = [];
  const gh = async args => {
    chamadas.push(args);
    if (args[0] === 'repo') return JSON.stringify({ nameWithOwner: 'dono/repo' });
    const pr = prs.find(aberta => aberta.number === Number(args[2]));
    return JSON.stringify({ ...pr, files: (arquivos[pr.number] || ['app/a.js']).map(caminho => ({ path: caminho })) });
  };
  return { gh, chamadas };
}

const cabecaBuscada = (estado, config) => config.mudou[estado.buscado] || config.cabecas[estado.buscado];

const RESPOSTAS_DO_GIT = {
  fetch: ({ resto }, estado) => {
    estado.buscado = Number(/pull\/(\d+)\/head/.exec(resto.join(' '))[1]);
    return null;
  },
  'rev-parse': ({ pasta, resto }, estado, config) => (resto[0] === 'FETCH_HEAD' ? { saida: `${cabecaBuscada(estado, config)}\n` } : null) || (pasta.endsWith('/lote') ? { saida: `${COMMIT_DO_LOTE}\n` } : null),
  'ls-tree': ({ resto }, estado, config) => ({ saida: config.roteiroNoCommit(resto[1], resto.at(-1)) ? `${resto.at(-1)}\n` : '' }),
  show: ({ resto }, estado, config) => ({ saida: config.roteiroNoCommit(...resto[0].split(':')) }),
  '-c': ({ argv }, estado, config) => ({ codigo: config.conflitos.includes(argv.at(-1)) ? 1 : 0, erro: 'CONFLICT' }),
  diff: () => ({ saida: 'app/Quadros.m\n' }),
};

function responderAoGit(argv, estado, config) {
  const [, , pasta, sub, ...resto] = argv;
  const responder = RESPOSTAS_DO_GIT[sub];
  return responder ? responder({ argv, pasta, resto }, estado, config) : null;
}

const leResultado = argv => argv[1] === '-e' && argv[2].includes('readFileSync');

const menuPelaPasta = (pasta, config) => ({ 'lote-dados': config.menuDoLote, 'main-dados': MENU_DA_MAIN })[/\/(lote-dados|main-dados)\//.exec(pasta)?.[1]];

const falhaNoLote = (argv, opcoes, config) => config.falhas.includes(argv[2]) && opcoes.cwd.endsWith('/lote');

function responderAoNode(argv, opcoes, config) {
  const menu = leResultado(argv) ? menuPelaPasta(argv[3], config) : null;
  if (menu) return { saida: textoDoMenu(menu) };
  return argv[1] === '--test' ? { codigo: falhaNoLote(argv, opcoes, config) ? 1 : 0, saida: 'ok' } : null;
}

const RESPONDEDORES = { git: (argv, opcoes, estado, config) => responderAoGit(argv, estado, config), node: (argv, opcoes, estado, config) => responderAoNode(argv, opcoes, config) };

function montarOLote({ prs, arquivos = {}, roteiros = {}, conflitos = [], falhas = [], mudou = {}, menuDoLote = MENU_DA_MAIN }) {
  const cabecas = Object.fromEntries(prs.map(pr => [pr.number, pr.headRefOid]));
  const roteiroNoCommit = (commit, caminho) => (roteiros[commit] || {})[/roteiros\/(\d+)\.md$/.exec(caminho)[1]] || '';
  const config = { cabecas, roteiroNoCommit, conflitos, falhas, mudou, menuDoLote };
  const maquina = criarMaquinaFalsa();
  const executarOriginal = maquina.executar;
  const estado = { buscado: null };
  maquina.executar = async (argv, opcoes = {}) => {
    const responder = RESPONDEDORES[argv[0]];
    const especial = responder ? responder(argv, opcoes, estado, config) : null;
    if (!especial) return executarOriginal(argv, opcoes);
    maquina.chamadas.push({ argv, opcoes });
    return { codigo: 0, saida: '', erro: '', ...especial };
  };
  const registros = [];
  const rodarLocal = async (comando, args) => {
    registros.push({ comando, args, nota: fs.readFileSync(args[args.indexOf('--nota') + 1], 'utf8') });
    return { codigo: 0, saida: 'Corpo gravado', erro: '' };
  };
  const { gh } = criarGhDoLote(prs, arquivos);
  const dependencias = { gh, maquina, rodarLocal, reservas: pastaTemporaria(), agora: () => new Date('2026-12-10T12:00:00Z'), saida: () => null };
  return { dependencias, maquina, registros };
}

const opcoesDoLote = (lote, extras = {}) => ({ plataforma: 'mac', so: [], lote, publicar: true, semIphone: true, refazer: false, ...extras });
const argumentoDe = (registro, nome) => registro.args[registro.args.indexOf(nome) + 1];
const registroDa = (registros, letra) => registros.find(registro => argumentoDe(registro, '--head') === sha(letra));
const mergesDe = maquina => maquina.chamadas.filter(({ argv }) => argv.includes('merge') && !argv.includes('--abort')).map(({ argv }) => argv.at(-1));
const aberturasDoApp = maquina => maquina.chamadas.filter(({ argv }) => argv[1] === 'node_modules/electron/cli.js');

test('--prs mescla o head exato de cada PR na ordem dada, abre o app uma vez e publica cada prova no head da PR', async () => {
  const prs = [prAberta(20, 'a', corpoSemRoteiro), prAberta(21, 'b', corpoSemRoteiro)];
  const roteiros = { [sha('a')]: { 20: roteiroCom('a.test.js') }, [sha('b')]: { 21: roteiroCom('b.test.js') } };
  const { dependencias, maquina, registros } = montarOLote({ prs, roteiros });
  const { linhas } = await executarOLote(opcoesDoLote([21, 20]), dependencias);
  assert.deepEqual(mergesDe(maquina), [sha('b'), sha('a')]);
  assert.equal(aberturasDoApp(maquina).length, 2);
  assert.deepEqual(maquina.travas, { travou: 1, destravou: 1 });
  assert.deepEqual(linhas.map(linha => [linha.numero, linha.cobertura]), [[21, 'total'], [20, 'total']]);
  assert.equal(argumentoDe(registroDa(registros, 'a'), '--cobertura'), 'total');
  assert.match(registroDa(registros, 'a').nota, /Prova em lote: o commit ffffffff é a main com os heads #21 bbbbbbbb, #20 aaaaaaaa mesclados/);
  assert.match(registroDa(registros, 'a').nota, /Teste a\.test\.js/);
  assert.doesNotMatch(registroDa(registros, 'a').nota, /Teste b\.test\.js/);
});

test('--prs: o item que falha bloqueia só a PR dona do roteiro', async () => {
  const prs = [prAberta(20, 'a', corpoSemRoteiro), prAberta(21, 'b', corpoSemRoteiro)];
  const roteiros = { [sha('a')]: { 20: roteiroCom('a.test.js') }, [sha('b')]: { 21: roteiroCom('b.test.js') } };
  const { dependencias, registros } = montarOLote({ prs, roteiros, falhas: ['b.test.js'] });
  await executarOLote(opcoesDoLote([20, 21]), dependencias);
  assert.equal(argumentoDe(registroDa(registros, 'a'), '--cobertura'), 'total');
  assert.equal(argumentoDe(registroDa(registros, 'b'), '--cobertura'), 'parcial');
});

test('--prs: o item do iPhone do lote só entra na prova da PR que toca um pacote do iPhone', async () => {
  const prs = [prAberta(20, 'a', corpoSemRoteiro), prAberta(21, 'b', corpoSemRoteiro)];
  const roteiros = { [sha('a')]: { 20: roteiroCom('a.test.js') }, [sha('b')]: { 21: roteiroCom('b.test.js') } };
  const { dependencias, registros } = montarOLote({ prs, roteiros, arquivos: { 21: ['iphone/camera/Tweak.x'] } });
  await executarOLote(opcoesDoLote([20, 21]), dependencias);
  assert.doesNotMatch(registroDa(registros, 'a').nota, /iPhone: pacotes do head/);
  assert.match(registroDa(registros, 'b').nota, /iPhone: pacotes do head | comum | pulado | a rodada foi feita com --sem-iphone/);
});

test('--prs: a PR que conflita com o lote fica para o próximo lote, sem publicar nada nela', async () => {
  const prs = [prAberta(20, 'a', corpoSemRoteiro), prAberta(21, 'b', corpoSemRoteiro)];
  const roteiros = { [sha('a')]: { 20: roteiroCom('a.test.js') }, [sha('b')]: { 21: roteiroCom('b.test.js') } };
  const { dependencias, registros, maquina } = montarOLote({ prs, roteiros, conflitos: [sha('b')] });
  const { linhas } = await executarOLote(opcoesDoLote([20, 21]), dependencias);
  assert.deepEqual(registros.map(registro => argumentoDe(registro, '--head')), [sha('a')]);
  assert.deepEqual(linhas[1].faltou, ['próximo lote: conflita com o lote em app/Quadros.m']);
  assert.ok(maquina.chamadas.some(({ argv }) => argv.includes('--abort')));
  assert.doesNotMatch(registros[0].nota, /#21/);
});

test('--prs: sem roteiros/<PR>.md vale o roteiro da issue que a PR fecha', async () => {
  const prs = [prAberta(517, 'a', `${corpoSemRoteiro}\nCloses #514\n`)];
  const roteiros = { [sha('a')]: { 514: roteiroCom('a.test.js') } };
  const { dependencias, registros } = montarOLote({ prs, roteiros });
  await executarOLote(opcoesDoLote([517]), dependencias);
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'total');
  assert.match(registros[0].nota, /Teste a\.test\.js/);
});

test('--prs: PR sem roteiro nem da issue fica fora e a declaração do menu dela não vale para o lote', async () => {
  const comMenu = roteiroCom('b.test.js', '\nMenu sem: GRAVAÇÃO DE TELA');
  const prs = [prAberta(20, 'a', corpoSemRoteiro), prAberta(21, 'b', `${corpoSemRoteiro}\nCloses #300\n`)];
  const roteiros = { [sha('a')]: { 20: roteiroCom('a.test.js') }, [sha('b')]: { 999: comMenu } };
  const { dependencias, registros, maquina } = montarOLote({ prs, roteiros });
  const { linhas } = await executarOLote(opcoesDoLote([20, 21]), dependencias);
  assert.deepEqual(mergesDe(maquina), [sha('a')]);
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'total');
  assert.deepEqual(linhas[1].faltou, ['próximo lote: sem roteiro: o head não tem scripts/prova/roteiros/21.md nem scripts/prova/roteiros/300.md']);
});

test('--prs: o menu do lote aceita as entradas que cada PR declara tirar', async () => {
  const prs = [prAberta(20, 'a', corpoSemRoteiro), prAberta(21, 'b', corpoSemRoteiro)];
  const roteiros = {
    [sha('a')]: { 20: roteiroCom('a.test.js', '\nMenu sem: ASSISTENTE DE IA') },
    [sha('b')]: { 21: roteiroCom('b.test.js', '\nMenu sem: GRAVAÇÃO DE TELA') },
  };
  const { dependencias, registros } = montarOLote({ prs, roteiros, menuDoLote: ['NOVA', 'CAM LIVE'] });
  await executarOLote(opcoesDoLote([20, 21]), dependencias);
  assert.deepEqual(registros.map(registro => argumentoDe(registro, '--cobertura')), ['total', 'total']);
  assert.match(registros[0].nota, /a PR tira de propósito: ASSISTENTE DE IA, GRAVAÇÃO DE TELA/);
});

test('--prs: a PR pulada por já ter prova entra no lote como base, no head exato e na ordem dada, sem nova publicação; o Menu sem dela vale e a nota a cita', async () => {
  const prs = [prAberta(20, 'a', corpoComProva(sha('a'))), prAberta(21, 'b', corpoSemRoteiro)];
  const roteiros = {
    [sha('a')]: { 20: roteiroCom('a.test.js', '\nMenu sem: ASSISTENTE DE IA') },
    [sha('b')]: { 21: roteiroCom('b.test.js', '\nMenu sem: GRAVAÇÃO DE TELA') },
  };
  const { dependencias, maquina, registros } = montarOLote({ prs, roteiros, menuDoLote: ['NOVA', 'CAM LIVE'] });
  const resultado = await executarOLote(opcoesDoLote([20, 21]), dependencias);
  assert.deepEqual(resultado.comProva, [20]);
  assert.deepEqual(mergesDe(maquina), [sha('a'), sha('b')]);
  assert.deepEqual(registros.map(registro => argumentoDe(registro, '--head')), [sha('b')]);
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'total');
  assert.match(registros[0].nota, /a PR tira de propósito: ASSISTENTE DE IA, GRAVAÇÃO DE TELA/);
  assert.match(registros[0].nota, /com os heads #20 aaaaaaaa, #21 bbbbbbbb mesclados/);
  assert.doesNotMatch(registros[0].nota, /Teste a\.test\.js/);
  assert.match(resultado.composicao, /com #20 aaaaaaaa \(já provada\), #21 bbbbbbbb\./);
});

test('--prs: a já provada que conflita não entra como base, não vira linha da tabela e a composição diz por quê', async () => {
  const prs = [prAberta(20, 'a', corpoComProva(sha('a'))), prAberta(21, 'b', corpoSemRoteiro)];
  const roteiros = { [sha('b')]: { 21: roteiroCom('b.test.js') } };
  const { dependencias, registros } = montarOLote({ prs, roteiros, conflitos: [sha('a')] });
  const resultado = await executarOLote(opcoesDoLote([20, 21]), dependencias);
  assert.deepEqual(resultado.linhas.map(linha => linha.numero), [21]);
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'total');
  assert.match(resultado.composicao, /com #21 bbbbbbbb\. Fora deste lote: #20 \(já provada; não entrou como base: conflita com o lote em app\/Quadros\.m\)\./);
});

test('--prs pula a PR com prova válida no head, deixa o rascunho fora e não mescla o head que mudou', async () => {
  const prs = [prAberta(20, 'a', corpoComProva(sha('a'))), prAberta(21, 'b', corpoSemRoteiro, { isDraft: true }), prAberta(22, 'c', corpoSemRoteiro)];
  const roteiros = { [sha('c')]: { 22: roteiroCom('c.test.js') } };
  const { dependencias, registros, maquina } = montarOLote({ prs, roteiros, mudou: { 22: sha('d') } });
  const resultado = await executarOLote(opcoesDoLote([20, 21, 22]), dependencias);
  assert.deepEqual(resultado.comProva, [20]);
  assert.deepEqual(resultado.linhas.map(linha => [linha.numero, linha.faltou]), [[21, ['próximo lote: a PR é rascunho']], [22, ['próximo lote: o head mudou durante o lote (agora dddddddd)']]]);
  assert.deepEqual(registros, []);
  assert.deepEqual(mergesDe(maquina), [sha('a')]);
  assert.equal(aberturasDoApp(maquina).length, 1);
});

test('a tabela do lote mostra a composição do commit e quem ficou de fora', async () => {
  const prs = [prAberta(20, 'a', corpoSemRoteiro), prAberta(21, 'b', corpoSemRoteiro)];
  const roteiros = { [sha('a')]: { 20: roteiroCom('a.test.js') }, [sha('b')]: { 21: roteiroCom('b.test.js') } };
  const { dependencias } = montarOLote({ prs, roteiros, conflitos: [sha('b')] });
  const saidas = [];
  imprimirATabela(await executarOLote(opcoesDoLote([20, 21]), dependencias), opcoesDoLote([20, 21]), texto => saidas.push(texto));
  assert.match(saidas.join('\n'), /Lote ffffffff: main 00000000 com #20 aaaaaaaa\. Fora deste lote: #21 \(próximo lote: conflita com o lote em app\/Quadros\.m\)\./);
});

test('issuesQueAPrFecha lê Closes/Fixes com # ou com o link da issue', () => {
  assert.deepEqual(issuesQueAPrFecha('texto\nCloses #514\nFixes https://github.com/dono/repo/issues/518\nRefs #9\n'), [514, 518]);
  assert.deepEqual(issuesQueAPrFecha(''), []);
});

test('lerArgumentos: --prs lê a lista na ordem e recusa lista ruim, repetida ou junto com --pr', () => {
  assert.deepEqual(lerArgumentos(['mac', '--prs', '519,517,504']).lote, [519, 517, 504]);
  assert.deepEqual(lerArgumentos(['mac']).lote, []);
  assert.throws(() => lerArgumentos(['mac', '--prs', '519,,504']), ErroDeUso);
  assert.throws(() => lerArgumentos(['mac', '--prs', '519,519']), ErroDeUso);
  assert.throws(() => lerArgumentos(['mac', '--prs', '519', '--pr', '517']), ErroDeUso);
});
