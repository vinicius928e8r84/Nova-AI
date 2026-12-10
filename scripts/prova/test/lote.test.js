'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { executarOLote } = require('../lote');
const { fecharAMesa } = require('../mesa');
const { imprimirATabela } = require('../tabela');
const { corpoComProva, corpoComRoteiro, corpoSemRoteiro, criarGhFalso, criarMaquinaFalsa, pastaTemporaria, prAberta, sha } = require('./auxiliar');

const numeroDoCaminho = texto => Number((/pr-(\d+)/.exec(texto) || [])[1]);

function montarAmbiente({ prs, arquivos, roteiros = {}, falhaDoApp = [], falhaDoItem = [], saidaDoItem, ausentesNaMain = [], aberturasDaMainQueFalham = 0, versaoDoNode }) {
  let aberturasDaMain = 0;
  const { gh } = criarGhFalso(prs, arquivos);
  const cabecas = Object.fromEntries(prs.map(pr => [pr.number, pr.headRefOid]));
  const maquina = criarMaquinaFalsa({
    commitDe: pasta => cabecas[numeroDoCaminho(pasta)] || sha('0'),
    roteiroDe: pasta => roteiros[numeroDoCaminho(pasta)] || '',
    appFalha: opcoes => falhaDoApp.includes(numeroDoCaminho(opcoes.cwd)) || (opcoes.cwd.endsWith('/main/app') && aberturasDaMain++ < aberturasDaMainQueFalham),
    existe: caminho => !(caminho.includes('/main/') && ausentesNaMain.some(ausente => caminho.endsWith(ausente))),
    ...(versaoDoNode ? { versaoDoNode } : {}),
    itemFalha: opcoes => falhaDoItem.includes(numeroDoCaminho(opcoes.cwd)),
    ...(saidaDoItem ? { saidaDoItem } : {}),
  });
  const registros = [];
  const rodarLocal = async (comando, args) => {
    registros.push({ comando, args });
    return { codigo: 0, saida: 'Corpo gravado', erro: '' };
  };
  const reservas = pastaTemporaria();
  const saidas = [];
  const dependencias = { gh, maquina, rodarLocal, reservas, agora: () => new Date('2026-11-30T12:00:00Z'), saida: texto => saidas.push(texto) };
  return { dependencias, maquina, registros, reservas, saidas };
}

const opcoesDoMac = extras => ({ plataforma: 'mac', so: [], publicar: true, semIphone: true, refazer: false, ...extras });
const argumentoDe = (registro, nome) => registro.args[registro.args.indexOf(nome) + 1];

test('o lote pega o lock uma vez, monta a main uma vez e cada head uma vez, e não toca a PR que já tem prova', async () => {
  const prs = [prAberta(10, 'a', corpoComProva(sha('a'))), prAberta(11, 'b', corpoSemRoteiro), prAberta(12, 'c', corpoSemRoteiro)];
  const { dependencias, maquina } = montarAmbiente({ prs });
  const { linhas, comProva } = await executarOLote(opcoesDoMac(), dependencias);
  assert.deepEqual(comProva, [10]);
  assert.deepEqual(linhas.map(linha => linha.numero), [11, 12]);
  assert.deepEqual(maquina.travas, { travou: 1, destravou: 1 });
  const clones = maquina.chamadas.filter(chamada => chamada.argv[0] === 'git' && chamada.argv[1] === 'clone');
  const heads = maquina.chamadas.filter(chamada => chamada.argv.includes('worktree'));
  assert.equal(clones.length, 1);
  assert.equal(heads.length, 2);
});

