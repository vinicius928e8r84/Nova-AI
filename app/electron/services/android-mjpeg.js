'use strict';
const fs = require('fs');
const http = require('http');
const { exec } = require('child_process');
const { executarComandoComLimite, comandoDoAdb } = require('./android-adb');

const PORTA_PADRAO = 8899;
const ENDERECO_LOCAL = '127.0.0.1';
const FIM_DO_QUADRO = '\r\n';
const TEMPO_DO_REVERSE = 15000;
const TEMPO_DO_AVISO = 15000;
const TEMPO_DA_PARADA = 10000;
const ESPERA_PARA_FECHAR = 2000;
const AVISO_DE_INICIO = 'am broadcast -a com.nova.action.START_LIVE_STREAM';
const AVISO_DE_PARADA = 'am broadcast -a com.nova.action.STOP_LIVE_STREAM';

const CABECALHOS_DO_STREAM = {
  'Content-Type': 'multipart/x-mixed-replace; boundary=--novacamboundary',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
  Pragma: 'no-cache',
  Connection: 'keep-alive',
  'Access-Control-Allow-Origin': '*',
};

const cabecalhoDoQuadro = (tamanho) => `--novacamboundary\r\nContent-Type: image/jpeg\r\nContent-Length: ${tamanho}\r\n\r\n`;

function estadoDaTransmissao(servico) {
  if (!servico._transmissaoMjpeg) servico._transmissaoMjpeg = { servidor: null, clientes: [], porta: null, quadros: 0 };
  return servico._transmissaoMjpeg;
}

function tirarCliente(estado, cliente) {
  estado.clientes = estado.clientes.filter((outro) => outro !== cliente);
}

function atenderOStream(estado, pedido, resposta) {
  resposta.writeHead(200, { ...CABECALHOS_DO_STREAM });
  estado.clientes.push(resposta);
  console.info(`[LiveStream] Client connected. Total: ${estado.clientes.length}`);
  pedido.on('close', () => {
    tirarCliente(estado, resposta);
    console.info(`[LiveStream] Client disconnected. Remaining: ${estado.clientes.length}`);
  });
  pedido.on('error', () => tirarCliente(estado, resposta));
}

function atenderOPing(estado, resposta) {
  resposta.writeHead(200, { 'Content-Type': 'text/plain' });
  resposta.end(`Nova Live Cam Stream OK — frames: ${estado.quadros}`);
}

function atenderUmPedido(estado, pedido, resposta) {
  if (pedido.url === '/stream' || pedido.url === '/') return atenderOStream(estado, pedido, resposta);
  if (pedido.url === '/ping') return atenderOPing(estado, resposta);
  resposta.writeHead(404);
  return resposta.end();
}

function abrirOServidor(estado, porta) {
  estado.servidor = http.createServer((pedido, resposta) => atenderUmPedido(estado, pedido, resposta));
  return new Promise((resolve, reject) => {
    estado.servidor.listen(porta, ENDERECO_LOCAL, () => {
      console.info(`[LiveStream] MJPEG server listening on ${ENDERECO_LOCAL}:${porta}`);
      resolve();
    });
    estado.servidor.on('error', reject);
  });
}

async function abrirOReverse(adb, deviceId, porta) {
  const { erro } = await executarComandoComLimite(comandoDoAdb(adb, deviceId, `reverse tcp:${porta} tcp:${porta}`), TEMPO_DO_REVERSE);
  if (erro) {
    console.warn(`[LiveStream] ADB reverse warning (may still work): ${erro.message}`);
    return false;
  }
  console.info(`[LiveStream] ADB reverse tcp:${porta} <- tcp:${porta} established`);
  return true;
}

function avisarOModuloDoAparelho(adb, deviceId, porta) {
  const endereco = `http://${ENDERECO_LOCAL}:${porta}/stream`;
  const direto = comandoDoAdb(adb, deviceId, `shell ${AVISO_DE_INICIO} --es stream_url "${endereco}"`);
  exec(direto, { timeout: TEMPO_DO_AVISO }, (erro) => {
    if (erro) {
      const comSu = comandoDoAdb(adb, deviceId, `shell su -c "${AVISO_DE_INICIO} --es stream_url '${endereco}'"`);
      exec(comSu, { timeout: TEMPO_DO_AVISO }, () => {});
    }
    console.info(`[LiveStream] START_LIVE_STREAM broadcast sent → stream: ${endereco}`);
  });
}

