'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { RAIZ, esperar, executar } = require('./comum');

const WebSocket = require(path.join(RAIZ, 'app', 'node_modules', 'ws'));
const PACOTE_DO_CHROME = 'com.android.chrome';
const BOTAO_QUE_LIBERA = /text="(Allow[^"]*|Permitir[^"]*|While using the app)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/;

function adbDoAparelho(celular, id) {
  return (...argumentos) => executar(celular.adbPath, ['-s', id, ...argumentos]);
}

function ipDoCelular(adb) {
  const saida = adb('shell', 'ip', '-f', 'inet', 'addr', 'show', 'wlan0').saida;
  const achado = saida.match(/inet\s+(\d+\.\d+\.\d+\.\d+)/);
  return achado ? achado[1] : null;
}

function ipDoPcNaMesmaRede(ipDoAparelho) {
  const prefixo = String(ipDoAparelho).split('.').slice(0, 3).join('.');
  const todos = Object.values(os.networkInterfaces()).flat();
  const achado = todos.find(item => item.family === 'IPv4' && !item.internal && item.address.startsWith(`${prefixo}.`));
  return achado ? achado.address : null;
}

function lerJson(porta, caminho) {
  return new Promise(resolve => {
    http.get({ host: '127.0.0.1', port: porta, path: caminho }, resposta => {
      const pedacos = [];
      resposta.on('data', pedaco => pedacos.push(pedaco));
      resposta.on('end', () => resolve(Buffer.concat(pedacos).toString('utf8')));
    }).on('error', () => resolve(''));
  });
}

async function listarAbas(porta) {
  const texto = await lerJson(porta, '/json');
  try {
    return JSON.parse(texto).filter(aba => aba.type === 'page');
  } catch {
    return [];
  }
}

function avaliar(aba, expressao) {
  return new Promise(resolve => {
    const conexao = new WebSocket(aba.webSocketDebuggerUrl);
    const prazo = setTimeout(() => { conexao.terminate(); resolve({ erro: 'prazo' }); }, 15000);
    conexao.on('open', () => conexao.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expressao, returnByValue: true, awaitPromise: true } })));
    conexao.on('message', dado => {
      clearTimeout(prazo);
      conexao.close();
      resolve(JSON.parse(String(dado)).result?.result || { erro: 'sem resposta' });
    });
    conexao.on('error', () => { clearTimeout(prazo); resolve({ erro: 'conexao' }); });
  });
}

async function esperarPor(condicao, limiteEmMs) {
  const fim = Date.now() + limiteEmMs;
  while (Date.now() < fim) {
    const resultado = await condicao();
    if (resultado) return resultado;
    await esperar(500);
  }
  return null;
}

const abrirNoChrome = (adb, endereco) => adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', endereco, '-p', PACOTE_DO_CHROME);

function abaDoEndereco(porta, trecho) {
  return esperarPor(async () => (await listarAbas(porta)).find(aba => aba.url.includes(trecho)), 20000);
}

function tocarNoBotaoQueLibera(adb) {
  adb('shell', 'uiautomator', 'dump', '/sdcard/nova_ui.xml');
  const achado = adb('shell', 'cat', '/sdcard/nova_ui.xml').saida.match(BOTAO_QUE_LIBERA);
  adb('shell', 'rm', '-f', '/sdcard/nova_ui.xml');
  if (!achado) return false;
  const [esquerda, topo, direita, base] = achado.slice(2).map(Number);
  return adb('shell', 'input', 'tap', String(Math.round((esquerda + direita) / 2)), String(Math.round((topo + base) / 2))).codigo === 0;
}

function fotografarOCelular(celular, id, destino) {
  const feito = spawnSync(celular.adbPath, ['-s', id, 'exec-out', 'screencap', '-p'], { maxBuffer: 32 * 1024 * 1024 });
  if (feito.status === 0) fs.writeFileSync(destino, feito.stdout);
  return feito.status === 0;
}

module.exports = {
  abaDoEndereco, abrirNoChrome, adbDoAparelho, avaliar, esperarPor, fotografarOCelular, ipDoCelular, ipDoPcNaMesmaRede, lerJson, listarAbas, tocarNoBotaoQueLibera,
};
