'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const childProcess = require('child_process');
const { carregarMain } = require('./ajuda/carregar-main');

const CANAIS_DO_COFRE = [
  'get-documents-path', 'get-notes-path', 'get-nova-data-path', 'initialize-vault', 'open-vault-folder',
  'load-imported-folders', 'save-imported-folders', 'pick-folder', 'save-vault-md', 'search-vault-memory', 'scan-vault-graph',
];
const ATIVIDADE_NA_PASTA_DO_APP = path.join(__dirname, '..', 'Nova_Vault', 'MyActivity.json');

function dialogoFalso(respostas) {
  const fila = respostas.slice();
  const pedidos = [];
  const proxima = (...argumentos) => {
    pedidos.push(argumentos);
    return fila.length > 1 ? fila.shift() : fila[0];
  };
  return { pedidos, showOpenDialog: proxima };
}

const escolheu = (...filePaths) => ({ canceled: false, filePaths });
const cancelou = { canceled: true, filePaths: [] };

function gravar(arquivo, conteudo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, conteudo);
  return arquivo;
}

function fsComAtividadeNaPastaDoApp(conteudo) {
  return {
    ...fs,
    existsSync: (caminho) => caminho === ATIVIDADE_NA_PASTA_DO_APP || fs.existsSync(caminho),
    readFileSync: (caminho, ...resto) => (caminho === ATIVIDADE_NA_PASTA_DO_APP ? conteudo : fs.readFileSync(caminho, ...resto)),
  };
}

function fsQueNegaACriacaoDaPasta(bloqueio) {
  return {
    ...fs,
    mkdirSync: (caminho, ...resto) => {
      if (bloqueio.pasta === caminho) throw new Error('sem permissão para criar a pasta');
      return fs.mkdirSync(caminho, ...resto);
    },
  };
}

function cenario({ respostasDoDialogo = [cancelou], fsDoMain = fs } = {}) {
  const dialogo = dialogoFalso(respostasDoDialogo);
  const main = carregarMain({ electron: { dialog: dialogo }, modulos: { fs: fsDoMain } });
  const documentos = main.pasta('documents');
  return {
    main,
    dialogo,
    documentos,
    notas: path.join(documentos, 'Nova Data'),
    cofre: path.join(documentos, 'Nova_Vault'),
    atividade: path.join(main.raiz, 'Nova_Vault', 'MyActivity.json'),
    pastasImportadas: path.join(main.pasta('userData'), 'imported_folders.json'),
  };
}

function chamarDireto(main, canal, ...argumentos) {
  return Promise.resolve(main.canais.handle.get(canal)({ sender: {} }, ...argumentos));
}

function anotandoConsole(funcao) {
  const antes = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  const chamadas = [];
  console.log = console.info = (...partes) => chamadas.push(['saida', ...partes]);
  console.warn = (...partes) => chamadas.push(['aviso', ...partes]);
  console.error = (...partes) => chamadas.push(['erro', ...partes]);
  return Promise.resolve().then(funcao).then((resultado) => ({ resultado, chamadas })).finally(() => Object.assign(console, antes));
}

function subprocessoFalso() {
  const processo = new EventEmitter();
  processo.unref = () => {};
  setImmediate(() => { processo.emit('spawn'); processo.emit('close', 0); });
  return processo;
}

async function comProcessoFalso(funcao) {
  const chamadas = [];
  const spawnOriginal = childProcess.spawn;
  childProcess.spawn = (...argumentos) => { chamadas.push(argumentos); return subprocessoFalso(); };
  try {
    return { resultado: await funcao(), chamadas };
  } finally {
    childProcess.spawn = spawnOriginal;
  }
}

function textoDoPedidoAoSistema(argumentos) {
  const lista = argumentos[1] || [];
  const posicao = lista.indexOf('-EncodedCommand');
  const comandoDoPowershell = posicao < 0 ? '' : Buffer.from(lista[posicao + 1], 'base64').toString('utf16le');
  return JSON.stringify(argumentos) + comandoDoPowershell;
}

function comSorteioFixo(t, valor) {
  t.mock.method(Math, 'random', () => valor);
}

test('o cofre registra os 11 canais como handle, na ordem de hoje, e nenhum como on', () => {
  const { main } = cenario();
  const registrados = [...main.canais.handle.keys()];
  assert.deepStrictEqual(registrados.filter((canal) => CANAIS_DO_COFRE.includes(canal)), CANAIS_DO_COFRE);
  assert.ok(CANAIS_DO_COFRE.every((canal) => !main.canais.on.has(canal)));
  const posicoes = CANAIS_DO_COFRE.map((canal) => registrados.indexOf(canal));
  assert.deepStrictEqual(posicoes, Array.from({ length: CANAIS_DO_COFRE.length }, (_, i) => posicoes[0] + i));
});

