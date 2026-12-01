'use strict';

const fs = require('fs');
const Module = require('module');
const path = require('path');
const util = require('util');
const { app } = require('electron');

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const GERENTE = argumento('gerente');
const SAIDA = argumento('saida');
const DADOS = argumento('dados');
const PASTA_DOS_SERVICOS = fs.realpathSync(path.dirname(GERENTE));
const PASTA_DE_DADOS_DO_APP = path.join(DADOS, 'userData');
const CHAVE_DA_PROVA = 'chave-de-mentira-da-prova';
const PNG_DA_PROVA = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const AUDIO_DA_PROVA = Buffer.from('OggS audio da prova').toString('base64');
const TEMPO_DO_QR = 150000;
const TEMPO_DO_QR_DEPOIS_DA_TRAVA = 270000;
const DONO = '5500000000000@c.us';
const CONTATO = '5511111111111@c.us';
const ARQUIVOS_DE_TRAVA = /^(Singleton|DevToolsActivePort$|lockfile$)/;

app.setPath('userData', PASTA_DE_DADOS_DO_APP);
app.on('window-all-closed', () => {});
delete process.env.GROQ_API_KEY;

const registro = { saida: [], abertos: [], trancar: [], capturas: [], transcricoes: [], dialogos: [], trocados: new Set() };
const respostaDaTranscricao = { modo: 'texto' };

const semDados = texto => String(texto).split(DADOS).join('<dados>');

function espiarOConsole() {
  const niveis = { log: 'saida', info: 'saida', warn: 'aviso', error: 'erro' };
  for (const [metodo, nivel] of Object.entries(niveis)) {
    const original = console[metodo].bind(console);
    console[metodo] = (...partes) => {
      registro.saida.push({ nivel, texto: semDados(util.format(...partes)) });
      original(...partes);
    };
  }
}

const doGerente = pai => Boolean(pai) && pai.filename.startsWith(path.join(PASTA_DOS_SERVICOS, 'whatsapp-'));

function corpoDoFormulario(form) {
  const fronteira = form.getBoundary();
  return form.getBuffer().toString('latin1').split(fronteira).join('<fronteira>');
}

function cabecalhosDoPedido(cabecalhos) {
  const tipo = String(cabecalhos['content-type']).replace(/boundary=.*/, 'boundary=<fronteira>');
  const chave = cabecalhos.Authorization === `Bearer ${CHAVE_DA_PROVA}` ? 'Bearer <chave da prova>' : 'outra';
  return { tipo, chave };
}

function postDaProva(url, form, opcoes) {
  const { headers, ...resto } = opcoes;
  registro.transcricoes.push({ url, corpo: corpoDoFormulario(form), cabecalhos: cabecalhosDoPedido(headers), opcoes: { ...resto, maxBodyLength: String(resto.maxBodyLength) } });
  if (respostaDaTranscricao.modo === 'texto') return Promise.resolve({ data: { text: '  ola da prova  ' } });
  return Promise.reject(Object.assign(new Error('Request failed with status code 401'), { response: { status: 401, data: { error: { message: 'Invalid API Key' } } } }));
}

function trocar(real, trocas) {
  return new Proxy(real, { get: (alvo, nome) => (nome in trocas ? trocas[nome] : alvo[nome]) });
}

const TROCAS = {
  electron: () => ({
    shell: { openExternal: endereco => { registro.abertos.push(endereco); return Promise.resolve(); } },
    dialog: { showMessageBox: (janela, opcoes) => { registro.dialogos.push(opcoes.message); return Promise.resolve({ response: 0 }); } },
  }),
  './mac-native': () => ({ run: (arquivo, args) => { registro.trancar.push({ arquivo, args }); return Promise.resolve(); } }),
  child_process: () => ({ exec: comando => { registro.trancar.push({ comando }); } }),
  axios: () => ({ post: postDaProva }),
};

function trocarOsModulosDeFora() {
  const carregar = Module._load;
  Module._load = function carregarNaProva(pedido, pai, ...resto) {
    const trocado = doGerente(pai) && (pedido === 'screenshot-desktop' || TROCAS[pedido]);
    if (trocado) registro.trocados.add(pedido);
    if (trocado && pedido === 'screenshot-desktop') return opcoes => { registro.capturas.push(opcoes); return Promise.resolve(PNG_DA_PROVA); };
    const real = carregar.call(this, pedido, pai, ...resto);
    return trocado ? trocar(real, TROCAS[pedido]()) : real;
  };
}

function criarJanela() {
  const eventos = [];
  const janela = { eventos, isDestroyed: () => false, webContents: { send: (canal, dados) => eventos.push({ canal, ...dados }) } };
  return janela;
}

const esperar = ms => new Promise(pronto => setTimeout(pronto, ms));

async function esperarAte(condicao, prazo) {
  const limite = Date.now() + prazo;
  while (Date.now() < limite) {
    if (condicao()) return true;
    await esperar(250);
  }
  return condicao();
}

const vivo = pid => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const chegouOQr = janela => janela.eventos.some(evento => evento.event === 'qr-code');

