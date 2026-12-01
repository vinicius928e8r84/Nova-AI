'use strict';

const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app, ipcMain, shell, systemPreferences } = require('electron');
const { pedirComAChaveDaProva } = require('./camera-negada');

const RAIZ = process.env.NOVA_LOTE_RAIZ;
const SAIDA = process.env.NOVA_LOTE2_SAIDA;
const VIDEO = process.env.NOVA_LOTE2_VIDEO;
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const PRAZO_TOTAL_EM_MS = 200000;
const PRAZO_DA_JANELA_EM_MS = 110000;
const REGRA_DO_REVERSE = 'tcp:1935 tcp:11935';

const tratadores = new Map();
const pedidosAoSistema = [];
const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

Object.defineProperty(process, 'resourcesPath', { value: process.env.NOVA_LOTE2_RECURSOS, configurable: true, enumerable: true });
const doApp = nome => require(path.join(SERVICOS, nome));
const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

function anotarOsCanais() {
  const original = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (canal, tratador) => {
    tratadores.set(canal, tratador);
    return original(canal, tratador);
  };
  shell.openExternal = async endereco => { pedidosAoSistema.push(endereco); };
  app.exit = codigo => {
    if (!conduzindo && codigo === 0) sairDeVerdade(codigo);
  };
}

async function chamar(canal, evento, ...argumentos) {
  try {
    return { resposta: await tratadores.get(canal)(evento, ...argumentos) };
  } catch (erro) {
    return { rejeitou: `${erro.name}: ${erro.message}` };
  }
}

const janelaPronta = janela => Boolean(janela) && !janela.webContents.isLoading() && tratadores.has('physical-mobile:get-status');

async function esperarAJanela() {
  const { BrowserWindow } = require('electron');
  const limite = Date.now() + PRAZO_DA_JANELA_EM_MS;
  while (Date.now() < limite) {
    const janela = BrowserWindow.getAllWindows()[0];
    if (janelaPronta(janela)) return janela;
    await esperar(250);
  }
  throw new Error('a janela do Nova não carregou');
}

const chamadas = [];
const PROGRAMAS_DE_INTERESSE = /^(ssh|scp|iproxy|idevice_id|ideviceinfo|ideviceinstaller|adb|scrcpy|ffmpeg|pymobiledevice3|idevicesetlocation)$/;

function programaDaChamada(argumentos) {
  const primeiro = String(argumentos[0] || '').trim();
  const arquivo = primeiro.startsWith('"') ? primeiro.slice(1).split('"')[0] : primeiro.split(/\s+/)[0];
  return path.win32.basename(arquivo).toLowerCase().replace(/\.exe$/, '');
}

function opcoesDaChamada(argumentos) {
  return argumentos.slice(1).find(item => item && typeof item === 'object' && !Array.isArray(item)) || {};
}

function registrarAChamada(via, argumentos) {
  const programa = programaDaChamada(argumentos);
  if (PROGRAMAS_DE_INTERESSE.test(programa)) chamadas.push({ via, programa, windowsHide: opcoesDaChamada(argumentos).windowsHide === true });
}

function espiarOsProcessosFilhos() {
  const modulo = require('child_process');
  for (const via of ['spawn', 'execFile', 'exec', 'spawnSync', 'execFileSync']) {
    const original = modulo[via];
    const espia = function (...argumentos) {
      registrarAChamada(via, argumentos);
      return original.apply(this, argumentos);
    };
    Object.defineProperties(espia, Object.getOwnPropertyDescriptors(original));
    modulo[via] = espia;
  }
}

async function usarOIphone(daJanela) {
  const estado = await chamar('physical-mobile:get-status', daJanela);
  const iphone = estado.resposta.devices.find(aparelho => aparelho.ios);
  const tunel = await doApp('iphone-setup/setup-ssh').garantirTunelDoAparelho();
  const ssh = await app.physicalMobileService.iosSsh('uname -sm');
  return { listado: iphone ? iphone.name : null, tunel, ssh: ssh.ok ? ssh.stdout.trim() : ssh.error };
}