test('get-documents-path devolve a pasta de Documentos do usuário', async () => {
  const { main, documentos } = cenario();
  assert.strictEqual(await main.invocar('get-documents-path'), documentos);
});

test('get-notes-path e get-nova-data-path devolvem Documentos/Nova Data e a criam quando falta', async () => {
  const { main, notas } = cenario();
  for (const canal of ['get-notes-path', 'get-nova-data-path']) {
    fs.rmSync(notas, { recursive: true, force: true });
    assert.strictEqual(await main.invocar(canal), notas);
    assert.ok(fs.statSync(notas).isDirectory(), canal);
    gravar(path.join(notas, 'guardado.txt'), 'fica');
    assert.strictEqual(await main.invocar(canal), notas);
    assert.strictEqual(fs.readFileSync(path.join(notas, 'guardado.txt'), 'utf8'), 'fica');
  }
});

test('get-notes-path rejeita quando a pasta não pode ser criada', async () => {
  const bloqueio = { pasta: null };
  const { main, notas } = cenario({ fsDoMain: fsQueNegaACriacaoDaPasta(bloqueio) });
  fs.rmSync(notas, { recursive: true, force: true });
  bloqueio.pasta = notas;
  await assert.rejects(() => main.invocar('get-notes-path'), /sem permissão para criar a pasta/);
  await assert.rejects(() => main.invocar('get-nova-data-path'), /sem permissão para criar a pasta/);
});

test('initialize-vault devolve a pasta de notas e a recria quando sumiu', async () => {
  const { main, notas } = cenario();
  assert.deepStrictEqual(await main.invocar('initialize-vault'), { notesDir: notas });
  fs.rmSync(notas, { recursive: true, force: true });
  assert.deepStrictEqual(await main.invocar('initialize-vault'), { notesDir: notas });
  assert.ok(fs.statSync(notas).isDirectory());
});

test('initialize-vault, quando não consegue criar a pasta, devolve o caminho mesmo assim e registra o erro', async () => {
  const bloqueio = { pasta: null };
  const { main, notas } = cenario({ fsDoMain: fsQueNegaACriacaoDaPasta(bloqueio) });
  fs.rmSync(notas, { recursive: true, force: true });
  bloqueio.pasta = notas;
  const { resultado, chamadas } = await anotandoConsole(() => chamarDireto(main, 'initialize-vault'));
  assert.deepStrictEqual(resultado, { notesDir: notas });
  assert.strictEqual(fs.existsSync(notas), false);
  assert.deepStrictEqual(chamadas.filter(([nivel]) => nivel === 'erro').map(([, texto]) => texto), ['IPC: Vault Initialization Failed:']);
});

test('initialize-vault devolve null quando nem o caminho das notas dá para obter', async () => {
  const { main } = cenario();
  main.app.getPath = () => { throw new Error('sem pasta de documentos'); };
  const { resultado } = await anotandoConsole(() => chamarDireto(main, 'initialize-vault'));
  assert.strictEqual(resultado, null);
});

test('open-vault-folder entrega a pasta do cofre ao pacote open e devolve true', async () => {
  const { main, cofre } = cenario();
  const { resultado, chamadas } = await comProcessoFalso(() => main.invocar('open-vault-folder', 'Chats'));
  assert.strictEqual(resultado, true);
  assert.strictEqual(chamadas.length, 1);
  const pedido = textoDoPedidoAoSistema(chamadas[0]);
  assert.ok(pedido.includes(JSON.stringify(path.join(cofre, 'Chats')).slice(1, -1)) || pedido.includes(path.join(cofre, 'Chats')), pedido);
});

test('open-vault-folder devolve false sem nome de pasta e não abre nada', async () => {
  const { main } = cenario();
  const { resultado, chamadas } = await comProcessoFalso(() => main.invocar('open-vault-folder'));
  assert.strictEqual(resultado, false);
  assert.deepStrictEqual(chamadas, []);
});