test('o analisador das regras (acorn) é instalado sem scripts na main e em cada head que o tem, para os testes das regras rodarem como no CI', async () => {
  const prs = [prAberta(11, 'b', corpoSemRoteiro), prAberta(12, 'c', corpoSemRoteiro)];
  const { dependencias, maquina } = montarAmbiente({ prs });
  await executarOLote(opcoesDoMac(), dependencias);
  const analisador = maquina.chamadas.filter(({ argv }) => argv[0] === 'npm' && argv.includes('scripts/regras/analisador'));
  assert.equal(analisador.length, 3);
  assert.ok(analisador.every(({ argv }) => argv.includes('--ignore-scripts') && argv.includes('ci')));
  const pastas = analisador.map(({ opcoes }) => opcoes.cwd);
  assert.ok(pastas[0].endsWith('/main'));
  assert.ok(pastas[1].endsWith('/pr-11') && pastas[2].endsWith('/pr-12'));
});

test('PR sem roteiro versionado roda só o comum, mesmo se o corpo pedir um comando', async () => {
  const corpo = corpoComRoteiro([['Só no corpo', 'node --version']]);
  const { dependencias, registros, maquina } = montarAmbiente({ prs: [prAberta(11, 'b', corpo)] });
  const { linhas } = await executarOLote(opcoesDoMac(), dependencias);
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'parcial');
  assert.equal(argumentoDe(registros[0], '--head'), sha('b'));
  assert.ok(registros[0].args.includes('--publicar'));
  assert.match(linhas[0].faltou.join(' '), /arquivo do roteiro de prova/);
  assert.ok(!maquina.chamadas.some(chamada => chamada.argv.includes('--version')));
});

test('PR com roteiro no head e Mac passando tem cobertura total, mesmo com Windows pedido', async () => {
  const pr = prAberta(12, 'c', corpoSemRoteiro);
  const roteiro = corpoComRoteiro([['Teste do botão', 'node --test app/test/botao.test.js']], 'mac, windows');
  const { dependencias, registros, maquina } = montarAmbiente({ prs: [pr], roteiros: { 12: roteiro } });
  const { linhas } = await executarOLote(opcoesDoMac(), dependencias);
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'total');
  assert.deepEqual(linhas[0].faltou, []);
  assert.deepEqual(linhas[0].estados, { mac: 'PASSOU', windows: 'NÃO RODOU' });
  assert.ok(maquina.chamadas.some(({ argv }) => argv.includes(`${sha('c')}:scripts/prova/roteiros/12.md`)));
});

const opcoesDoWindows = extras => opcoesDoMac({ plataforma: 'windows', ...extras });

async function lotePeloWindows(plataformas, extras = {}) {
  const roteiro = corpoComRoteiro([['Teste do botão', 'node --test app/test/botao.test.js']], plataformas);
  const ambiente = montarAmbiente({ prs: [prAberta(12, 'c', corpoSemRoteiro)], roteiros: { 12: roteiro }, ...extras });
  ambiente.dependencias.maquina.nome = 'windows';
  const { linhas } = await executarOLote(opcoesDoWindows(), ambiente.dependencias);
  return { ...ambiente, linhas };
}

test('roteiro só de Windows: o Windows passando no head publica cobertura total, sem o Mac', async () => {
  const { registros, linhas, reservas } = await lotePeloWindows('windows');
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'total');
  assert.equal(argumentoDe(registros[0], '--head'), sha('c'));
  assert.ok(registros[0].args.includes('--publicar'));
  assert.deepEqual(linhas[0].estados, { mac: 'NÃO SE APLICA', windows: 'PASSOU' });
  assert.deepEqual(linhas[0].faltou, []);
  const nota = fs.readFileSync(path.join(reservas, '20261130-lote', '12', 'nota.md'), 'utf8');
  assert.match(nota, /Plataforma mac: NÃO SE APLICA/);
  assert.match(nota, /Teste do botão/);
});

test('roteiro só de Windows: item que falha no Windows deixa a cobertura parcial', async () => {
  const { registros, linhas } = await lotePeloWindows('windows', { falhaDoItem: [12] });
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'parcial');
  assert.deepEqual(linhas[0].estados, { mac: 'NÃO SE APLICA', windows: 'FALHOU' });
});

