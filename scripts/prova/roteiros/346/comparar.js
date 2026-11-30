'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MODULO_NOVO = path.join('app', 'electron', 'main.cofre.js');
const ATIVIDADE_NA_PASTA_DO_APP = path.join('app', 'Nova_Vault', 'MyActivity.json');
const PRAZO_DO_APP_EM_MS = 240000;
const CANAIS_DO_COFRE = [
  'get-documents-path', 'get-notes-path', 'get-nova-data-path', 'initialize-vault', 'open-vault-folder',
  'load-imported-folders', 'save-imported-folders', 'pick-folder', 'save-vault-md', 'search-vault-memory', 'scan-vault-graph',
];

const ATIVIDADES = [
  { title: 'Python script para renomear fotos', time: '2026-11-02T10:00:00.000Z', safeHtmlItem: [{ html: '<p>Escrevi um <b>python</b> script &amp; testei com pandas.</p>' }] },
  { title: 'Camera error no Nova', time: '2026-11-03T22:30:00.000Z', safeHtmlItem: [{ html: '<div>The camera &quot;error&quot; was a bug &lt;fixed&gt;&nbsp;before launch.</div>' }] },
  { title: 'YouTube video sobre electron', time: '2026-11-04T08:15:00.000Z', safeHtmlItem: [{ html: '<p>Assisti um youtube video</p>' }, { html: '<p>sobre electron app.</p>' }] },
  { title: 'Sem HTML nenhum' },
  { time: 'não é data', safeHtmlItem: [{ html: `<p>${'history '.repeat(80)}</p>` }] },
  { title: '  WhatsApp message  ', time: '2026-11-05T12:00:00.000Z', safeHtmlItem: [{ html: '<span>send a chat message to the team</span>' }] },
  { title: 'Python e camera juntos', time: '2026-11-06T09:00:00.000Z', safeHtmlItem: [{ html: '<p>python camera script remember</p>' }] },
];

const NOTAS = {
  [path.join('Chats', 'conversa_de_segunda.md')]: '---\ntitle: \'Conversa de segunda\'\ndate: 2026-11-02\ntags: #Python\n---\n# Cabeçalho\nFalamos do script.\nVer [[Projeto Python]].\nLinha três.\nLinha quatro.\n',
  [path.join('Chats', 'sem_cabecalho.md')]: 'Uma nota sem cabeçalho sobre o design da tela.\nE o [[Nova Central]].\n',
  [path.join('Chats', 'ignorada.txt')]: 'não é markdown',
  'raiz_do_cofre.md': '---\ntitle: Raiz\ntags: ["#Cofre", "Notas Soltas"]\n---\nNota na raiz do cofre, com [[Projeto Python]] e [[Outro Projeto]].\n',
  'itens_yaml.md': '---\ntitle: Itens\ntags:\n  - um\n  - dois\n---\nCorpo com bug e fix.\n',
};

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const PACOTE_DO_ELETRON = path.join(raizDoHead, 'app', 'node_modules', 'electron');

function conferirAsDuasArvores() {
  if (fs.existsSync(path.join(raizDaMain, MODULO_NOVO))) throw new Error(`${raizDaMain} já tem o corte: não é a main de antes`);
  if (!fs.existsSync(path.join(raizDoHead, MODULO_NOVO))) throw new Error(`${raizDoHead} não tem o corte`);
  for (const raiz of [raizDaMain, raizDoHead]) {
    if (fs.existsSync(path.join(raiz, ATIVIDADE_NA_PASTA_DO_APP))) throw new Error(`${raiz} já tem ${ATIVIDADE_NA_PASTA_DO_APP}: não é uma árvore limpa`);
  }
}

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || os.tmpdir();
  return fs.mkdtempSync(path.join(base, 'prova-346-'));
}

function gravar(arquivo, conteudo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, conteudo);
}

function prepararOCofre(dados) {
  for (const [nome, conteudo] of Object.entries(NOTAS)) gravar(path.join(dados, 'Nova_Vault', nome), conteudo);
}