test('load-imported-folders devolve a lista guardada, e [] sem arquivo ou com arquivo quebrado', async () => {
  const { main, pastasImportadas } = cenario();
  assert.deepStrictEqual(await main.invocar('load-imported-folders'), []);
  gravar(pastasImportadas, '[{"name":"docs","path":"/tmp/docs"}]');
  assert.deepStrictEqual(await main.invocar('load-imported-folders'), [{ name: 'docs', path: '/tmp/docs' }]);
  gravar(pastasImportadas, '{quebrado');
  assert.deepStrictEqual(await main.invocar('load-imported-folders'), []);
  fs.rmSync(pastasImportadas);
  fs.mkdirSync(pastasImportadas);
  assert.deepStrictEqual(await main.invocar('load-imported-folders'), []);
});

test('load-imported-folders devolve o JSON como veio, mesmo quando não é uma lista', async () => {
  const { main, pastasImportadas } = cenario();
  gravar(pastasImportadas, '{"a":1}');
  assert.deepStrictEqual(await main.invocar('load-imported-folders'), { a: 1 });
  gravar(pastasImportadas, 'null');
  assert.strictEqual(await main.invocar('load-imported-folders'), null);
});

test('save-imported-folders grava a lista com dois espaços de recuo e devolve true', async () => {
  const { main, pastasImportadas } = cenario();
  const pastas = [{ name: 'docs', path: '/tmp/docs' }];
  assert.strictEqual(await main.invocar('save-imported-folders', pastas), true);
  assert.strictEqual(fs.readFileSync(pastasImportadas, 'utf8'), '[\n  {\n    "name": "docs",\n    "path": "/tmp/docs"\n  }\n]');
  assert.strictEqual(await main.invocar('save-imported-folders', []), true);
  assert.strictEqual(fs.readFileSync(pastasImportadas, 'utf8'), '[]');
});

test('save-imported-folders devolve false quando não consegue gravar ou não recebe nada para gravar', async () => {
  const { main, pastasImportadas } = cenario();
  assert.strictEqual(await main.invocar('save-imported-folders'), false);
  assert.strictEqual(fs.existsSync(pastasImportadas), false);
  fs.mkdirSync(pastasImportadas);
  assert.strictEqual(await main.invocar('save-imported-folders', ['x']), false);
});

test('pick-folder abre a escolha de pasta sem janela-mãe e devolve o nome e o caminho, ou null se cancelou', async () => {
  const { main, dialogo } = cenario({ respostasDoDialogo: [escolheu('/tmp/minhas/notas'), cancelou, { canceled: false, filePaths: [] }, escolheu('/tmp/a', '/tmp/b')] });
  assert.deepStrictEqual(await main.invocar('pick-folder'), { name: 'notas', path: '/tmp/minhas/notas' });
  assert.strictEqual(await main.invocar('pick-folder'), null);
  assert.strictEqual(await main.invocar('pick-folder'), null);
  assert.deepStrictEqual(await main.invocar('pick-folder'), { name: 'a', path: '/tmp/a' });
  assert.deepStrictEqual(dialogo.pedidos[0], [{ properties: ['openDirectory'], title: 'Selecionar Pasta para Importar' }]);
  assert.strictEqual(dialogo.pedidos.length, 4);
});

test('save-vault-md cria Chats no cofre, grava o texto e sobrescreve o que já existe', async () => {
  const { main, cofre } = cenario();
  assert.strictEqual(await main.invocar('save-vault-md', { filename: 'dia.md', content: 'primeiro' }), true);
  assert.strictEqual(fs.readFileSync(path.join(cofre, 'Chats', 'dia.md'), 'utf8'), 'primeiro');
  assert.strictEqual(await main.invocar('save-vault-md', { filename: 'dia.md', content: 'segundo' }), true);
  assert.strictEqual(fs.readFileSync(path.join(cofre, 'Chats', 'dia.md'), 'utf8'), 'segundo');
  assert.deepStrictEqual(fs.readdirSync(path.join(cofre, 'Chats')), ['dia.md']);
});

test('save-vault-md devolve false e registra o erro quando o arquivo não pode ser gravado', async () => {
  const { main, cofre } = cenario();
  const { resultado, chamadas } = await anotandoConsole(() => chamarDireto(main, 'save-vault-md', { filename: 'sub/pasta/dia.md', content: 'x' }));
  assert.strictEqual(resultado, false);
  assert.deepStrictEqual(chamadas.filter(([nivel]) => nivel === 'erro').map(([, texto]) => texto), ['save-vault-md error:']);
  assert.deepStrictEqual(fs.readdirSync(path.join(cofre, 'Chats')), []);
  assert.strictEqual(await main.invocar('save-vault-md', { filename: 'sem-texto.md' }), false);
});

test('save-vault-md sem o pedido rejeita com TypeError em vez de devolver false', async () => {
  const { main } = cenario();
  await assert.rejects(() => main.invocar('save-vault-md'), TypeError);
});