test('roteiro com passo de Mac: o Windows passando sozinho continua parcial e a tabela cobra o Mac', async () => {
  const { registros, linhas } = await lotePeloWindows('mac, windows');
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'parcial');
  assert.deepEqual(linhas[0].estados, { mac: 'NÃO RODOU', windows: 'PASSOU' });
  assert.deepEqual(linhas[0].faltou, ['plataforma mac (não rodou)']);
});

test('roteiro só de Windows que o Mac roda não fecha a prova pelo Mac', async () => {
  const roteiro = corpoComRoteiro([['Teste do botão', 'node --test app/test/botao.test.js']], 'windows');
  const { dependencias, registros } = montarAmbiente({ prs: [prAberta(12, 'c', corpoSemRoteiro)], roteiros: { 12: roteiro } });
  await executarOLote(opcoesDoMac(), dependencias);
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'parcial');
});

const ITEM_DO_8_PLUS = ['[só Mac] EXIF do 8 Plus', 'node --test app/test/exif-do-8-plus.test.js'];
const roteiroComItemDoModelo = plataformas => corpoComRoteiro([['Teste do botão', 'node --test app/test/botao.test.js'], ITEM_DO_8_PLUS], plataformas);
const rodouOExif = maquina => maquina.chamadas.some(({ argv }) => argv.includes('app/test/exif-do-8-plus.test.js'));

test('item marcado [só Mac] não roda no PC: o Windows passa nos outros, mas a cobertura fica parcial e a nota cobra o Mac e o item', async () => {
  const { dependencias, registros, maquina, reservas } = montarAmbiente({ prs: [prAberta(12, 'c', corpoSemRoteiro)], roteiros: { 12: roteiroComItemDoModelo('windows') } });
  maquina.nome = 'windows';
  const { linhas } = await executarOLote(opcoesDoWindows(), dependencias);
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'parcial');
  assert.equal(rodouOExif(maquina), false);
  assert.deepEqual(linhas[0].estados, { mac: 'NÃO RODOU', windows: 'PASSOU' });
  assert.ok(linhas[0].faltou.includes('EXIF do 8 Plus: só vale no Mac (8 Plus), não rodou no PC'));
  assert.match(linhas[0].faltou.join(' '), /plataforma mac/);
  const itens = JSON.parse(fs.readFileSync(path.join(reservas, '20261130-lote', '12', 'itens.json'), 'utf8'));
  assert.equal(itens.find(item => item.nome === 'EXIF do 8 Plus').estado, 'so-mac');
});

test('item marcado [só Mac] roda no Mac e, passando, fecha a prova', async () => {
  const { dependencias, registros, maquina } = montarAmbiente({ prs: [prAberta(12, 'c', corpoSemRoteiro)], roteiros: { 12: roteiroComItemDoModelo('windows') } });
  const { linhas } = await executarOLote(opcoesDoMac(), dependencias);
  assert.equal(rodouOExif(maquina), true);
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'total');
  assert.deepEqual(linhas[0].estados, { mac: 'PASSOU', windows: 'NÃO RODOU' });
});

test('item marcado [só Mac] que falha no Mac deixa a cobertura parcial', async () => {
  const { dependencias, registros } = montarAmbiente({ prs: [prAberta(12, 'c', corpoSemRoteiro)], roteiros: { 12: roteiroComItemDoModelo('mac') }, falhaDoItem: [12] });
  await executarOLote(opcoesDoMac(), dependencias);
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'parcial');
});

const SAIDA_COM_NAO_DEU = 'PASSOU | abre a tela\nNÃO DEU | o ssh real do app executa um comando no iPhone | a porta 2222 já está em uso\r\nNÃO DEU | Python embutido\nfim\n';

