'use strict';

const childProcess = require('child_process');
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const { app, dialog, ipcMain, BrowserWindow } = require('electron');

const SAIDA = path.resolve(process.env.NOVA_PROVA_346_SAIDA);
const PRAZO_TOTAL_EM_MS = 150000;
const PRAZO_DA_JANELA_EM_MS = 90000;
const INTERVALO_EM_MS = 250;
const PASTA_ESCOLHIDA = path.join(path.sep, 'prova-346', 'Pasta Importada');
const PASTAS_IMPORTADAS = [{ name: 'docs', path: path.join(path.sep, 'prova-346', 'docs') }];
const NOTA_SALVA = {
  filename: 'salva-na-prova.md',
  content: '---\ntitle: "Nota salva na prova"\ndate: 2026-11-30\ntags: [#Prova, Cofre]\n---\nTexto salvo pelo save-vault-md.\nLiga com [[Nova Central]] e [[Projeto Python]].\n',
};
const PERGUNTAS = [
  '',
  'oi, tudo bem?',
  'Remember the python script we wrote?',
  'what did we do about the camera error before',
  'yaad karo youtube video wala',
  'did we talk about the and or is',
  'HISTORY of the electron app crash',
];

const registrados = [];
const tratadores = new Map();
const pedidosDeEscolha = [];
const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

function anotarOsRegistros() {
  const handleOriginal = ipcMain.handle.bind(ipcMain);
  const onOriginal = ipcMain.on.bind(ipcMain);
  ipcMain.handle = (canal, tratador) => {
    registrados.push(`handle ${canal}`);
    tratadores.set(canal, tratador);
    return handleOriginal(canal, tratador);
  };
  ipcMain.on = (canal, ouvinte) => {
    registrados.push(`on ${canal}`);
    return onOriginal(canal, ouvinte);
  };
}

function segurarAEscolhaDePasta() {
  const respostas = [{ canceled: true, filePaths: [] }, { canceled: false, filePaths: [PASTA_ESCOLHIDA] }];
  dialog.showOpenDialog = async (...argumentos) => {
    pedidosDeEscolha.push(argumentos);
    return respostas.shift() || { canceled: true, filePaths: [] };
  };
}

function segurarASaidaDoTesteDeFumaca() {
  app.exit = codigo => {
    if (!conduzindo) sairDeVerdade(codigo);
  };
}

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

const janelaPronta = () => {
  const janela = BrowserWindow.getAllWindows()[0];
  if (!janela || !tratadores.has('scan-vault-graph')) return null;
  return janela.webContents.isLoading() ? null : janela;
};

async function esperarAJanela() {
  const limite = Date.now() + PRAZO_DA_JANELA_EM_MS;
  while (Date.now() < limite) {
    const janela = janelaPronta();
    if (janela) return janela;
    await esperar(INTERVALO_EM_MS);
  }
  throw new Error('a janela do Nova não carregou ou os canais do cofre não foram registrados');
}

async function chamar(canal, evento, ...argumentos) {
  try {
    return { resposta: await tratadores.get(canal)(evento, ...argumentos) };
  } catch (erro) {
    return { rejeitou: `${erro.name}: ${erro.message}` };
  }
}

function textoDoPedidoAoSistema(programa, argumentos) {
  const lista = argumentos || [];
  const posicao = lista.indexOf('-EncodedCommand');
  const doPowershell = posicao < 0 ? '' : Buffer.from(lista[posicao + 1], 'base64').toString('utf16le');
  return [programa, ...lista, doPowershell].join(' ');
}

function processoQueNaoAbreNada() {
  const processo = new EventEmitter();
  processo.unref = () => {};
  setImmediate(() => { processo.emit('spawn'); processo.emit('close', 0); });
  return processo;
}

