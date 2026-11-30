'use strict';

const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app, ipcMain, BrowserWindow } = require('electron');

const SAIDA = path.resolve(process.env.NOVA_LOTE1_SAIDA);
const FERRAMENTAS = path.join(process.resourcesPath, 'ios-tools', 'bin');
const PRAZO_TOTAL_EM_MS = 150000;
const ESPERA_DA_PONTE_EM_MS = 22000;
const ESPERA_DA_TRANSMISSAO_EM_MS = 8000;
const PRAZO_DA_JANELA_EM_MS = 90000;
const NOMES_VIGIADOS = ['iproxy', 'ssh', 'ffmpeg'];
const PORTA_DO_IPROXY_DESTACADO = '12222';

const tratadores = new Map();
const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

function anotarOsCanais() {
  const original = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (canal, tratador) => {
    tratadores.set(canal, tratador);
    return original(canal, tratador);
  };
}

function lerOsProcessos() {
  const texto = execFileSync('/bin/ps', ['-axww', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8' });
  return texto.split('\n').map(linha => /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(linha)).filter(Boolean).map(([, pid, pai, comando]) => ({ pid: Number(pid), pai: Number(pai), nome: path.basename(comando) }));
}

function descendentesDoNova() {
  const todos = lerOsProcessos();
  const vistos = new Set([process.pid]);
  for (let mudou = true; mudou;) {
    mudou = false;
    for (const processo of todos) {
      if (!vistos.has(processo.pid) && vistos.has(processo.pai)) {
        vistos.add(processo.pid);
        mudou = true;
      }
    }
  }
  return todos.filter(processo => vistos.has(processo.pid) && NOMES_VIGIADOS.includes(processo.nome)).map(({ pid, nome }) => ({ pid, nome }));
}

const janelaCarregada = janela => Boolean(janela) && !janela.webContents.isLoading();

async function esperarAJanela() {
  const limite = Date.now() + PRAZO_DA_JANELA_EM_MS;
  while (Date.now() < limite) {
    const janela = BrowserWindow.getAllWindows()[0];
    if (janelaCarregada(janela) && tratadores.has('camlive:start')) return janela;
    await esperar(250);
  }
  throw new Error('a janela do Nova não carregou');
}

const idDoIphone = () => `ios-${execFileSync(path.join(FERRAMENTAS, 'idevice_id'), ['-l'], { encoding: 'utf8' }).trim().split('\n')[0]}`;

function abrirIproxyDestacado() {
  const filho = spawn(path.join(FERRAMENTAS, 'iproxy'), [PORTA_DO_IPROXY_DESTACADO, '22'], { stdio: 'ignore', detached: true });
  filho.unref();
  return filho.pid;
}

async function conduzir() {
  const janela = await esperarAJanela();
  const iproxyDestacado = abrirIproxyDestacado();
  await esperar(ESPERA_DA_PONTE_EM_MS);
  const partida = await tratadores.get('camlive:start')({ sender: janela.webContents }, { target: 'iphone', sampleRate: 48000, fps: 15, deviceId: idDoIphone() });
  await esperar(ESPERA_DA_TRANSMISSAO_EM_MS);
  return { pid: process.pid, dono: process.env.NOVA_PROCESS_OWNER, iproxyDestacado, partida: { ok: partida && partida.ok === true }, filhosAntesDeSair: descendentesDoNova() };
}

function sair() {
  conduzindo = false;
  app.quit();
}

app.exit = codigo => {
  if (!conduzindo) sairDeVerdade(codigo);
};
anotarOsCanais();
setTimeout(() => sairDeVerdade(4), PRAZO_TOTAL_EM_MS).unref();
app.whenReady().then(conduzir).then(resultado => {
  fs.writeFileSync(SAIDA, JSON.stringify(resultado));
  sair();
}, erro => {
  console.error(erro && erro.stack ? erro.stack : erro);
  sairDeVerdade(1);
});