test('item que sai com 0 mas escreve NÃO DEU não conta como passou: fica parcial e a nota lista cada NÃO DEU com o motivo', async () => {
  const { registros, linhas, reservas } = await lotePeloWindows('windows', { saidaDoItem: () => SAIDA_COM_NAO_DEU });
  assert.equal(argumentoDe(registros[0], '--cobertura'), 'parcial');
  assert.deepEqual(linhas[0].estados, { mac: 'NÃO SE APLICA', windows: 'FALHOU' });
  assert.match(linhas[0].faltou[0], /head saiu com 0, mas 2 parte\(s\) deram NÃO DEU \(o ssh real do app executa um comando no iPhone; Python embutido\)/);
  const pasta = path.join(reservas, '20261130-lote', '12');
  const nota = fs.readFileSync(path.join(pasta, 'nota.md'), 'utf8');
  assert.match(nota, /- Teste do botão: o ssh real do app executa um comando no iPhone\. Motivo: a porta 2222 já está em uso/);
  assert.match(nota, /- Teste do botão: Python embutido\. Motivo: sem motivo/);
  const itens = JSON.parse(fs.readFileSync(path.join(pasta, 'itens.json'), 'utf8'));
  assert.equal(itens.at(-1).estado, 'falhou');
  assert.match(itens.at(-1).detalhe, /NÃO DEU/);
});

test('NÃO DEU também derruba o item no Mac, e texto comum com as palavras no meio da linha não conta', async () => {
  const roteiro = corpoComRoteiro([['Teste do botão', 'node --test app/test/botao.test.js']], 'mac');
  const prova = saida => montarAmbiente({ prs: [prAberta(12, 'c', corpoSemRoteiro)], roteiros: { 12: roteiro }, saidaDoItem: () => saida });
  const comNaoDeu = prova(SAIDA_COM_NAO_DEU);
  await executarOLote(opcoesDoMac(), comNaoDeu.dependencias);
  assert.equal(argumentoDe(comNaoDeu.registros[0], '--cobertura'), 'parcial');
  const comum = prova('o teste dizia: isso NÃO DEU erro\nnão deu nada\n');
  await executarOLote(opcoesDoMac(), comum.dependencias);
  assert.equal(argumentoDe(comum.registros[0], '--cobertura'), 'total');
});

test('falha numa PR não para o lote: as outras seguem e a tabela diz o que faltou', async () => {
  const roteiro = corpoComRoteiro([['Teste do botão', 'node --test app/test/botao.test.js']]);
  const prs = [prAberta(11, 'b', roteiro), prAberta(12, 'c', roteiro), prAberta(13, 'd', roteiro)];
  const { dependencias, registros } = montarAmbiente({ prs, roteiros: { 11: roteiro, 12: roteiro, 13: roteiro }, falhaDoApp: [12], falhaDoItem: [13] });
  const resultado = await executarOLote(opcoesDoMac(), dependencias);
  assert.deepEqual(resultado.linhas.map(linha => linha.estados.mac), ['PASSOU', 'FALHOU', 'FALHOU']);
  assert.deepEqual(registros.map(registro => argumentoDe(registro, '--cobertura')), ['total', 'parcial', 'parcial']);
  assert.match(resultado.linhas[1].faltou[0], /O app abre com pasta de dados temporária/);
  assert.match(resultado.linhas[2].faltou[0], /Teste do botão/);
});

test('o head que muda depois da prova invalida só aquela PR: a recusa do registro vira linha da tabela', async () => {
  const prs = [prAberta(11, 'b', corpoSemRoteiro), prAberta(12, 'c', corpoSemRoteiro)];
  const { dependencias } = montarAmbiente({ prs });
  dependencias.rodarLocal = async (_, args) => (args.includes('11')
    ? { codigo: 1, saida: '✗ Nada foi publicado na PR 11: a prova é do commit bbbb, e o head da PR agora é eeee', erro: '' }
    : { codigo: 0, saida: 'Corpo gravado', erro: '' });
  const { linhas } = await executarOLote(opcoesDoMac(), dependencias);
  assert.match(linhas[0].faltou.join(' '), /não publicada: Nada foi publicado na PR 11/);
  assert.doesNotMatch(linhas[1].faltou.join(' '), /não publicada/);
});