async function usarOAndroid(daJanela) {
  await chamar('physical-mobile:ensure-tools', daJanela, false);
  const estado = await chamar('physical-mobile:get-status', daJanela);
  const android = estado.resposta.devices.find(aparelho => !aparelho.ios);
  const espelho = android ? await chamar('physical-mobile:start-stream', daJanela, android.id) : null;
  return { id: android ? android.id : null, espelho };
}

function regrasDoReverse(adb, id) {
  return execFileSync(adb, ['-s', id, 'reverse', '--list'], { encoding: 'utf8', windowsHide: true });
}

async function usarORtmp(daJanela, android) {
  const adb = app.physicalMobileService.adbPath;
  const haviaRegra = Boolean(android.id) && regrasDoReverse(adb, android.id).includes(REGRA_DO_REVERSE);
  const servidor = doApp('rtmp-server');
  servidor.startRtmpServer();
  const inicio = await chamar('rtmp:start-broadcast', daJanela);
  const bytes = fs.readFileSync(VIDEO);
  for (let posicao = 0; posicao < bytes.length; posicao += 16384) {
    servidor.receiveVideoChunk(bytes.subarray(posicao, posicao + 16384));
    await esperar(60);
  }
  return { inicio, adb, id: android.id, haviaRegra };
}

async function usarACameraNegada() {
  const chave = process.env.NOVA_LOTE2_CHAVE_DA_CAMERA;
  if (!chave) return null;
  const camera = { liberar: doApp('camera-acesso').liberar, lerAjuste: doApp('camera-ajuste-desktop').lerAjusteDosAppsDaAreaDeTrabalho };
  return pedirComAChaveDaProva({ camera, chave, systemPreferences });
}

async function medir(fase, tarefa) {
  const inicio = Date.now();
  const resposta = await tarefa();
  return { ...resposta, fase, inicio, fim: Date.now() };
}

function listarOsFilhos() {
  return new Promise(resolver => {
    const comando = 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId)|$($_.ParentProcessId)|$($_.Name)" }';
    const filho = spawn('powershell.exe', ['-NoProfile', '-Command', comando], { windowsHide: true });
    let texto = '';
    filho.stdout.on('data', pedaco => { texto += pedaco; });
    filho.on('close', () => resolver(texto.split(/\r?\n/).filter(Boolean).map(linha => linha.split('|'))));
  });
}

function descendentes(tabela, raiz) {
  const achados = [];
  const pendentes = [String(raiz)];
  while (pendentes.length) {
    const pai = pendentes.pop();
    for (const [pid, , nome] of tabela.filter(linha => linha[1] === pai)) {
      achados.push({ pid: Number(pid), nome });
      pendentes.push(pid);
    }
  }
  return achados;
}

async function conduzir() {
  const janela = await esperarAJanela();
  const daJanela = { sender: janela.webContents };
  const resultado = {
    iphone: await medir('iphone', () => usarOIphone(daJanela)),
    android: await medir('android', () => usarOAndroid(daJanela)),
  };
  resultado.rtmp = await medir('rtmp', () => usarORtmp(daJanela, resultado.android));
  resultado.camera = await chamar('enable-physical-cameras', daJanela);
  resultado.cameraNegada = await usarACameraNegada();
  resultado.pedidosAoSistema = pedidosAoSistema;
  resultado.pidDoNova = process.pid;
  resultado.filhos = descendentes(await listarOsFilhos(), process.pid);
  resultado.chamadas = chamadas;
  return resultado;
}

function terminar(codigo) {
  conduzindo = false;
  if (codigo === 0) app.quit();
  else sairDeVerdade(codigo);
}

espiarOsProcessosFilhos();
anotarOsCanais();
setTimeout(() => terminar(4), PRAZO_TOTAL_EM_MS).unref();
app.whenReady().then(conduzir).then(resultado => {
  fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
  terminar(0);
}, erro => {
  fs.writeFileSync(SAIDA, JSON.stringify({ erro: String(erro && erro.stack ? erro.stack : erro) }));
  terminar(1);
});