async function iniciarTransmissaoMjpeg(servico, deviceId, porta) {
  try {
    const adb = servico.adbPath;
    if (!fs.existsSync(adb)) return { success: false, error: 'ADB not found. Install it from Phone Control tab.' };
    await servico.stopLiveStream(deviceId);
    const estado = estadoDaTransmissao(servico);
    Object.assign(estado, { clientes: [], porta, quadros: 0 });
    await abrirOServidor(estado, porta);
    const reverseOk = await abrirOReverse(adb, deviceId, porta);
    avisarOModuloDoAparelho(adb, deviceId, porta);
    return { success: true, port: porta, reverseOk, message: `Live stream started on port ${porta}. Phone camera will show PC canvas in real-time.` };
  } catch (err) {
    console.error('[LiveStream] startLiveStream error:', err);
    return { success: false, error: err.message };
  }
}

function escreverNoCliente(cliente, cabecalho, quadro) {
  try {
    if (cliente.writableEnded) return false;
    cliente.write(cabecalho);
    cliente.write(quadro);
    cliente.write(FIM_DO_QUADRO);
    return true;
  } catch {
    return false;
  }
}

function estadoTransmitindo(servico) {
  const estado = servico._transmissaoMjpeg;
  return estado && estado.servidor ? estado : null;
}

function escreverNosClientes(clientes, quadro) {
  const cabecalho = cabecalhoDoQuadro(quadro.length);
  const mortos = [];
  for (const cliente of clientes) {
    if (!escreverNoCliente(cliente, cabecalho, quadro)) mortos.push(cliente);
  }
  return mortos;
}

function enviarQuadroMjpeg(servico, base64jpeg) {
  const estado = estadoTransmitindo(servico);
  if (!estado || estado.clientes.length === 0) return;
  try {
    const mortos = escreverNosClientes(estado.clientes, Buffer.from(base64jpeg, 'base64'));
    if (mortos.length > 0) estado.clientes = estado.clientes.filter((cliente) => !mortos.includes(cliente));
    estado.quadros++;
  } catch (err) {
    console.warn('[LiveStream] pushLiveFrame error:', err.message);
  }
}

function desfazerNoAparelho(servico, deviceId, porta) {
  const adb = servico.adbPath;
  if (!fs.existsSync(adb)) return;
  exec(comandoDoAdb(adb, deviceId, `shell ${AVISO_DE_PARADA}`), { timeout: TEMPO_DA_PARADA }, () => {});
  exec(comandoDoAdb(adb, deviceId, `reverse --remove tcp:${porta}`), { timeout: TEMPO_DA_PARADA }, () => {});
  console.info(`[LiveStream] ADB reverse tcp:${porta} removed`);
}

function encerrarOsClientes(estado) {
  for (const cliente of estado.clientes) {
    try { cliente.end(); } catch {}
  }
  estado.clientes = [];
}

async function fecharOServidor(estado) {
  if (!estado.servidor) return;
  await new Promise((resolve) => {
    estado.servidor.close(() => resolve());
    setTimeout(resolve, ESPERA_PARA_FECHAR);
  });
  estado.servidor = null;
  console.info('[LiveStream] MJPEG server stopped');
}

async function pararTransmissaoMjpeg(servico, deviceId) {
  try {
    const estado = estadoDaTransmissao(servico);
    if (deviceId) desfazerNoAparelho(servico, deviceId, estado.porta || PORTA_PADRAO);
    encerrarOsClientes(estado);
    await fecharOServidor(estado);
    estado.quadros = 0;
    return { success: true, message: 'Transmissão ao vivo parada. Câmera real restaurada.' };
  } catch (err) {
    console.error('[LiveStream] stopLiveStream error:', err);
    return { success: false, error: err.message };
  }
}

module.exports = { iniciarTransmissaoMjpeg, enviarQuadroMjpeg, pararTransmissaoMjpeg };