test('o registro que sai sem gravar o corpo (processo que não abre, cai ou fica mudo) é publicação que falhou, com o erro na evidência', async () => {
  const prs = [prAberta(11, 'b', corpoSemRoteiro), prAberta(12, 'c', corpoSemRoteiro)];
  const { dependencias, reservas } = montarAmbiente({ prs });
  dependencias.rodarLocal = async (_, args) => (args.includes('11')
    ? { codigo: 1, saida: '', erro: 'Error: spawn EAGAIN' }
    : { codigo: -1, saida: '', erro: '' });
  const { linhas } = await executarOLote(opcoesDoMac(), dependencias);
  assert.match(linhas[0].faltou.join(' '), /não publicada: o registro saiu com 1 sem gravar o corpo: Error: spawn EAGAIN/);
  assert.match(linhas[1].faltou.join(' '), /não publicada: o registro saiu com -1 sem gravar o corpo/);
  const evidencia = fs.readdirSync(reservas).map(pasta => path.join(reservas, pasta, '11', 'publicacao.txt')).find(fs.existsSync);
  assert.match(fs.readFileSync(evidencia, 'utf8'), /spawn EAGAIN/);
});

test('a evidência de cada PR fica em <reservas>/<data>-lote/<pr>/, com a nota, o corpo anterior e os itens', async () => {
  const { dependencias, reservas } = montarAmbiente({ prs: [prAberta(11, 'b', corpoSemRoteiro)] });
  await executarOLote(opcoesDoMac(), dependencias);
  const pasta = path.join(reservas, '20261130-lote', '11');
  assert.deepEqual(fs.readdirSync(pasta).sort(), ['corpo-anterior.md', 'itens', 'itens.json', 'nota.md', 'publicacao.txt', 'tela-head.png', 'tela-main.png']);
  assert.equal(fs.readFileSync(path.join(pasta, 'corpo-anterior.md'), 'utf8'), corpoSemRoteiro);
  assert.match(fs.readFileSync(path.join(pasta, 'nota.md'), 'utf8'), /Plataforma mac: PASSOU/);
  assert.ok(fs.readdirSync(path.join(pasta, 'itens')).some(arquivo => arquivo.endsWith('.head.txt')));
});

test('sem --publicar é um ensaio: o registro roda sem --publicar', async () => {
  const { dependencias, registros } = montarAmbiente({ prs: [prAberta(11, 'b', corpoSemRoteiro)] });
  await executarOLote(opcoesDoMac({ publicar: false }), dependencias);
  assert.ok(!registros[0].args.includes('--publicar'));
});

test('PR de fora do repositório não roda o roteiro dela', async () => {
  const roteiro = corpoComRoteiro([['Estranho', 'node --test x']]);
  const { dependencias, maquina, registros } = montarAmbiente({ prs: [prAberta(11, 'b', roteiro, { isCrossRepository: true })] });
  const { linhas } = await executarOLote(opcoesDoMac(), dependencias);
  assert.deepEqual(linhas[0].faltou, ['PR de fora do repositório: o roteiro dela não roda aqui']);
  assert.equal(registros.length, 0);
  assert.equal(maquina.travas.travou, 0);
});

test('item do roteiro com programa fora da lista não roda e reprova', async () => {
  const roteiro = corpoComRoteiro([['Baixa e roda', 'curl http://exemplo.invalido']]);
  const { dependencias, maquina } = montarAmbiente({ prs: [prAberta(11, 'b', corpoSemRoteiro)], roteiros: { 11: roteiro } });
  const { linhas } = await executarOLote(opcoesDoMac(), dependencias);
  assert.match(linhas[0].faltou[0], /o programa "curl" não está entre/);
  assert.ok(!maquina.chamadas.some(chamada => chamada.argv[0] === 'curl'));
});

test('a pasta temporária da rodada é apagada no fim, e só ela', async () => {
  const { dependencias, maquina } = montarAmbiente({ prs: [prAberta(11, 'b', corpoSemRoteiro)] });
  await executarOLote(opcoesDoMac(), dependencias);
  const remocoes = maquina.chamadas.filter(chamada => chamada.argv[2] && chamada.argv[2].includes('rmSync'));
  assert.deepEqual(remocoes.map(chamada => chamada.argv.slice(3)), [['/tmp/nova-lote'], ['/tmp/nova-lote']]);
});