const ATIVIDADES_DA_BUSCA = [
  { title: 'Receita de bolo', safeHtmlItem: [{ html: '<p>Bolo de cenoura &amp; chocolate</p>' }] },
  { title: 'Reunião com Ana', safeHtmlItem: [{ html: '<b>Reunião</b> sobre o <i>bolo</i> da festa' }, { html: 'bolo bolo' }] },
  { title: 'Aniversário', safeHtmlItem: [{ html: 'bolo &quot;grande&quot; &lt;com velas&gt;' }] },
  { title: 'Sem relação', safeHtmlItem: [{ html: 'nada aqui' }] },
  { title: null },
  {},
];
const PERGUNTA_DE_MEMORIA = 'remember a receita de bolo';

test('search-vault-memory devolve "" sem pedido, e sem palavra de memória não lê nada', async () => {
  const { main, atividade } = cenario();
  gravar(atividade, '{quebrado');
  for (const pedido of [undefined, null, '', 0]) assert.strictEqual(await main.invocar('search-vault-memory', pedido), '', String(pedido));
  assert.strictEqual(await main.invocar('search-vault-memory', 'qual a receita de bolo'), '');
  assert.strictEqual(await main.invocar('search-vault-memory', { a: 1 }), '');
});

test('search-vault-memory sem MyActivity.json no cofre devolve "" e avisa', async () => {
  const { main } = cenario();
  const { resultado, chamadas } = await anotandoConsole(() => chamarDireto(main, 'search-vault-memory', PERGUNTA_DE_MEMORIA));
  assert.strictEqual(resultado, '');
  assert.deepStrictEqual(chamadas.filter(([nivel]) => nivel === 'aviso'), [['aviso', '🔍 RAG Skip: MyActivity.json not found!']]);
});

test('search-vault-memory devolve as duas melhores lembranças, pela pontuação, com o texto limpo do HTML', async () => {
  const { main, atividade } = cenario();
  gravar(atividade, JSON.stringify(ATIVIDADES_DA_BUSCA));
  assert.strictEqual(
    await main.invocar('search-vault-memory', PERGUNTA_DE_MEMORIA),
    '{Title: Receita de bolo, Snippet: Bolo de cenoura & chocolate} | {Title: Reunião com Ana, Snippet: Reunião sobre o bolo da festa bolo bolo}',
  );
});

test('search-vault-memory desempata pela ordem do arquivo e não converte &lt; nem &gt;', async () => {
  const { main, atividade } = cenario();
  gravar(atividade, JSON.stringify([ATIVIDADES_DA_BUSCA[2], ATIVIDADES_DA_BUSCA[1]]));
  assert.strictEqual(
    await main.invocar('search-vault-memory', 'Remember o BOLO'),
    '{Title: Aniversário, Snippet: bolo "grande" &lt;com velas&gt;} | {Title: Reunião com Ana, Snippet: Reunião sobre o bolo da festa bolo bolo}',
  );
});

test('search-vault-memory corta o trecho em 400 letras com reticências e aceita entradas sem título nem HTML', async () => {
  const { main, atividade } = cenario();
  const longo = 'bolo '.repeat(120);
  gravar(atividade, JSON.stringify([{ title: 'a', safeHtmlItem: [{ html: longo }] }, { safeHtmlItem: [{ html: 'bolo' }] }, { title: 'bolo' }, {}]));
  const esperadoLongo = `${'bolo '.repeat(100).trim()} bolo`.slice(0, 400);
  assert.strictEqual(
    await main.invocar('search-vault-memory', 'history bolo'),
    `{Title: a, Snippet: ${esperadoLongo}...} | {Title: , Snippet: bolo}`,
  );
});

test('search-vault-memory devolve "" quando nenhuma entrada combina, e quando o arquivo está quebrado', async () => {
  const { main, atividade } = cenario();
  gravar(atividade, JSON.stringify(ATIVIDADES_DA_BUSCA));
  assert.strictEqual(await main.invocar('search-vault-memory', 'remember zebra'), '');
  gravar(atividade, '{quebrado');
  const { resultado, chamadas } = await anotandoConsole(() => chamarDireto(main, 'search-vault-memory', PERGUNTA_DE_MEMORIA));
  assert.strictEqual(resultado, '');
  assert.deepStrictEqual(chamadas.filter(([nivel]) => nivel === 'erro').map(([, texto]) => texto), ['🔍 RAG Engine Error:']);
  gravar(atividade, '{"nao":"lista"}');
  assert.strictEqual(await main.invocar('search-vault-memory', PERGUNTA_DE_MEMORIA), '');
});