function ambienteDoApp(dados, saida) {
  const env = { ...process.env, NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: dados, NOVA_PROVA_346_SAIDA: saida, TZ: 'America/Sao_Paulo' };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

const comoOSistemaVe = (caminho, marca) => [[fs.realpathSync(caminho), marca], [caminho, marca]];

function rodarOApp(raiz, dados, saida) {
  const eletron = require(PACOTE_DO_ELETRON);
  const args = ['--require', path.join(__dirname, 'condutor.js'), '.', '--use-mock-keychain'];
  const atividade = path.join(raiz, ATIVIDADE_NA_PASTA_DO_APP);
  gravar(atividade, JSON.stringify(ATIVIDADES, null, 2));
  try {
    return spawnSync(eletron, args, { cwd: path.join(raiz, 'app'), env: ambienteDoApp(dados, saida), encoding: 'utf8', timeout: PRAZO_DO_APP_EM_MS });
  } finally {
    fs.rmSync(path.dirname(atividade), { recursive: true, force: true });
  }
}

function abrirOApp(nome, raiz, pasta) {
  const dados = path.join(pasta, nome);
  const saida = path.join(pasta, `${nome}.json`);
  prepararOCofre(dados);
  const feito = rodarOApp(raiz, dados, saida);
  if (!fs.existsSync(saida)) throw new Error(`o app da ${nome} saiu com ${feito.status} sem responder aos canais: ${String(feito.stderr || feito.error || '').slice(-2000)}`);
  const trocas = [...comoOSistemaVe(PACOTE_DO_ELETRON, '<eletron>'), ...comoOSistemaVe(dados, '<dados>'), ...comoOSistemaVe(raiz, '<raiz>')];
  return trocarOsCaminhos(JSON.parse(fs.readFileSync(saida, 'utf8')), trocas);
}

function trocarOsCaminhos(valor, trocas) {
  if (typeof valor === 'string') return trocas.reduce((texto, [de, para]) => texto.split(de).join(para), valor);
  if (Array.isArray(valor)) return valor.map(item => trocarOsCaminhos(item, trocas));
  if (valor === null || typeof valor !== 'object') return valor;
  return Object.fromEntries(Object.entries(valor).map(([chave, item]) => [chave, trocarOsCaminhos(item, trocas)]));
}

const ehObjeto = valor => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: main ${JSON.stringify(main)}, head ${JSON.stringify(head)}`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap(chave => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

const lembrancaDe = (canais, indice) => canais.lembrancas[indice].resposta;

function conferirOHead(head) {
  const { canais } = head;
  const doCofre = head.registrados.filter(registro => CANAIS_DO_COFRE.includes(registro.replace(/^handle /, '')));
  assert.deepStrictEqual(doCofre, CANAIS_DO_COFRE.map(canal => `handle ${canal}`));
  assert.strictEqual(canais.documentos.resposta, '<dados>');
  for (const chave of ['notas', 'novaData']) assert.deepStrictEqual(canais[chave], { resposta: path.join('<dados>', 'Nova Data'), criou: true });
  assert.deepStrictEqual(canais.iniciarCofre, { resposta: { notesDir: path.join('<dados>', 'Nova Data') }, criou: true });
  assert.deepStrictEqual(canais.abrirPasta.resposta, true);
  assert.strictEqual(canais.abrirPasta.programas.length, 1);
  assert.deepStrictEqual(canais.escolhaCancelada, { resposta: null });
  assert.strictEqual(canais.salvarNota.resposta, true);
  assert.match(canais.salvarSemPedido.rejeitou, /^TypeError/);
  assert.ok(canais.grafoDepois.resposta.nodes.some(no => no.id === 'md_salva-na-prova'), 'a nota salva não entrou no grafo');
  assert.ok(lembrancaDe(canais, 2).startsWith('{Title: Python'), 'a pergunta sobre o script python não achou lembrança');
  assert.strictEqual(lembrancaDe(canais, 1), '');
}

function resumir(head) {
  const { canais } = head;
  const { nodes: antes, links: ligacoesAntes } = canais.grafoAntes.resposta;
  const { nodes: depois, links: ligacoesDepois } = canais.grafoDepois.resposta;
  return [
    `plataforma ${head.plataforma}; ${head.registrados.length} registros de canal, na mesma ordem nos dois; os 11 do cofre seguidos e na ordem de antes`,
    `caminhos: documentos ${canais.documentos.resposta}; notas ${canais.notas.resposta}; initialize-vault ${JSON.stringify(canais.iniciarCofre)}`,
    `pastas importadas: antes ${JSON.stringify(canais.pastasAntes.resposta)}, depois ${JSON.stringify(canais.pastasDepois.resposta)}; pick-folder cancelado ${JSON.stringify(canais.escolhaCancelada.resposta)}, escolhido ${JSON.stringify(canais.escolha.resposta)}`,
    `open-vault-folder: ${JSON.stringify(canais.abrirPasta)}`,
    `scan-vault-graph antes: ${antes.length} nós, ${ligacoesAntes.length} ligações; depois do save-vault-md: ${depois.length} nós, ${ligacoesDepois.length} ligações`,
    ...canais.lembrancas.map(({ pergunta, resposta }) => `search-vault-memory ${JSON.stringify(pergunta)} → ${JSON.stringify(resposta).slice(0, 160)}`),
  ];
}

function principal() {
  conferirAsDuasArvores();
  const pasta = pastaDeTrabalho();
  try {
    const main = abrirOApp('main', raizDaMain, pasta);
    const head = abrirOApp('head', raizDoHead, pasta);
    const diferencas = diferencasEntre(main, head);
    if (diferencas.length) throw new Error(`a main e o head diferem:\n${diferencas.join('\n')}`);
    conferirOHead(head);
    for (const linha of resumir(head)) console.log(linha);
    console.log(`IGUAIS: main (${raizDaMain}) e head (${raizDoHead})`);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

principal();