test('se a main não monta, o lote para, apaga a pasta da rodada e solta o lock', async () => {
  const { dependencias, maquina } = montarAmbiente({ prs: [prAberta(11, 'b', corpoSemRoteiro)] });
  const executar = maquina.executar;
  maquina.executar = async (argv, opcoes) => (argv[0] === 'npm' ? { codigo: -1, saida: '', erro: 'spawn npm ENOENT' } : executar(argv, opcoes));
  await assert.rejects(executarOLote(opcoesDoMac(), dependencias), /spawn npm ENOENT/);
  const remocoes = maquina.chamadas.filter(chamada => chamada.argv[2] && chamada.argv[2].includes('rmSync'));
  assert.deepEqual(remocoes.map(chamada => chamada.argv.slice(3)), [['/tmp/nova-lote'], ['/tmp/nova-lote']]);
  assert.deepEqual(maquina.travas, { travou: 1, destravou: 1 });
});

test('fecharAMesa: uma restauração pendente preserva a reserva remota', async () => {
  const maquina = criarMaquinaFalsa();
  const removidos = [];
  const aparelho = { pasta: '/var/mobile/.nova-lote', ssh: async argv => removidos.push(argv) };
  const raiz = '/tmp/nova-lote-teste';
  await fecharAMesa({ iphone: { aparelho, reservaPendente: true }, maquina, raiz });
  assert.deepEqual(removidos, []);
  await fecharAMesa({ iphone: { aparelho, reservaPendente: false }, maquina, raiz });
  assert.deepEqual(removidos, [['rm', '-rf', aparelho.pasta]]);
  assert.equal(maquina.travas.destravou, 2);
});