test('search-vault-memory acha o MyActivity.json na pasta do app, e o do lado do executável tem prioridade', async () => {
  const naPastaDoApp = JSON.stringify([{ title: 'Veio do app', safeHtmlItem: [{ html: 'bolo' }] }]);
  const { main, atividade } = cenario({ fsDoMain: fsComAtividadeNaPastaDoApp(naPastaDoApp) });
  assert.strictEqual(await main.invocar('search-vault-memory', 'remember bolo'), '{Title: Veio do app, Snippet: bolo}');
  gravar(atividade, JSON.stringify([{ title: 'Veio do executável', safeHtmlItem: [{ html: 'bolo' }] }]));
  assert.strictEqual(await main.invocar('search-vault-memory', 'remember bolo'), '{Title: Veio do executável, Snippet: bolo}');
});

test('search-vault-memory reconhece cada palavra de memória, em qualquer caixa e dentro de outra palavra', async () => {
  const { main, atividade } = cenario();
  gravar(atividade, JSON.stringify([{ title: 'tema xyzzy', safeHtmlItem: [{ html: 'xyzzy' }] }]));
  const gatilhos = [
    'yaad', 'puran', 'pichl', 'remember', 'last time', 'hafta', 'memory', 'did we', 'kya humne', 'pehle', 'kya tha',
    'batao kal', 'recall', 'history', 'past', 'before', 'previously', 'kal bhi', 'jo hum',
  ];
  for (const gatilho of gatilhos) {
    assert.strictEqual(await main.invocar('search-vault-memory', `${gatilho.toUpperCase()} xyzzy`), '{Title: tema xyzzy, Snippet: xyzzy}', gatilho);
  }
  assert.strictEqual(await main.invocar('search-vault-memory', 'pasta xyzzy'), '{Title: tema xyzzy, Snippet: xyzzy}');
  assert.strictEqual(await main.invocar('search-vault-memory', 'lembra xyzzy'), '');
});

const no = (id, name, [group, val], { snippet = '', tags = [], date = '', fullText = '' } = {}) => ({ id, name, group, val, snippet, tags, date, fullText });
const ligacoes = (pares) => pares.map(([source, target]) => ({ source, target }));

test('scan-vault-graph, com o cofre vazio, devolve só o núcleo', async () => {
  const { main } = cenario();
  assert.deepStrictEqual(await main.invocar('scan-vault-graph'), { nodes: [no('nova_core', 'Nova Central Memory', [0, 3])], links: [] });
});

const ATIVIDADES_DO_GRAFO = [
  { title: 'Corrigir bug no sistema', time: '2026-03-05T12:00:00Z', safeHtmlItem: [{ html: '<p>Erro &amp; falha &quot;grave&quot;</p>' }, { html: '&lt;b&gt;negrito&lt;/b&gt;&nbsp;fim' }] },
  { time: 'não é data', safeHtmlItem: [{ html: 'assistir video no youtube' }] },
  { title: '  Conversa sem html  ', time: '' },
  { title: 'Área de código! com título bem comprido', safeHtmlItem: [{ html: 'x'.repeat(250) }] },
];

const COFRE_DE_NOTAS = {
  'Chats/ana.md': [
    '---',
    'title: "Plano da semana"',
    'date: 2026-03-02',
    'tags: ["#planejar", "Trabalho Remoto"]',
    '---',
    '# Título que não entra no trecho',
    '',
    'Primeira linha com [[Projeto Nova]] e [[ Outra Ideia ]].',
    'Segunda linha.',
    'Terceira linha.',
    'Quarta linha fica de fora do trecho.',
  ].join('\n'),
  'Chats/bruno_e_a_rede.md': 'Conversa sobre api e token\ncom [[Projeto Nova]]\n',
  'Chats/ignorado.txt': 'não é markdown',
  'raiz.md': ['---', 'title: Nota da raiz', 'tags: #solta', '---', 'Corpo curto'].join('\r\n'),
  'lista.md': ['---', 'title: Com lista', 'tags:', '  - um', '  - dois', 'date: 2026-04-01', '---', 'Texto da lista'].join('\n'),
  'quebrada.md': ['---', 'title: Etiquetas quebradas', 'tags: [um, dois]', '---', 'Falando de python e pandas'].join('\n'),
};

function semearOCofre(cofre, notas = COFRE_DE_NOTAS) {
  for (const [relativo, conteudo] of Object.entries(notas)) gravar(path.join(cofre, relativo), conteudo);
}