function estadoDoEvento({ event, data }) {
  if (event === 'qr-code') return `qr-code ${String(data.url).slice(0, 22)}`;
  if (event !== 'status') return event;
  return [data.status, data.reason, data.attempt, data.delayMs].filter(valor => valor !== undefined).join(' ');
}

const semTentativa = estado => estado.replace(/^reconnecting( profile-lock)? \d+( \d+)?$/, (tudo, trava) => `reconnecting${trava || ''} <n>`);

const resumoDosEstados = lista => [...new Set(lista.map(semTentativa))];

const tentativas = lista => lista.filter(estado => /^reconnecting \d+$/.test(estado)).length;

function estados(janela) {
  const lista = janela.eventos.filter(evento => evento.event !== 'loading').map(estadoDoEvento);
  const primeiroQr = lista.findIndex(estado => estado.startsWith('qr-code'));
  const ateOQr = primeiroQr < 0 ? lista : lista.slice(0, primeiroQr + 1);
  return ateOQr.filter((estado, i) => estado !== ateOQr[i - 1]);
}

const travasDoPerfil = perfil => (fs.existsSync(perfil) ? fs.readdirSync(perfil).filter(nome => ARQUIVOS_DE_TRAVA.test(nome)).sort() : []);

const pidDoNavegador = gerente => {
  const processo = gerente.client && gerente.client.pupBrowser && gerente.client.pupBrowser.process();
  return processo ? processo.pid : null;
};

async function abrirAteOQr(Gerente, prazo = TEMPO_DO_QR) {
  const janela = criarJanela();
  const gerente = new Gerente(janela, app);
  await gerente.initialize();
  const qr = await esperarAte(() => chegouOQr(janela), prazo);
  return { gerente, janela, qr, pid: pidDoNavegador(gerente) };
}

async function fecharEConferir(gerente, pid) {
  await gerente.shutdown();
  const fechou = pid ? await esperarAte(() => !vivo(pid), 20000) : null;
  if (pid && !fechou) process.kill(pid, 'SIGKILL');
  return fechou;
}

async function cenaDoQr(Gerente) {
  const inicio = registro.saida.length;
  const { gerente, janela, qr, pid } = await abrirAteOQr(Gerente);
  const perfil = gerente.getSessionProfilePath();
  const travasComOQr = travasDoPerfil(perfil);
  const navegadorFechou = await fecharEConferir(gerente, pid);
  return { qr, estados: estados(janela), travasComOQr, navegadorFechou, travasDepois: travasDoPerfil(perfil), estadoFinal: gerente.getState().status, saida: registro.saida.slice(inicio) };
}

async function cenaDoPerfilTravado(Gerente) {
  const inicio = registro.saida.length;
  const anterior = await abrirAteOQr(Gerente);
  anterior.gerente.manualLogout = true;
  anterior.gerente.clearAllTimers();
  const perfil = anterior.gerente.getSessionProfilePath();
  const travasDoAnterior = travasDoPerfil(perfil);
  const novo = await abrirAteOQr(Gerente, TEMPO_DO_QR_DEPOIS_DA_TRAVA);
  const anteriorMorreu = await esperarAte(() => !vivo(anterior.pid), 20000);
  if (!anteriorMorreu) process.kill(anterior.pid, 'SIGKILL');
  const navegadorFechou = await fecharEConferir(novo.gerente, novo.pid);
  const lista = estados(novo.janela);
  return { qrDoAnterior: anterior.qr, travasDoAnterior, qr: novo.qr, estados: lista, resumo: resumoDosEstados(lista), tentativas: tentativas(lista), anteriorMorreu, navegadorFechou, travasDepois: travasDoPerfil(perfil), saida: registro.saida.slice(inicio) };
}

function mensagemDeVoz(id, tipo) {
  let baixou = 0;
  const msg = {
    id: { _serialized: id }, type: tipo, hasMedia: tipo !== 'chat', body: '', from: CONTATO, to: DONO, fromMe: false, timestamp: 1790000000,
    downloadMedia: () => { baixou += 1; return Promise.resolve({ data: AUDIO_DA_PROVA }); },
  };
  return { msg, baixou: () => baixou };
}

const CASOS_DE_VOZ = [
  { nome: 'com a chave e a transcrição', tipo: 'ptt', chave: true, modo: 'texto' },
  { nome: 'áudio com a chave e a transcrição', tipo: 'audio', chave: true, modo: 'texto' },
  { nome: 'com a chave e o serviço recusando', tipo: 'ptt', chave: true, modo: 'falha' },
  { nome: 'sem a chave', tipo: 'ptt', chave: false, modo: 'texto' },
  { nome: 'texto comum', tipo: 'chat', chave: true, modo: 'texto' },
];

function gravarAChave(comChave) {
  const arquivo = path.join(PASTA_DE_DADOS_DO_APP, 'groq_key.json');
  if (comChave) fs.writeFileSync(arquivo, JSON.stringify({ apiKey: CHAVE_DA_PROVA }));
  else fs.rmSync(arquivo, { force: true });
}

