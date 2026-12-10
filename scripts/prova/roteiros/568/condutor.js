'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, Menu, Tray, nativeImage } = require('electron');

const SAIDA = path.resolve(process.env.NOVA_PROVA_568_SAIDA);
const ICONE_DE_VERDADE = path.resolve(process.env.NOVA_PROVA_568_ICONE);
const PASTA_DE_DADOS = path.resolve(process.env.NOVA_SMOKE_DIR);
const PRAZO_TOTAL_EM_MS = 180000;
const PRAZO_DA_ESPERA_EM_MS = 90000;
const PRAZO_PARA_SAIR_EM_MS = 30000;
const INTERVALO_EM_MS = 250;
const ROTULO_DE_OCULTAR = 'Ocultar Janela';
const NOMES_DO_ICONE_EMPACOTADO = ['nova-icon.png', 'nova.ico'];
const LISTADORES_DE_PROCESSO = ['ps', 'powershell.exe', 'conhost.exe'];

const sairDeVerdade = app.exit.bind(app);
const bandejas = [];
let conduzindo = true;

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

async function esperarQue(descricao, condicao) {
  const limite = Date.now() + PRAZO_DA_ESPERA_EM_MS;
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

function segurarASaidaDoTesteDeFumaca() {
  app.exit = codigo => {
    if (!conduzindo) sairDeVerdade(codigo);
  };
}

function janelaCarregada() {
  const [janela] = BrowserWindow.getAllWindows();
  if (!janela || janela.webContents.isLoading()) return null;
  return janela.webContents.getURL().startsWith('http') ? janela : null;
}

function lerOResultadoDaFumaca() {
  const arquivo = path.join(PASTA_DE_DADOS, 'result.json');
  return fs.existsSync(arquivo) ? JSON.parse(fs.readFileSync(arquivo, 'utf8')) : null;
}

function aBandeja() {
  const achada = bandejas.find(({ menu }) => menu.items.some(item => item.label === ROTULO_DE_OCULTAR));
  if (!achada) throw new Error(`a bandeja não foi criada (${bandejas.length} menus de bandeja)`);
  return achada;
}

const rotuloDoItem = item => (item.type === 'separator' ? 'separator' : item.label);

function descreverOMenuDoApp() {
  const menu = Menu.getApplicationMenu();
  if (!menu) return [];
  return menu.items.map(item => ({
    rotulo: item.label,
    itens: item.submenu ? item.submenu.items.map(subitem => ({ papel: subitem.role || null, rotulo: rotuloDoItem(subitem) })) : [],
  }));
}

const estadoDaJanela = janela => ({ janelas: BrowserWindow.getAllWindows().length, visivel: janela.isVisible() });

async function usarABandeja(janela) {
  const { menu } = aBandeja();
  const indiceDeOcultar = menu.items.findIndex(item => item.label === ROTULO_DE_OCULTAR);
  menu.items[indiceDeOcultar].click();
  await esperarQue('a janela sumir pelo item de ocultar da bandeja', () => !janela.isVisible());
  const oculta = estadoDaJanela(janela);
  menu.items[indiceDeOcultar - 1].click();
  await esperarQue('a janela voltar pelo item de mostrar da bandeja', () => janela.isVisible());
  return { oculta, mostrada: estadoDaJanela(janela) };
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

async function conduzir() {
  const janela = await esperarQue('a janela carregar a página', janelaCarregada);
  const fumaca = await esperarQue('o teste de fumaça gravar o result.json', lerOResultadoDaFumaca);
  const { dica, menu } = aBandeja();
  return {
    plataforma: process.platform,
    tituloDaJanela: janela.getTitle(),
    tituloDaPagina: fumaca.title,
    bandeja: { quantas: bandejas.length, dica, menu: menu.items.map(rotuloDoItem) },
    menuDoApp: descreverOMenuDoApp(),
    ...(await usarABandeja(janela)),
    filhos: descendentes(),
  };
}

function terminar(codigo) {
  conduzindo = false;
  sairDeVerdade(codigo);
}

usarOIconeDoRepositorio();
anotarABandeja();
segurarASaidaDoTesteDeFumaca();
setTimeout(() => {
  console.error('[prova-568] passou do prazo');
  terminar(4);
}, PRAZO_TOTAL_EM_MS).unref();

app.whenReady()
  .then(conduzir)
  .then(resultado => {
    fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
    conduzindo = false;
    setTimeout(() => terminar(5), PRAZO_PARA_SAIR_EM_MS).unref();
    const { menu } = aBandeja();
    menu.items[menu.items.length - 1].click();
  }, erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    terminar(1);
  });