test('scan-vault-graph monta nós e ligações do MyActivity.json, na ordem, com etiquetas, datas e pesos', async (t) => {
  comSorteioFixo(t, 0.9);
  const { main, atividade } = cenario();
  gravar(atividade, JSON.stringify(ATIVIDADES_DO_GRAFO));
  const grafo = await main.invocar('scan-vault-graph');
  assert.deepStrictEqual(grafo.nodes, [
    no('nova_core', 'Nova Central Memory', [0, 3.45]),
    no('ga_0_Corrigir_bug_no_sist', 'Corrigir bug no sistema', [1, 2], { snippet: 'Erro & falha "grave" <b>negrito</b> fim', tags: ['Error'], date: '05 Mar 2026', fullText: 'Erro & falha "grave" <b>negrito</b> fim' }),
    no('tag_Error', '#Error', [3, 1.5]),
    no('ga_1_Chat_2', 'Chat 2', [1, 2.5], { snippet: 'assistir video no youtube', tags: ['Video', 'WhatsApp'], date: 'Invalid Date', fullText: 'assistir video no youtube' }),
    no('tag_Video', '#Video', [3, 1.5]),
    no('tag_WhatsApp', '#WhatsApp', [3, 1.5]),
    no('ga_2_Conversa_sem_html', 'Conversa sem html', [1, 2], { snippet: 'Conversa sem html', tags: ['General'], fullText: 'Conversa sem html' }),
    no('tag_General', '#General', [3, 2]),
    no('ga_3__rea_de_c_digo__com_', 'Área de código! com título bem comprido', [1, 2], { snippet: `${'x'.repeat(200)}...`, tags: ['General'], fullText: 'x'.repeat(250) }),
  ]);
  assert.deepStrictEqual(grafo.links, ligacoes([
    ['nova_core', 'ga_0_Corrigir_bug_no_sist'],
    ['ga_0_Corrigir_bug_no_sist', 'tag_Error'],
    ['nova_core', 'ga_1_Chat_2'],
    ['ga_1_Chat_2', 'tag_Video'],
    ['ga_1_Chat_2', 'tag_WhatsApp'],
    ['nova_core', 'ga_2_Conversa_sem_html'],
    ['ga_2_Conversa_sem_html', 'tag_General'],
    ['nova_core', 'ga_3__rea_de_c_digo__com_'],
    ['ga_3__rea_de_c_digo__com_', 'tag_General'],
  ]));
});

test('scan-vault-graph monta nós e ligações das notas do cofre: Chats primeiro, depois a raiz, com etiquetas e wikilinks', async () => {
  const { main, cofre } = cenario();
  semearOCofre(cofre);
  const grafo = await main.invocar('scan-vault-graph');
  assert.deepStrictEqual(grafo.nodes, [
    no('nova_core', 'Nova Central Memory', [0, 3.7]),
    no('md_ana', 'Plano da semana', [4, 3.5], { snippet: 'Primeira linha com  e . Segunda linha. Terceira linha.', tags: ['planejar', 'Trabalho Remoto'], date: '2026-03-02', fullText: '# Título que não entra no trecho\n\nPrimeira linha com [[Projeto Nova]] e [[ Outra Ideia ]].\nSegunda linha.\nTerceira linha.\nQuarta linha fica de fora do trecho.' }),
    no('tag_planejar', '#planejar', [3, 1.5]),
    no('tag_Trabalho_Remoto', '#Trabalho Remoto', [3, 1.5]),
    no('wiki_Projeto_Nova', 'Projeto Nova', [2, 2]),
    no('wiki_Outra_Ideia', 'Outra Ideia', [2, 1.5]),
    no('md_bruno_e_a_rede', 'bruno e a rede', [4, 2.5], { snippet: 'Conversa sobre api e token com', tags: ['API'], fullText: 'Conversa sobre api e token\ncom [[Projeto Nova]]' }),
    no('tag_API', '#API', [3, 1.5]),
    no('md_lista', 'Com lista', [4, 2], { snippet: 'Texto da lista', tags: ['- um'], date: '2026-04-01', fullText: 'Texto da lista' }),
    no('tag_-_um', '#- um', [3, 1.5]),
    no('md_quebrada', 'Etiquetas quebradas', [4, 2], { snippet: 'Falando de python e pandas', tags: ['Python'], fullText: 'Falando de python e pandas' }),
    no('tag_Python', '#Python', [3, 1.5]),
    no('md_raiz', 'Nota da raiz', [4, 2], { snippet: 'Corpo curto', tags: ['solta'], fullText: 'Corpo curto' }),
    no('tag_solta', '#solta', [3, 1.5]),
  ]);
  assert.deepStrictEqual(grafo.links, ligacoes([
    ['nova_core', 'md_ana'],
    ['md_ana', 'tag_planejar'],
    ['md_ana', 'tag_Trabalho_Remoto'],
    ['md_ana', 'wiki_Projeto_Nova'],
    ['md_ana', 'wiki_Outra_Ideia'],
    ['nova_core', 'md_bruno_e_a_rede'],
    ['md_bruno_e_a_rede', 'tag_API'],
    ['md_bruno_e_a_rede', 'wiki_Projeto_Nova'],
    ['nova_core', 'md_lista'],
    ['md_lista', 'tag_-_um'],
    ['nova_core', 'md_quebrada'],
    ['md_quebrada', 'tag_Python'],
    ['nova_core', 'md_raiz'],
    ['md_raiz', 'tag_solta'],
  ]));
});

