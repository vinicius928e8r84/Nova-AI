'use strict';

const fs = require('fs');
const path = require('path');
const { ipcMain } = require('electron');
const { getVaultPath } = require('./main.caminhos');
const {
  pastaDasConversas, caminhosDaAtividade, primeiroQueExiste, lerAtividades, limparHtmlDoGrafo, cortarComReticencias,
} = require('./main.cofre-atividade');

const ID_DO_NUCLEO = 'nova_core';
const NOME_DO_NUCLEO = 'Nova Central Memory';
const GRUPO_DO_NUCLEO = 0;
const GRUPO_DA_ATIVIDADE = 1;
const GRUPO_DO_WIKILINK = 2;
const GRUPO_DA_ETIQUETA = 3;
const GRUPO_DA_NOTA = 4;
const ETIQUETA_PADRAO = 'General';

const FRACAO_SORTEADA_DAS_ATIVIDADES = 0.2;
const ATIVIDADES_SEMPRE_LIDAS = 50;
const FORMATO_DA_DATA = { day: '2-digit', month: 'short', year: 'numeric' };
const LIMITE_DO_TRECHO_DA_ATIVIDADE = 200;
const LIMITE_DO_TRECHO_DA_NOTA = 150;
const LINHAS_DO_TRECHO_DA_NOTA = 3;

const CABECALHO_DA_NOTA = /^---\r?\n([\s\S]*?)\r?\n---/;
const LINHA_DE_TITULO = /^title:\s*(.+)$/m;
const LINHA_DE_DATA = /^date:\s*(.+)$/m;
const LINHA_DE_ETIQUETAS = /^tags:\s*(.*)$/m;
const LISTA_DE_ETIQUETAS = /^tags:\s*\n((?:\s+- .+\n?)+)/m;
const WIKILINK = /\[\[(.*?)\]\]/g;
const WIKILINK_NO_TRECHO = /\[\[.*?\]\]/g;
const ESPACOS = /\s+/g;

const REGRAS_DE_ETIQUETA = [
  { etiqueta: 'Code', palavras: ['code', 'function', 'script', 'program', 'implement'] },
  { etiqueta: 'Error', palavras: ['error', 'bug', 'fix', 'crash', 'fail', 'issue', 'problem'] },
  { etiqueta: 'AI', palavras: ['ai', 'gemini', 'model', 'gpt', 'llm', 'neural', 'prompt'] },
  { etiqueta: 'Video', palavras: ['video', 'youtube', 'stream', 'play', 'watch'] },
  { etiqueta: 'App', palavras: ['app', 'software', 'electron', 'desktop', 'install', 'launch'] },
  { etiqueta: 'Design', palavras: ['design', 'ui', 'css', 'style', 'layout', 'color', 'theme'] },
  { etiqueta: 'API', palavras: ['api', 'endpoint', 'request', 'fetch', 'axios', 'http', 'token'] },
  { etiqueta: 'React', palavras: ['react', 'component', 'hook', 'state', 'useeffect', 'tsx'] },
  { etiqueta: 'Python', palavras: ['python', 'pip', 'django', 'flask', 'numpy', 'pandas'] },
  { etiqueta: 'Voice', palavras: ['voice', 'speech', 'audio', 'mic', 'tts', 'stt', 'elevenlabs'] },
  { etiqueta: 'Vision', palavras: ['camera', 'screen', 'screenshot', 'image', 'vision', 'face'] },
  { etiqueta: 'WhatsApp', palavras: ['whatsapp', 'wa', 'message', 'chat', 'send'] },
  { etiqueta: 'System', palavras: ['volume', 'brightness', 'sleep', 'shutdown', 'battery'] },
  { etiqueta: 'File', palavras: ['file', 'folder', 'directory', 'path', 'read', 'write'] },
];

function detectarEtiquetas(texto) {
  const minusculo = texto.toLowerCase();
  const achadas = REGRAS_DE_ETIQUETA
    .filter(({ palavras }) => palavras.some((palavra) => minusculo.includes(palavra)))
    .map(({ etiqueta }) => etiqueta);
  return achadas.length > 0 ? achadas : [ETIQUETA_PADRAO];
}

const criarNo = ({ id, name, group, val, snippet = '', tags = [], date = '', fullText = '' }) => (
  { id, name, group, val, snippet, tags, date, fullText }
);

