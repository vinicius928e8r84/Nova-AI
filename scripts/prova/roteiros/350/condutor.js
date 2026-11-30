'use strict';

const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { app, BrowserWindow, Tray, nativeImage } = require('electron');

const SAIDA = path.resolve(process.env.NOVA_PROVA_350_SAIDA);
const FASE = process.env.NOVA_PROVA_350_FASE;
const ICONE_DE_VERDADE = path.resolve(process.env.NOVA_PROVA_350_ICONE);
const PASTA_DE_DADOS = path.resolve(process.env.NOVA_SMOKE_DIR);
const PRAZO_TOTAL_EM_MS = 180000;
const PRAZO_DA_ESPERA_EM_MS = 90000;
const PRAZO_PARA_SAIR_EM_MS = 30000;
const INTERVALO_EM_MS = 250;
const DEPOIS_DO_PRIMEIRO_PLANO_EM_MS = 3500;
const NOMES_DO_ICONE_EMPACOTADO = ['nova-icon.png', 'nova.ico'];
const LISTADORES_DE_PROCESSO = ['ps', 'powershell.exe', 'conhost.exe'];
const PEDIDOS_AO_SERVIDOR = ['/', '/index.html', '/rota/que/nao/existe'];

const sairDeVerdade = app.exit.bind(app);
const eventosDoApp = { 'second-instance': 0, activate: 0 };
const bandejas = [];
let conduzindo = true;

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

async function esperarQue(descricao, condicao, prazo = PRAZO_DA_ESPERA_EM_MS) {
  const limite = Date.now() + prazo;
  while (Date.now() < limite) {
    const valor = condicao();
    if (valor) return valor;
    await esperar(INTERVALO_EM_MS);
  }
  throw new Error(`passou do prazo esperando ${descricao}`);
}

const PASTA_DO_ICONE_EMPACOTADO = path.join(String(process.resourcesPath), 'public');
const NO_LUGAR_DO_ICONE_EMPACOTADO = new Set(NOMES_DO_ICONE_EMPACOTADO.map(nome => path.join(PASTA_DO_ICONE_EMPACOTADO, nome)));
const ehIconeEmpacotado = arquivo => NO_LUGAR_DO_ICONE_EMPACOTADO.has(arquivo);

function usarOIconeDoRepositorio() {
  const existeOriginal = fs.existsSync;
  const criarOriginal = nativeImage.createFromPath;
  fs.existsSync = arquivo => (ehIconeEmpacotado(arquivo) ? true : existeOriginal(arquivo));
  nativeImage.createFromPath = arquivo => criarOriginal(ehIconeEmpacotado(arquivo) ? ICONE_DE_VERDADE : arquivo);
}

function anotarABandeja() {
  const definirMenuOriginal = Tray.prototype.setContextMenu;
  const definirDicaOriginal = Tray.prototype.setToolTip;
  Tray.prototype.setContextMenu = function definirMenu(menu) {
    bandejas.push({ bandeja: this, menu, dica: null });
    return definirMenuOriginal.call(this, menu);
  };
  Tray.prototype.setToolTip = function definirDica(dica) {
    bandejas.filter(({ bandeja }) => bandeja === this).forEach(anotada => { anotada.dica = dica; });
    return definirDicaOriginal.call(this, dica);
  };
}

function anotarOsEventos() {
  for (const evento of Object.keys(eventosDoApp)) app.on(evento, () => { eventosDoApp[evento] += 1; });
}

function segurarASaidaDoTesteDeFumaca() {
  app.exit = codigo => {
    if (!conduzindo) sairDeVerdade(codigo);
  };
}

const janelaPrincipal = () => BrowserWindow.getAllWindows()[0];

function janelaCarregada() {
  const janela = janelaPrincipal();
  if (!janela || janela.webContents.isLoading()) return null;
  return janela.webContents.getURL().startsWith('http') ? janela : null;
}

function estadoDaJanela(janela) {
  return {
    janelas: BrowserWindow.getAllWindows().length,
    visivel: janela.isVisible(),
    minimizada: janela.isMinimized(),
    maximizada: janela.isMaximized(),
    sempreNaFrente: janela.isAlwaysOnTop(),
  };
}

function pedirAoServidor(endereco) {
  return new Promise((resolver, rejeitar) => {
    http.get(endereco, resposta => {
      const pedacos = [];
      resposta.on('data', pedaco => pedacos.push(pedaco));
      resposta.on('end', () => resolver({ status: resposta.statusCode, tipo: resposta.headers['content-type'], bytes: Buffer.concat(pedacos).length }));
    }).on('error', rejeitar);
  });
}

async function conferirOServidor(janela) {
  const origem = new URL(janela.webContents.getURL()).origin;
  const respostas = {};
  for (const caminho of PEDIDOS_AO_SERVIDOR) respostas[caminho] = await pedirAoServidor(origem + caminho);
  return respostas;
}

async function registrarAAbertura() {
  const janela = await esperarQue('a janela do Nova carregar a página', janelaCarregada);
  const { janelas, visivel, minimizada } = estadoDaJanela(janela);
  const aoCarregar = { janelas, visivel, minimizada, titulo: janela.getTitle(), endereco: janela.webContents.getURL() };
  await esperar(DEPOIS_DO_PRIMEIRO_PLANO_EM_MS);
  return { janela, abertura: { aoCarregar, depoisDoPrimeiroPlano: estadoDaJanela(janela), servidor: await conferirOServidor(janela) } };
}