async function abrirAPastaSemAbrir(evento, nomeDaPasta, pastaEsperada) {
  const spawnOriginal = childProcess.spawn;
  const pedidos = [];
  childProcess.spawn = (programa, argumentos, ...resto) => {
    const texto = textoDoPedidoAoSistema(programa, argumentos);
    if (!texto.includes(pastaEsperada)) return spawnOriginal(programa, argumentos, ...resto);
    pedidos.push(path.basename(String(programa)));
    return processoQueNaoAbreNada();
  };
  try {
    const chamada = await chamar('open-vault-folder', evento, nomeDaPasta);
    return { ...chamada, programas: pedidos };
  } finally {
    childProcess.spawn = spawnOriginal;
  }
}

const lerSeExiste = arquivo => (fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null);

async function conduzirOsCaminhos(evento, documentos) {
  const notas = path.join(documentos, 'Nova Data');
  const canais = {};
  canais.documentos = await chamar('get-documents-path', evento);
  fs.rmSync(notas, { recursive: true, force: true });
  canais.notas = { ...(await chamar('get-notes-path', evento)), criou: fs.existsSync(notas) };
  fs.rmSync(notas, { recursive: true, force: true });
  canais.novaData = { ...(await chamar('get-nova-data-path', evento)), criou: fs.existsSync(notas) };
  fs.rmSync(notas, { recursive: true, force: true });
  canais.iniciarCofre = { ...(await chamar('initialize-vault', evento)), criou: fs.existsSync(notas) };
  return canais;
}

async function conduzirAsPastas(evento, documentos) {
  const arquivo = path.join(app.getPath('userData'), 'imported_folders.json');
  const canais = {};
  canais.pastasAntes = await chamar('load-imported-folders', evento);
  canais.salvarPastas = { ...(await chamar('save-imported-folders', evento, PASTAS_IMPORTADAS)), arquivo: lerSeExiste(arquivo) };
  canais.pastasDepois = await chamar('load-imported-folders', evento);
  canais.escolhaCancelada = await chamar('pick-folder', evento);
  canais.escolha = await chamar('pick-folder', evento);
  canais.pedidosDeEscolha = pedidosDeEscolha;
  canais.abrirPasta = await abrirAPastaSemAbrir(evento, 'Chats', path.join(documentos, 'Nova_Vault', 'Chats'));
  return canais;
}

async function conduzirAMemoria(evento, documentos) {
  const salva = path.join(documentos, 'Nova_Vault', 'Chats', NOTA_SALVA.filename);
  const canais = {};
  canais.grafoAntes = await chamar('scan-vault-graph', evento);
  canais.salvarNota = { ...(await chamar('save-vault-md', evento, NOTA_SALVA)), arquivo: lerSeExiste(salva) };
  canais.salvarSemPedido = await chamar('save-vault-md', evento);
  canais.grafoDepois = await chamar('scan-vault-graph', evento);
  canais.lembrancas = [];
  for (const pergunta of PERGUNTAS) canais.lembrancas.push({ pergunta, ...(await chamar('search-vault-memory', evento, pergunta)) });
  return canais;
}

function conferirOLadoDoExecutavel() {
  const doLadoDoExecutavel = path.join(path.dirname(app.getPath('exe')), 'Nova_Vault', 'MyActivity.json');
  if (fs.existsSync(doLadoDoExecutavel)) throw new Error(`já existe ${doLadoDoExecutavel}: ele teria prioridade sobre o MyActivity.json de teste`);
}

async function conduzir() {
  const janela = await esperarAJanela();
  conferirOLadoDoExecutavel();
  const evento = { sender: janela.webContents };
  const documentos = app.getPath('documents');
  const canais = {
    ...(await conduzirOsCaminhos(evento, documentos)),
    ...(await conduzirAsPastas(evento, documentos)),
    ...(await conduzirAMemoria(evento, documentos)),
  };
  return { plataforma: process.platform, registrados, canais };
}

function terminar(codigo) {
  conduzindo = false;
  sairDeVerdade(codigo);
}

anotarOsRegistros();
segurarAEscolhaDePasta();
segurarASaidaDoTesteDeFumaca();
setTimeout(() => {
  console.error('[prova-346] passou do prazo');
  terminar(4);
}, PRAZO_TOTAL_EM_MS).unref();

app.whenReady()
  .then(conduzir)
  .then(resultado => {
    fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
    terminar(0);
  }, erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    terminar(1);
  });