const comUnderline = (texto) => texto.replace(ESPACOS, '_');

class GrafoDoCofre {
  constructor() {
    this.nos = [];
    this.ligacoes = [];
    this.ids = new Set();
    this.adicionarNo(criarNo({ id: ID_DO_NUCLEO, name: NOME_DO_NUCLEO, group: GRUPO_DO_NUCLEO, val: 5 }));
  }

  adicionarNo(no) {
    if (this.ids.has(no.id)) return;
    this.nos.push(no);
    this.ids.add(no.id);
  }

  ligar(origem, no) {
    this.adicionarNo(no);
    this.ligacoes.push({ source: origem, target: no.id });
  }

  ligarAoNucleo(no) {
    this.ligar(ID_DO_NUCLEO, no);
  }

  ligarEtiquetas(idDoNo, etiquetas) {
    for (const etiqueta of etiquetas) {
      this.ligar(idDoNo, criarNo({ id: `tag_${comUnderline(etiqueta)}`, name: `#${etiqueta}`, group: GRUPO_DA_ETIQUETA, val: 2 }));
    }
  }

  ligarWikilinks(idDoNo, titulos) {
    for (const titulo of titulos) {
      this.ligar(idDoNo, criarNo({ id: `wiki_${comUnderline(titulo)}`, name: titulo, group: GRUPO_DO_WIKILINK, val: 2.5 }));
    }
  }

  conexoesDe(id) {
    return this.ligacoes.filter(({ source, target }) => source === id || target === id).length;
  }

  pesoDe(no) {
    if (no.id === ID_DO_NUCLEO) return Math.min(12, 3 + this.ligacoes.length * 0.05);
    return Math.max(1, Math.min(10, 1 + this.conexoesDe(no.id) * 0.5));
  }

  ajustarPesos() {
    for (const no of this.nos) no.val = this.pesoDe(no);
  }
}

const sortearAtividades = (atividades) => atividades.filter(
  (_, indice) => Math.random() < FRACAO_SORTEADA_DAS_ATIVIDADES || indice < ATIVIDADES_SEMPRE_LIDAS,
);

const dataDaAtividade = (tempo) => (tempo ? new Date(tempo).toLocaleDateString('en-GB', FORMATO_DA_DATA) : '');

function acrescentarAtividade(grafo, entrada, indice) {
  const titulo = (entrada.title || `Chat ${indice + 1}`).trim();
  const trechos = (entrada.safeHtmlItem || []).map((item) => limparHtmlDoGrafo(item.html)).join(' ');
  const etiquetas = detectarEtiquetas(`${titulo} ${trechos}`);
  const id = `ga_${indice}_${titulo.substring(0, 20).replace(/[^a-zA-Z0-9]/g, '_')}`;
  grafo.ligarAoNucleo(criarNo({
    id,
    name: titulo,
    group: GRUPO_DA_ATIVIDADE,
    val: 1,
    snippet: cortarComReticencias(trechos, LIMITE_DO_TRECHO_DA_ATIVIDADE) || titulo,
    tags: etiquetas,
    date: dataDaAtividade(entrada.time),
    fullText: trechos || titulo,
  }));
  grafo.ligarEtiquetas(id, etiquetas);
}

function acrescentarAtividades(grafo) {
  const caminhos = caminhosDaAtividade();
  const caminho = primeiroQueExiste(caminhos);
  if (!caminho) {
    console.warn('[scan-vault-graph] MyActivity.json not found at:', caminhos[0]);
    return 0;
  }
  console.info('[scan-vault-graph] Reading MyActivity.json from:', caminho);
  const atividades = lerAtividades(caminho);
  const sorteadas = sortearAtividades(atividades);
  sorteadas.forEach((entrada, indice) => acrescentarAtividade(grafo, entrada, indice));
  console.info(`[scan-vault-graph] MyActivity.json: ${atividades.length} total → ${sorteadas.length} sampled`);
  return sorteadas.length;
}

function valorDaLinha(cabecalho, padrao) {
  const linha = cabecalho.match(padrao);
  return linha ? linha[1] : null;
}