async function casoDeVoz(Gerente, caso, i) {
  gravarAChave(caso.chave);
  respostaDaTranscricao.modo = caso.modo;
  const janela = criarJanela();
  const gerente = new Gerente(janela, app);
  const inicio = { saida: registro.saida.length, transcricoes: registro.transcricoes.length };
  const { msg, baixou } = mensagemDeVoz(`voz-${i}`, caso.tipo);
  await gerente.handleIncomingMessage(msg);
  const eventos = janela.eventos.map(({ canal, event, data }) => ({ canal, event, message: data && data.message }));
  return { nome: caso.nome, corpo: msg.body, baixou: baixou(), transcricoes: registro.transcricoes.slice(inicio.transcricoes), eventos, saida: registro.saida.slice(inicio.saida) };
}

async function cenaDaVoz(Gerente) {
  const casos = [];
  for (const [i, caso] of CASOS_DE_VOZ.entries()) casos.push(await casoDeVoz(Gerente, caso, i));
  return casos;
}

function clienteDaProva(enviadas) {
  return {
    info: { pushname: 'Dono da prova', wid: { _serialized: DONO } },
    getChatById: () => Promise.resolve({ sendStateTyping: () => Promise.resolve() }),
    sendMessage: (para, conteudo, opcoes) => {
      const texto = typeof conteudo === 'string' ? conteudo : { mimetype: conteudo.mimetype, filename: conteudo.filename, tamanho: conteudo.data.length };
      enviadas.push({ para, conteudo: texto, opcoes });
      return Promise.resolve({ id: { _serialized: `enviada-${enviadas.length}` } });
    },
  };
}

const COMANDOS_DO_DONO = ['!lock', '!browser example.com', '!browser https://example.org/caminho', '!status', '!busy on', '!busy off', '!busy meeting', '!busy texto livre da prova', '!ss'];

const semNumeros = texto => (typeof texto === 'string' ? texto.replace(/\d+(\.\d+)?/g, '#') : texto);

function lerAsConfiguracoes() {
  const arquivo = path.join(PASTA_DE_DADOS_DO_APP, 'whatsapp_settings.json');
  return fs.existsSync(arquivo) ? JSON.parse(fs.readFileSync(arquivo, 'utf8')) : null;
}

async function comandoDoDono(gerente, enviadas, comando, i) {
  const antes = { saida: registro.saida.length, enviadas: enviadas.length, eventos: gerente.mainWindow.eventos.length };
  const msg = { id: { _serialized: `dono-${i}` }, type: 'chat', hasMedia: false, body: comando, from: DONO, to: DONO, fromMe: true, timestamp: 1790000000 + i };
  await gerente.handleIncomingMessage(msg);
  if (comando === '!ss') await esperarAte(() => enviadas.length > antes.enviadas, 15000);
  const respostas = enviadas.slice(antes.enviadas).map(enviada => ({ ...enviada, conteudo: semNumeros(enviada.conteudo) }));
  const saida = registro.saida.slice(antes.saida).map(linha => ({ ...linha, texto: semNumeros(linha.texto) }));
  return { comando, respostas, eventos: gerente.mainWindow.eventos.slice(antes.eventos), ocupado: gerente.busyModeEnabled, statusDeOcupado: gerente.busyStatusText, configuracoes: lerAsConfiguracoes(), saida };
}

async function cenaDasAcoesDoDono(Gerente) {
  fs.rmSync(path.join(PASTA_DE_DADOS_DO_APP, 'whatsapp_settings.json'), { force: true });
  const enviadas = [];
  const gerente = new Gerente(criarJanela(), app);
  gerente.client = clienteDaProva(enviadas);
  gerente.isReady = true;
  gerente.bossName = 'Dono da prova';
  const comandos = [];
  for (const [i, comando] of COMANDOS_DO_DONO.entries()) comandos.push(await comandoDoDono(gerente, enviadas, comando, i));
  return { comandos, abertos: registro.abertos, trancar: registro.trancar, capturas: registro.capturas, dialogos: registro.dialogos };
}

async function conduzir() {
  espiarOConsole();
  trocarOsModulosDeFora();
  fs.mkdirSync(PASTA_DE_DADOS_DO_APP, { recursive: true });
  const Gerente = require(GERENTE);
  const faltam = ['axios', 'screenshot-desktop'].filter(pedido => !registro.trocados.has(pedido));
  if (faltam.length) throw new Error(`os módulos de fora não foram trocados (${faltam.join(', ')}): a prova pararia antes de tocar a rede ou a tela`);
  const resultado = { plataforma: process.platform };
  resultado.voz = await cenaDaVoz(Gerente);
  resultado.acoes = await cenaDasAcoesDoDono(Gerente);
  resultado.qr = await cenaDoQr(Gerente);
  resultado.travado = await cenaDoPerfilTravado(Gerente);
  fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
}

app.whenReady()
  .then(conduzir)
  .then(() => app.exit(0), erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    app.exit(1);
  });
