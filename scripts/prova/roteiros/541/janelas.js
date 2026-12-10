'use strict';

const http = require('http');
const path = require('path');
const { execFileSync } = require('child_process');
const { app, BrowserWindow } = require('electron');
const paginas = require('./paginas');

const RAIZ = path.resolve(process.env.NOVA_PROVA_541_RAIZ);
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const PORTA_DA_PONTE = Number(process.env.NOVA_IOS_PORT);
const ENDERECO_DA_PONTE = `http://127.0.0.1:${PORTA_DA_PONTE}`;
const OPCOES_DO_SSH = JSON.parse(process.env.NOVA_PROVA_541_SSH);
const ID_DO_APARELHO = 'ios-prova-541';
const ENDERECO_QUE_O_SAFARI_ABRE = 'http://127.0.0.1:9/nova-541';
const PROCESSO_DO_SAFARI = /MobileSafari$/m;
const SEGREDO_NA_URL = /segredo=[0-9a-f]+/g;

const problemas = [];
const respostasDaPonte = [];

Object.defineProperty(process, 'resourcesPath', { value: process.env.NOVA_PROVA_541_RECURSOS, configurable: true, writable: true });

function conferir(nome, passou, detalhe) {
  if (!passou) problemas.push(nome);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

function naoDeu(oQue, motivo) {
  problemas.push(oQue);
  console.log(`NÃO DEU | ${oQue} | ${motivo}`);
}

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

async function esperarAte(condicao, prazoMs) {
  const limite = Date.now() + prazoMs;
  for (;;) {
    const valor = await condicao();
    if (valor || Date.now() > limite) return valor;
    await esperar(300);
  }
}

const respostaDaPonte = (resposta) => resposta.req?.socket.localPort === PORTA_DA_PONTE;

function anotarAsRespostasDaPonte() {
  const escreverCabecalho = http.ServerResponse.prototype.writeHead;
  http.ServerResponse.prototype.writeHead = function (codigo, ...resto) {
    if (respostaDaPonte(this)) respostasDaPonte.push({ metodo: this.req.method, caminho: this.req.url.replace(SEGREDO_NA_URL, 'segredo=<64 hex>'), origem: this.req.headers.origin || 'sem Origin', codigo });
    return escreverCabecalho.call(this, codigo, ...resto);
  };
}

const descrever = (respostas) => respostas.map((r) => `${r.metodo} ${r.caminho} (${r.origem}) -> ${r.codigo}`).join('; ') || 'nenhum pedido chegou à ponte';
const acoesNoAparelho = (respostas) => respostas.filter((r) => /^\/api\/(launch|open)\?/.test(r.caminho));

const noAparelho = (comando) => execFileSync('ssh', [...OPCOES_DO_SSH, 'mobile@127.0.0.1', `PATH=/var/jb/usr/bin:/var/jb/bin:/usr/bin:/bin:/usr/sbin:/sbin; ${comando}`], { timeout: 15000 }).toString();

function safariRodando() {
  const processos = noAparelho('ps -A -o comm=');
  if (!processos.trim()) throw new Error('o ps do iPhone não listou nenhum processo');
  return PROCESSO_DO_SAFARI.test(processos);
}

async function fecharOSafari() {
  noAparelho('killall MobileSafari 2>/dev/null; true');
  const fechou = await esperarAte(() => !safariRodando(), 5000);
  if (!fechou) naoDeu('fechar o Safari do iPhone antes da prova', 'o MobileSafari continua rodando depois do killall; sem isso não dá para ver se a outra origem o abriu');
  return fechou;
}

async function abrirOControle() {
  const servico = {};
  const resposta = await require(path.join(SERVICOS, 'iphone-controle.js')).abrirConsoleDoIphone(servico, ID_DO_APARELHO);
  const janela = servico.iosConsoleWindows?.get(ID_DO_APARELHO);
  conferir(`o botão "Abrir controle" (abrirConsoleDoIphone) abre a janela do console em ${ENDERECO_DA_PONTE}/`, Boolean(resposta.success && janela), JSON.stringify(resposta));
  if (!janela) return null;
  await esperarAte(() => !janela.webContents.isLoading() && janela.webContents.getURL().startsWith(ENDERECO_DA_PONTE), 15000);
  return janela;
}

async function conferirOAparelhoNaJanela(janela) {
  let texto = '';
  const infoChegou = async () => paginas.infoDecidida(texto = await janela.webContents.executeJavaScript(paginas.TEXTO_DO_APARELHO));
  await esperarAte(infoChegou, 25000);
  if (texto.includes('nao visivel')) return naoDeu('o iPhone no console', `o console diz "${texto}": o iPhone não está ligado por USB`);
  const pedidosDeInfo = respostasDaPonte.filter((r) => r.caminho.startsWith('/api/info'));
  conferir('o console mostra nome, modelo e iOS do iPhone pelo /api/info com o segredo da página', texto.includes('Modelo:') && paginas.tudoAceito(pedidosDeInfo), `${texto.replace(/\n/g, ' ')} | ${descrever(pedidosDeInfo)}`);
  return texto.includes('Modelo:');
}

async function conferirATelaPeloVnc(janela) {
  let banner = null;
  const bannerChegou = async () => paginas.ehBannerDoVnc(banner = await janela.webContents.executeJavaScript(paginas.BANNER_DO_VNC));
  await esperarAte(bannerChegou, 20000);
  conferir('o websocket /vnc do console, com a origem da ponte e o segredo, chega ao VNC do iPhone (banner RFB)', paginas.ehBannerDoVnc(banner), JSON.stringify(banner));
}

async function resultadoDaOutraOrigem(porta) {
  const janela = new BrowserWindow({ show: false });
  try {
    await janela.loadURL(`http://127.0.0.1:${porta}/`);
    return await esperarAte(() => janela.webContents.executeJavaScript('window.resultado || null'), 20000);
  } finally {
    janela.destroy();
  }
}

async function conferirAOutraOrigem() {
  const antes = respostasDaPonte.length;
  const { servidor, porta } = await paginas.servidorDeOutraOrigem(PORTA_DA_PONTE, ENDERECO_QUE_O_SAFARI_ABRE);
  try {
    const resultado = await resultadoDaOutraOrigem(porta);
    await esperar(5000);
    const pedidos = acoesNoAparelho(respostasDaPonte.slice(antes));
    conferir(`a página de http://127.0.0.1:${porta} manda POST /api/launch, POST /api/open e GET /api/launch por <img>, e a ponte responde 403 a todos`, paginas.tudoRecusado(pedidos), `${descrever(pedidos)} | página: ${JSON.stringify(resultado)}`);
    conferir('o websocket /vnc aberto pela página de outra origem é recusado', resultado?.ws === 'recusado', JSON.stringify(resultado));
    const abriu = safariRodando();
    conferir('o Safari não abriu no iPhone com os pedidos da outra origem', !abriu, `MobileSafari no ps -A do iPhone: ${abriu ? 'rodando' : 'ausente'}`);
  } finally {
    servidor.close();
  }
}

async function conferirAbrirNoIphone(janela) {
  const antes = respostasDaPonte.length;
  const aviso = await janela.webContents.executeJavaScript(paginas.abrirNoIphone(ENDERECO_QUE_O_SAFARI_ABRE));
  const abriu = await esperarAte(() => safariRodando(), 15000);
  const pedidos = acoesNoAparelho(respostasDaPonte.slice(antes));
  conferir('"Abrir no iPhone" do console manda /api/open com o segredo, recebe 200 e o console diz "comando enviado."', aviso === 'comando enviado.' && paginas.tudoAceito(pedidos), `${aviso} | ${descrever(pedidos)}`);
  conferir('o Safari abre no iPhone pelo "Abrir no iPhone" do console', Boolean(abriu), `MobileSafari no ps -A do iPhone: ${abriu ? 'rodando' : 'ausente'}`);
}

async function conferirListarApps(janela) {
  const antes = respostasDaPonte.length;
  const apps = await janela.webContents.executeJavaScript(paginas.LISTAR_APPS);
  const pedidos = respostasDaPonte.slice(antes).filter((r) => r.caminho.startsWith('/api/apps'));
  conferir('"Listar apps" do console lista os apps do iPhone pelo /api/apps com o segredo', apps.botoes > 0 && paginas.tudoAceito(pedidos), `${JSON.stringify(apps)} | ${descrever(pedidos)}`);
}

async function provar() {
  anotarAsRespostasDaPonte();
  if (!(await fecharOSafari())) return;
  const janela = await abrirOControle();
  if (!janela || !(await conferirOAparelhoNaJanela(janela))) return;
  await conferirATelaPeloVnc(janela);
  await conferirAOutraOrigem();
  await conferirAbrirNoIphone(janela);
  await conferirListarApps(janela);
}

function encerrar() {
  try { require(path.join(SERVICOS, 'ios-bridge.js')).stop(); } catch (erro) { console.log(`aviso | stop da ponte: ${erro.message}`); }
  for (const janela of BrowserWindow.getAllWindows()) janela.destroy();
  console.log(`pedidos à /api: ${descrever(respostasDaPonte.filter((r) => r.caminho.startsWith('/api/')))}`);
  if (problemas.length) console.error(`FALHOU: ${problemas.join('; ')}`);
  app.exit(problemas.length ? 1 : 0);
}

app.setPath('userData', process.env.NOVA_PROVA_541_PERFIL);
app.on('window-all-closed', () => {});
app.whenReady()
  .then(provar)
  .catch((erro) => naoDeu('a prova do console do iPhone', erro.message))
  .finally(encerrar);