const semHashtag = (texto) => texto.replace(/^#/, '').trim();

function etiquetasEmColchetes(texto) {
  try {
    return JSON.parse(texto).map(semHashtag);
  } catch {
    return [];
  }
}

function etiquetasEmItens(cabecalho) {
  const lista = cabecalho.match(LISTA_DE_ETIQUETAS);
  if (!lista) return [];
  return lista[1].split('\n').map((linha) => linha.replace(/^\s+- /, '').replace(/^#/, '').trim()).filter(Boolean);
}

function etiquetasDoCabecalho(cabecalho) {
  const bruto = valorDaLinha(cabecalho, LINHA_DE_ETIQUETAS);
  if (bruto === null) return [];
  const texto = bruto.trim();
  if (texto.startsWith('[')) return etiquetasEmColchetes(texto);
  if (!texto) return etiquetasEmItens(cabecalho);
  return [semHashtag(texto)];
}

function camposDaNota(cabecalho, nome) {
  const tituloPadrao = nome.replace(/_/g, ' ');
  if (!cabecalho) return { titulo: tituloPadrao, data: '', etiquetas: [] };
  const texto = cabecalho[1];
  const titulo = valorDaLinha(texto, LINHA_DE_TITULO);
  const data = valorDaLinha(texto, LINHA_DE_DATA);
  return {
    titulo: titulo === null ? tituloPadrao : titulo.replace(/['"]/g, '').trim(),
    data: data === null ? '' : data.trim(),
    etiquetas: etiquetasDoCabecalho(texto),
  };
}

function trechoDaNota(corpo) {
  const linhas = corpo.split('\n').map((linha) => linha.trim()).filter((linha) => linha && !linha.startsWith('#'));
  const bruto = linhas.slice(0, LINHAS_DO_TRECHO_DA_NOTA).join(' ').replace(WIKILINK_NO_TRECHO, '').trim();
  return cortarComReticencias(bruto, LIMITE_DO_TRECHO_DA_NOTA);
}

const wikilinksDaNota = (conteudo) => [...conteudo.matchAll(WIKILINK)].map((achado) => achado[1].trim());

function acrescentarNota(grafo, caminho) {
  const conteudo = fs.readFileSync(caminho, 'utf8');
  const nome = path.basename(caminho, '.md');
  const cabecalho = conteudo.match(CABECALHO_DA_NOTA);
  const { titulo, data, etiquetas } = camposDaNota(cabecalho, nome);
  const corpo = conteudo.substring(cabecalho ? conteudo.indexOf('---', 3) + 3 : 0);
  const trecho = trechoDaNota(corpo);
  const etiquetasDaNota = etiquetas.length > 0 ? etiquetas : detectarEtiquetas(`${titulo} ${trecho}`);
  const id = `md_${nome}`;
  grafo.ligarAoNucleo(criarNo({
    id, name: titulo, group: GRUPO_DA_NOTA, val: 1, snippet: trecho, tags: etiquetasDaNota, date: data, fullText: corpo.trim(),
  }));
  grafo.ligarEtiquetas(id, etiquetasDaNota);
  grafo.ligarWikilinks(id, wikilinksDaNota(conteudo));
}

function listarNotas(pasta) {
  if (!fs.existsSync(pasta)) return [];
  return fs.readdirSync(pasta).filter((arquivo) => arquivo.endsWith('.md')).map((arquivo) => path.join(pasta, arquivo));
}

const notasDoCofre = () => [...listarNotas(pastaDasConversas()), ...listarNotas(getVaultPath())];

async function escanearGrafoDoCofre() {
  try {
    const grafo = new GrafoDoCofre();
    const atividadesLidas = acrescentarAtividades(grafo);
    const notas = notasDoCofre();
    notas.forEach((nota) => acrescentarNota(grafo, nota));
    grafo.ajustarPesos();
    console.info(`[scan-vault-graph] TOTAL → ${grafo.nos.length} nodes, ${grafo.ligacoes.length} links (JSON: ${atividadesLidas}, MD: ${notas.length})`);
    return { nodes: grafo.nos, links: grafo.ligacoes };
  } catch (erro) {
    console.error('[scan-vault-graph] Fatal error:', erro.message);
    return { nodes: [], links: [] };
  }
}

function registrarGrafoDoCofre() {
  ipcMain.handle('scan-vault-graph', escanearGrafoDoCofre);
}

module.exports = { registrarGrafoDoCofre };