function lerOResultadoDaFumaca() {
  const arquivo = path.join(PASTA_DE_DADOS, 'result.json');
  if (!fs.existsSync(arquivo)) return null;
  const tela = fs.statSync(path.join(PASTA_DE_DADOS, 'screen.png'));
  return { ...JSON.parse(fs.readFileSync(arquivo, 'utf8')), telaComBytes: tela.size > 0 };
}

function aBandeja() {
  const achada = bandejas.find(({ menu }) => menu.items.some(item => item.label === 'Sair do Nova'));
  if (!achada) throw new Error(`a bandeja não foi criada (${bandejas.length} menus de bandeja)`);
  return achada;
}

function clicarNoMenuDaBandeja(rotulo) {
  aBandeja().menu.items.find(item => item.label === rotulo).click();
}

function descreverABandeja() {
  const { dica, menu } = aBandeja();
  return { quantas: bandejas.length, dica, menu: menu.items.map(item => item.label || item.type) };
}

async function minimizar(janela) {
  janela.minimize();
  await esperarQue('a janela minimizar', () => janela.isMinimized());
  return estadoDaJanela(janela);
}

function abrirASegundaInstancia() {
  return new Promise(resolver => {
    const segunda = spawn(process.execPath, [app.getAppPath(), '--use-mock-keychain'], { cwd: app.getAppPath(), env: process.env, stdio: 'ignore' });
    segunda.on('error', erro => resolver({ erro: erro.message }));
    segunda.on('exit', codigo => resolver({ saiuCom: codigo }));
  });
}

async function provarASegundaInstancia(janela) {
  const segunda = await abrirASegundaInstancia();
  await esperarQue('a primeira instância voltar da minimização', () => !janela.isMinimized());
  return { segunda, eventos: eventosDoApp['second-instance'], janela: estadoDaJanela(janela) };
}

async function provarABandeja(janela) {
  const bandeja = descreverABandeja();
  clicarNoMenuDaBandeja('Ocultar Janela');
  await esperarQue('a janela sumir pela bandeja', () => !janela.isVisible());
  const oculta = estadoDaJanela(janela);
  app.emit('activate');
  await esperar(INTERVALO_EM_MS);
  const depoisDoActivate = estadoDaJanela(janela);
  aBandeja().bandeja.emit('click');
  await esperarQue('a janela voltar pelo clique na bandeja', () => janela.isVisible());
  await esperarQue('a janela maximizar pelo clique na bandeja', () => janela.isMaximized(), 5000);
  return { bandeja, oculta, depoisDoActivate, eventosActivate: eventosDoApp.activate, reaberta: estadoDaJanela(janela) };
}

function tabelaDeProcessosNoWindows() {
  const comando = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress';
  const lista = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', comando], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  return lista.map(({ ProcessId, ParentProcessId, Name }) => ({ pid: ProcessId, pai: ParentProcessId, nome: Name }));
}

function tabelaDeProcessosNoPosix() {
  const linhas = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n');
  return linhas.map(linha => linha.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean)
    .map(([, pid, pai, comando]) => ({ pid: Number(pid), pai: Number(pai), nome: path.basename(comando.trim()) }));
}

function descendentes() {
  const tabela = process.platform === 'win32' ? tabelaDeProcessosNoWindows() : tabelaDeProcessosNoPosix();
  const achados = [];
  const pais = new Set([process.pid]);
  for (let novos = true; novos;) {
    const daVez = tabela.filter(({ pid, pai }) => pais.has(pai) && !pais.has(pid));
    daVez.forEach(({ pid }) => pais.add(pid));
    achados.push(...daVez);
    novos = daVez.length > 0;
  }
  return achados.filter(({ nome }) => !LISTADORES_DE_PROCESSO.includes(nome));
}

async function conduzirAPrimeira() {
  const { janela, abertura } = await registrarAAbertura();
  const fumaca = await esperarQue('o teste de fumaça gravar o result.json', lerOResultadoDaFumaca);
  const minimizada = await minimizar(janela);
  const segundaInstancia = await provarASegundaInstancia(janela);
  const bandeja = await provarABandeja(janela);
  return { abertura, fumaca, minimizada, segundaInstancia, bandeja };
}

async function conduzirAReabertura() {
  const { abertura } = await registrarAAbertura();
  const fumaca = await esperarQue('o teste de fumaça gravar o result.json', lerOResultadoDaFumaca);
  return { abertura, fumaca, bandeja: descreverABandeja() };
}

function encerrar() {
  if (FASE === 'primeira') janelaPrincipal().close();
  else clicarNoMenuDaBandeja('Sair do Nova');
}

async function conduzir() {
  const resultado = FASE === 'primeira' ? await conduzirAPrimeira() : await conduzirAReabertura();
  const filhos = descendentes();
  return { plataforma: process.platform, fase: FASE, ...resultado, filhos, encerramentoPedidoEm: Date.now() };
}

function terminar(codigo) {
  conduzindo = false;
  sairDeVerdade(codigo);
}

usarOIconeDoRepositorio();
anotarABandeja();
anotarOsEventos();
segurarASaidaDoTesteDeFumaca();
setTimeout(() => {
  console.error('[prova-350] passou do prazo');
  terminar(4);
}, PRAZO_TOTAL_EM_MS).unref();

app.whenReady()
  .then(conduzir)
  .then(resultado => {
    fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
    conduzindo = false;
    setTimeout(() => terminar(5), PRAZO_PARA_SAIR_EM_MS).unref();
    encerrar();
  }, erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    terminar(1);
  });