test('scan-vault-graph junta o MyActivity.json e as notas, e a mesma etiqueta ou wikilink vira um nó só', async (t) => {
  comSorteioFixo(t, 0.9);
  const { main, atividade, cofre } = cenario();
  gravar(atividade, JSON.stringify(ATIVIDADES_DO_GRAFO.slice(0, 2)));
  semearOCofre(cofre, { 'Chats/ana.md': COFRE_DE_NOTAS['Chats/ana.md'], 'Chats/bruno_e_a_rede.md': COFRE_DE_NOTAS['Chats/bruno_e_a_rede.md'] });
  const grafo = await main.invocar('scan-vault-graph');
  assert.deepStrictEqual(grafo.nodes, [
    no('nova_core', 'Nova Central Memory', [0, 3.65]),
    no('ga_0_Corrigir_bug_no_sist', 'Corrigir bug no sistema', [1, 2], { snippet: 'Erro & falha "grave" <b>negrito</b> fim', tags: ['Error'], date: '05 Mar 2026', fullText: 'Erro & falha "grave" <b>negrito</b> fim' }),
    no('tag_Error', '#Error', [3, 1.5]),
    no('ga_1_Chat_2', 'Chat 2', [1, 2.5], { snippet: 'assistir video no youtube', tags: ['Video', 'WhatsApp'], date: 'Invalid Date', fullText: 'assistir video no youtube' }),
    no('tag_Video', '#Video', [3, 1.5]),
    no('tag_WhatsApp', '#WhatsApp', [3, 1.5]),
    no('md_ana', 'Plano da semana', [4, 3.5], { snippet: 'Primeira linha com  e . Segunda linha. Terceira linha.', tags: ['planejar', 'Trabalho Remoto'], date: '2026-03-02', fullText: '# Título que não entra no trecho\n\nPrimeira linha com [[Projeto Nova]] e [[ Outra Ideia ]].\nSegunda linha.\nTerceira linha.\nQuarta linha fica de fora do trecho.' }),
    no('tag_planejar', '#planejar', [3, 1.5]),
    no('tag_Trabalho_Remoto', '#Trabalho Remoto', [3, 1.5]),
    no('wiki_Projeto_Nova', 'Projeto Nova', [2, 2]),
    no('wiki_Outra_Ideia', 'Outra Ideia', [2, 1.5]),
    no('md_bruno_e_a_rede', 'bruno e a rede', [4, 2.5], { snippet: 'Conversa sobre api e token com', tags: ['API'], fullText: 'Conversa sobre api e token\ncom [[Projeto Nova]]' }),
    no('tag_API', '#API', [3, 1.5]),
  ]);
  assert.deepStrictEqual(grafo.links, ligacoes([
    ['nova_core', 'ga_0_Corrigir_bug_no_sist'],
    ['ga_0_Corrigir_bug_no_sist', 'tag_Error'],
    ['nova_core', 'ga_1_Chat_2'],
    ['ga_1_Chat_2', 'tag_Video'],
    ['ga_1_Chat_2', 'tag_WhatsApp'],
    ['nova_core', 'md_ana'],
    ['md_ana', 'tag_planejar'],
    ['md_ana', 'tag_Trabalho_Remoto'],
    ['md_ana', 'wiki_Projeto_Nova'],
    ['md_ana', 'wiki_Outra_Ideia'],
    ['nova_core', 'md_bruno_e_a_rede'],
    ['md_bruno_e_a_rede', 'tag_API'],
    ['md_bruno_e_a_rede', 'wiki_Projeto_Nova'],
  ]));
});