test('a tabela final traz PR, head, mac, windows e o que faltou', () => {
  const linhas = [
    { numero: 11, head: sha('b'), estados: { mac: 'PASSOU', windows: 'NÃO RODOU' }, faltou: ['plataforma windows (não rodou)'] },
    { numero: 12, head: sha('c'), estados: { mac: 'FALHOU', windows: 'PASSOU' }, faltou: [] },
  ];
  const saidas = [];
  imprimirATabela({ linhas, comProva: [10] }, { plataforma: 'mac', publicar: true }, texto => saidas.push(texto));
  const [cabecalho, primeira, segunda] = saidas[0].split('\n');
  assert.match(cabecalho, /^PR\s+\| head\s+\| mac\s+\| windows\s+\| o que faltou$/);
  assert.match(primeira, /^#11\s+\| bbbbbbbb \| passou\s+\| não rodou \| plataforma windows \(não rodou\)$/);
  assert.match(segunda, /^#12\s+\| cccccccc \| falhou\s+\| passou\s+\| -$/);
  assert.match(saidas[1], /PRs que já têm prova válida: #10/);
});

test('a versão do node da máquina vai para a nota da prova', async () => {
  const { dependencias, reservas } = montarAmbiente({ prs: [prAberta(11, 'b', corpoSemRoteiro)], versaoDoNode: '26.13.1' });
  await executarOLote(opcoesDoMac(), dependencias);
  assert.match(fs.readFileSync(path.join(reservas, '20261130-lote', '11', 'nota.md'), 'utf8'), /node 26\.13\.1/);
});

test('no Mac, node abaixo do 24 do CI para o lote antes de montar a main, apaga a pasta e solta o lock', async () => {
  const { dependencias, maquina } = montarAmbiente({ prs: [prAberta(11, 'b', corpoSemRoteiro)], versaoDoNode: '22.4.0' });
  await assert.rejects(executarOLote(opcoesDoMac(), dependencias), /node da máquina é o 22\.4\.0.*24/);
  assert.ok(!maquina.chamadas.some(chamada => chamada.argv[1] === 'clone'));
  assert.deepEqual(maquina.travas, { travou: 1, destravou: 1 });
});

test('no Windows, node abaixo do 24 só é registrado, não para o lote', async () => {
  const { dependencias, maquina } = montarAmbiente({ prs: [prAberta(11, 'b', corpoSemRoteiro)], versaoDoNode: '22.4.0' });
  maquina.nome = 'windows';
  const { linhas } = await executarOLote({ ...opcoesDoMac(), plataforma: 'windows' }, dependencias);
  assert.equal(linhas.length, 1);
});

const rodadasDoItem = (maquina, pasta) => maquina.chamadas.filter(({ argv, opcoes }) => argv[1] === '--test' && opcoes.cwd.endsWith(pasta));

test('item do roteiro cujo arquivo não existe na main: só roda no head e a tabela diz que não se aplica', async () => {
  const roteiro = corpoComRoteiro([['Teste novo', 'node --test app/test/novo.test.js']]);
  const { dependencias, maquina, reservas } = montarAmbiente({ prs: [prAberta(12, 'c', corpoSemRoteiro)], roteiros: { 12: roteiro }, ausentesNaMain: ['app/test/novo.test.js'] });
  const { linhas } = await executarOLote(opcoesDoMac(), dependencias);
  assert.equal(rodadasDoItem(maquina, '/pr-12').length, 1);
  assert.equal(rodadasDoItem(maquina, '/main').length, 0);
  assert.deepEqual(linhas[0].estados, { mac: 'PASSOU', windows: 'NÃO RODOU' });
  const nota = fs.readFileSync(path.join(reservas, '20261130-lote', '12', 'nota.md'), 'utf8');
  assert.match(nota, /head saiu com 0; main: não se aplica \(app\/test\/novo\.test\.js não existe na main\)/);
  assert.match(fs.readFileSync(path.join(reservas, '20261130-lote', '12', 'itens', '03-teste-novo.main.txt'), 'utf8'), /não se aplica/);
});

test('item do roteiro cujo arquivo existe na main e no head roda nos dois', async () => {
  const roteiro = corpoComRoteiro([['Teste antigo', 'node --test app/test/antigo.test.js']]);
  const { dependencias, maquina } = montarAmbiente({ prs: [prAberta(12, 'c', corpoSemRoteiro)], roteiros: { 12: roteiro } });
  await executarOLote(opcoesDoMac(), dependencias);
  assert.equal(rodadasDoItem(maquina, '/pr-12').length, 1);
  assert.equal(rodadasDoItem(maquina, '/main').length, 1);
});

const aberturasDaMain = maquina => maquina.chamadas.filter(chamada => chamada.argv[1] === 'node_modules/electron/cli.js' && chamada.opcoes.cwd.endsWith('/main/app'));

test('a abertura da main que não carrega é repetida uma vez, em outra pasta de dados, e a segunda vale', async () => {
  const { dependencias, maquina } = montarAmbiente({ prs: [prAberta(11, 'b', corpoSemRoteiro)], aberturasDaMainQueFalham: 1 });
  const { linhas } = await executarOLote(opcoesDoMac({ publicar: false }), dependencias);
  const aberturas = aberturasDaMain(maquina);
  assert.equal(aberturas.length, 2);
  assert.notEqual(aberturas[0].opcoes.env.NOVA_SMOKE_DIR, aberturas[1].opcoes.env.NOVA_SMOKE_DIR);
  assert.doesNotMatch(linhas[0].faltou.join(' '), /o app não carregou|menu da main/);
});

test('a abertura da main que carrega de primeira não é repetida, e a que falha duas vezes para na segunda', async () => {
  const boa = montarAmbiente({ prs: [prAberta(11, 'b', corpoSemRoteiro)] });
  await executarOLote(opcoesDoMac({ publicar: false }), boa.dependencias);
  assert.equal(aberturasDaMain(boa.maquina).length, 1);
  const ruim = montarAmbiente({ prs: [prAberta(11, 'b', corpoSemRoteiro)], aberturasDaMainQueFalham: 5 });
  await executarOLote(opcoesDoMac({ publicar: false }), ruim.dependencias);
  assert.equal(aberturasDaMain(ruim.maquina).length, 2);
});
