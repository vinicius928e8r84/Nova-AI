'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const SAIDA = process.env.NOVA_PROVA_485_SAIDA;
const SERVICOS = path.join(process.env.NOVA_LOTE_RAIZ, 'app', 'electron', 'services');
const SETUP_SSH = path.join(SERVICOS, 'iphone-setup', 'setup-ssh.js');
const IPROXY_DO_APP = path.join(SERVICOS, 'iproxy-do-app.js');
const PRAZO_TOTAL_EM_MS = 150000;
const PRAZO_DA_JANELA_EM_MS = 110000;
const LINHA_DE_PROCESSO = /^(\d+)\|(\d+)\|([^|]+)\|(.*)$/;
const LISTA_DE_PROCESSOS = 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId)|$($_.ParentProcessId)|$($_.Name)|$($_.CommandLine)" }';

const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

Object.defineProperty(process, 'resourcesPath', { value: process.env.NOVA_PROVA_485_RECURSOS, configurable: true, enumerable: true });
app.exit = codigo => {
  if (!conduzindo && codigo === 0) sairDeVerdade(codigo);
};

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));
const janelaPronta = janela => Boolean(janela) && !janela.webContents.isLoading();

async function esperarAJanela() {
  const limite = Date.now() + PRAZO_DA_JANELA_EM_MS;
  while (Date.now() < limite) {
    if (janelaPronta(BrowserWindow.getAllWindows()[0])) return;
    await esperar(250);
  }
  throw new Error('a janela do Nova não carregou');
}

function lerProcessos() {
  const saida = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', LISTA_DE_PROCESSOS], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  return saida.split(/\r?\n/).map(linha => LINHA_DE_PROCESSO.exec(linha)).filter(Boolean).map(([, pid, pai, nome, comando]) => (
    { pid: Number(pid), pai: Number(pai), nome: nome.toLowerCase(), comando }
  ));
}

function iproxyDescendentes(raiz) {
  const tabela = lerProcessos();
  const achados = [];
  const pendentes = [raiz];
  while (pendentes.length) {
    const pai = pendentes.pop();
    for (const processo of tabela.filter(linha => linha.pai === pai)) {
      if (processo.nome === 'iproxy.exe') achados.push(processo);
      pendentes.push(processo.pid);
    }
  }
  return achados;
}

async function conduzir() {
  await esperarAJanela();
  const tunel = await require(SETUP_SSH).garantirTunelDoAparelho();
  const guardados = require(IPROXY_DO_APP).abertos();
  const filhos = iproxyDescendentes(process.pid);
  return { pidDoNova: process.pid, tunel, guardados, iproxyGuardados: filhos.filter(processo => guardados.includes(processo.pid)) };
}

function encerrarOsIproxyDoApp() {
  try { require(IPROXY_DO_APP).encerrarTodos(); }
  catch (erro) { console.error('[prova 485] encerrar iproxy', erro.message); }
}

function terminar(codigo) {
  conduzindo = false;
  if (codigo === 0) return app.quit();
  encerrarOsIproxyDoApp();
  sairDeVerdade(codigo);
}

setTimeout(() => terminar(4), PRAZO_TOTAL_EM_MS).unref();
app.whenReady().then(conduzir).then(resultado => {
  fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
  terminar(0);
}, erro => {
  fs.writeFileSync(SAIDA, JSON.stringify({ erro: String(erro && erro.stack ? erro.stack : erro) }));
  terminar(1);
});
