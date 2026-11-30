'use strict';

const fs = require('fs');
const path = require('path');
const { app, ipcMain, dialog } = require('electron');
const { getFolderConfigPath, getVaultPath } = require('./main.caminhos');
const {
  pastaDasConversas, caminhosDaAtividade, primeiroQueExiste, lerAtividades, limparHtmlDaBusca, cortarComReticencias,
} = require('./main.cofre-atividade');

const PASTA_DE_NOTAS = 'Nova Data';
const TITULO_DA_ESCOLHA_DE_PASTA = 'Selecionar Pasta para Importar';
const LIMITE_DO_TRECHO_DA_LEMBRANCA = 400;
const LEMBRANCAS_DEVOLVIDAS = 2;
const MENOR_PALAVRA_DA_BUSCA = 3;
const PALAVRAS_DA_PERGUNTA = /\b\w+\b/g;

const PALAVRAS_QUE_PEDEM_MEMORIA = [
  'yaad', 'puran', 'pichl', 'remember', 'last time', 'hafta', 'memory',
  'did we', 'kya humne', 'pehle', 'kya tha', 'batao kal', 'recall',
  'history', 'past', 'before', 'previously', 'kal bhi', 'jo hum',
];

const PALAVRAS_SEM_VALOR_NA_BUSCA = new Set([
  'aur', 'hai', 'ki', 'ka', 'mein', 'ko', 'se', 'tha', 'thi', 'the', 'main', 'mujhe', 'karo', 'koi', 'hi', 'bhi',
  'to', 'yeh', 'woh', 'is', 'a', 'an', 'and', 'or', 'for', 'in', 'on', 'with', 'by', 'of',
  'how', 'what', 'who', 'when', 'where', 'why',
]);

const pastaDeNotas = () => path.join(app.getPath('documents'), PASTA_DE_NOTAS);

function criarPastaSeFaltar(pasta) {
  if (fs.existsSync(pasta)) return false;
  fs.mkdirSync(pasta, { recursive: true });
  return true;
}

function respostaDaPastaDeNotas() {
  try {
    return { notesDir: pastaDeNotas() };
  } catch {
    return null;
  }
}

async function caminhoDosDocumentos() {
  return app.getPath('documents');
}

async function garantirPastaDeNotas() {
  const pasta = pastaDeNotas();
  criarPastaSeFaltar(pasta);
  return pasta;
}

async function iniciarCofre() {
  console.info('IPC: Initializing Vault...');
  try {
    const pasta = pastaDeNotas();
    if (criarPastaSeFaltar(pasta)) console.info('IPC: Re-created Nova Data:', pasta);
    return { notesDir: pasta };
  } catch (erro) {
    console.error('IPC: Vault Initialization Failed:', erro);
    return respostaDaPastaDeNotas();
  }
}

async function abrirPastaDoCofre(evento, nomeDaPasta) {
  try {
    const pasta = path.join(getVaultPath(), nomeDaPasta);
    const abrir = (await import('open')).default;
    await abrir(pasta);
    return true;
  } catch {
    return false;
  }
}

async function carregarPastasImportadas() {
  try {
    const arquivo = getFolderConfigPath();
    if (fs.existsSync(arquivo)) return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    return [];
  } catch {
    return [];
  }
}

async function salvarPastasImportadas(evento, pastas) {
  try {
    fs.writeFileSync(getFolderConfigPath(), JSON.stringify(pastas, null, 2));
    return true;
  } catch {
    return false;
  }
}

async function escolherPastaParaImportar() {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ['openDirectory'],
    title: TITULO_DA_ESCOLHA_DE_PASTA,
  });
  if (canceled || filePaths.length === 0) return null;
  return { name: path.basename(filePaths[0]), path: filePaths[0] };
}

async function salvarMarkdownNoCofre(evento, { filename, content }) {
  try {
    const pasta = pastaDasConversas();
    criarPastaSeFaltar(pasta);
    fs.writeFileSync(path.join(pasta, filename), content);
    return true;
  } catch (erro) {
    console.error('save-vault-md error:', erro);
    return false;
  }
}

const pedeMemoria = (pergunta) => PALAVRAS_QUE_PEDEM_MEMORIA.some((palavra) => pergunta.includes(palavra));

const ehPalavraDaBusca = (palavra) => palavra.length >= MENOR_PALAVRA_DA_BUSCA && !PALAVRAS_SEM_VALOR_NA_BUSCA.has(palavra);

const palavrasDaBusca = (pergunta) => (pergunta.match(PALAVRAS_DA_PERGUNTA) || []).filter(ehPalavraDaBusca);

const pontosDaBusca = (texto, palavras) => palavras.filter((palavra) => texto.includes(palavra)).length;

function lembrancaDaEntrada(entrada, palavras) {
  const titulo = entrada.title || '';
  const html = (entrada.safeHtmlItem || []).map((item) => item.html).join(' ');
  const pontos = pontosDaBusca(`${titulo} ${html}`.toLowerCase(), palavras);
  if (pontos === 0) return null;
  return { title: titulo, snippet: cortarComReticencias(limparHtmlDaBusca(html), LIMITE_DO_TRECHO_DA_LEMBRANCA), score: pontos };
}

function melhoresLembrancas(atividades, palavras) {
  return atividades
    .map((entrada) => lembrancaDaEntrada(entrada, palavras))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, LEMBRANCAS_DEVOLVIDAS);
}

const textoDaLembranca = ({ title, snippet }) => `{Title: ${title}, Snippet: ${snippet}}`;

function lembrancasDoCofre(palavras) {
  const caminho = primeiroQueExiste(caminhosDaAtividade());
  if (!caminho) {
    console.warn('🔍 RAG Skip: MyActivity.json not found!');
    return '';
  }
  const lembrancas = melhoresLembrancas(lerAtividades(caminho), palavras);
  if (lembrancas.length === 0) {
    console.info('🧠 Retrieved Memory: No exact topic match found.');
    return '';
  }
  const contexto = lembrancas.map(textoDaLembranca).join(' | ');
  console.info('🧠 Retrieved Memory:', contexto);
  return contexto;
}

async function buscarMemoriaNoCofre(evento, pedido) {
  try {
    if (!pedido) return '';
    const pergunta = String(pedido).toLowerCase();
    if (!pedeMemoria(pergunta)) {
      console.info('🧠 Memory Search SKIPPED (no memory keyword in message)');
      return '';
    }
    const palavras = palavrasDaBusca(pergunta);
    console.info('🔍 Search Keywords:', palavras);
    if (palavras.length === 0) return '';
    return lembrancasDoCofre(palavras);
  } catch (erro) {
    console.error('🔍 RAG Engine Error:', erro);
    return '';
  }
}

function registrarCofre() {
  ipcMain.handle('get-documents-path', caminhoDosDocumentos);
  ipcMain.handle('get-notes-path', garantirPastaDeNotas);
  ipcMain.handle('get-nova-data-path', garantirPastaDeNotas);
  ipcMain.handle('initialize-vault', iniciarCofre);
  ipcMain.handle('open-vault-folder', abrirPastaDoCofre);
  ipcMain.handle('load-imported-folders', carregarPastasImportadas);
  ipcMain.handle('save-imported-folders', salvarPastasImportadas);
  ipcMain.handle('pick-folder', escolherPastaParaImportar);
  ipcMain.handle('save-vault-md', salvarMarkdownNoCofre);
  ipcMain.handle('search-vault-memory', buscarMemoriaNoCofre);
}

module.exports = { registrarCofre };