test('scan-vault-graph lê as 50 primeiras entradas do MyActivity.json e sorteia o resto', async (t) => {
  let chamadas = 0;
  t.mock.method(Math, 'random', () => (chamadas++ === 55 ? 0.1 : 0.9));
  const { main, atividade } = cenario();
  gravar(atividade, JSON.stringify(Array.from({ length: 60 }, (_, i) => ({ title: `Conversa ${i + 1}` }))));
  const { nodes, links } = await main.invocar('scan-vault-graph');
  const conversas = nodes.filter(({ id }) => id.startsWith('ga_'));
  assert.strictEqual(chamadas, 60);
  assert.strictEqual(conversas.length, 51);
  assert.deepStrictEqual(conversas.slice(0, 2).map(({ id }) => id), ['ga_0_Conversa_1', 'ga_1_Conversa_2']);
  assert.deepStrictEqual(conversas.slice(-2).map(({ id, name }) => [id, name]), [['ga_49_Conversa_50', 'Conversa 50'], ['ga_50_Conversa_56', 'Conversa 56']]);
  assert.strictEqual(links.filter(({ source }) => source === 'nova_core').length, 51);
  comSorteioFixo(t, 0.1);
  assert.strictEqual((await main.invocar('scan-vault-graph')).nodes.filter(({ id }) => id.startsWith('ga_')).length, 60);
});

test('scan-vault-graph acha o MyActivity.json na pasta do app, e o do lado do executável tem prioridade', async (t) => {
  comSorteioFixo(t, 0.9);
  const naPastaDoApp = JSON.stringify([{ title: 'Pasta alfa' }]);
  const { main, atividade } = cenario({ fsDoMain: fsComAtividadeNaPastaDoApp(naPastaDoApp) });
  assert.deepStrictEqual((await main.invocar('scan-vault-graph')).nodes.map(({ id }) => id), ['nova_core', 'ga_0_Pasta_alfa', 'tag_General']);
  gravar(atividade, JSON.stringify([{ title: 'Pasta beta' }]));
  assert.deepStrictEqual((await main.invocar('scan-vault-graph')).nodes.map(({ id }) => id), ['nova_core', 'ga_0_Pasta_beta', 'tag_General']);
});

test('scan-vault-graph, sem MyActivity.json, avisa onde procurou e segue só com as notas', async () => {
  const { main, cofre } = cenario();
  semearOCofre(cofre, { 'raiz.md': COFRE_DE_NOTAS['raiz.md'] });
  const { resultado, chamadas } = await anotandoConsole(() => chamarDireto(main, 'scan-vault-graph'));
  assert.deepStrictEqual(resultado.nodes.map(({ id }) => id), ['nova_core', 'md_raiz', 'tag_solta']);
  assert.deepStrictEqual(chamadas.filter(([nivel]) => nivel === 'aviso').map(([, texto, onde]) => [texto, onde]), [
    ['[scan-vault-graph] MyActivity.json not found at:', path.join(main.raiz, 'Nova_Vault', 'MyActivity.json')],
  ]);
});

test('scan-vault-graph, com falha de leitura, devolve um grafo vazio e registra o erro fatal', async () => {
  const { main, atividade, cofre } = cenario();
  gravar(atividade, '{quebrado');
  const { resultado, chamadas } = await anotandoConsole(() => chamarDireto(main, 'scan-vault-graph'));
  assert.deepStrictEqual(resultado, { nodes: [], links: [] });
  assert.deepStrictEqual(chamadas.filter(([nivel]) => nivel === 'erro').map(([, texto]) => texto), ['[scan-vault-graph] Fatal error:']);
  fs.rmSync(atividade);
  fs.mkdirSync(path.join(cofre, 'Chats', 'pasta.md'), { recursive: true });
  assert.deepStrictEqual(await main.invocar('scan-vault-graph'), { nodes: [], links: [] });
  fs.rmSync(path.join(cofre, 'Chats', 'pasta.md'), { recursive: true });
  gravar(atividade, '{"nao":"lista"}');
  assert.deepStrictEqual(await main.invocar('scan-vault-graph'), { nodes: [], links: [] });
});

test('scan-vault-graph não guarda estado entre uma chamada e outra', async (t) => {
  comSorteioFixo(t, 0.9);
  const { main, atividade, cofre } = cenario();
  gravar(atividade, JSON.stringify(ATIVIDADES_DO_GRAFO));
  semearOCofre(cofre);
  const primeira = await main.invocar('scan-vault-graph');
  assert.deepStrictEqual(await main.invocar('scan-vault-graph'), primeira);
});
