'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const net = require('net');
const { registro, saida, novoServico, limparOPalco, comEsperasRegistradas } = require('./celular-fisico-camera.palco');

const MENSAGEM_DE_PARADA = 'Transmissão ao vivo parada. Câmera real restaurada.';
const CABECALHO_DO_STREAM = {
  'content-type': 'multipart/x-mixed-replace; boundary=--novacamboundary',
  'cache-control': 'no-cache, no-store, must-revalidate',
  pragma: 'no-cache',
  connection: 'keep-alive',
  'access-control-allow-origin': '*',
};

const servicosAbertos = [];
const clientesAbertos = [];

test.afterEach(async () => {
  for (const cliente of clientesAbertos.splice(0)) cliente.destruir();
  for (const servico of servicosAbertos.splice(0)) await servico.stopLiveStream();
});
test.after(limparOPalco);

const esperarUmPouco = () => new Promise((resolver) => setTimeout(resolver, 50));

async function esperarAte(condicao) {
  for (let tentativas = 0; tentativas < 100 && !condicao(); tentativas++) await new Promise((resolver) => setTimeout(resolver, 20));
  assert.ok(condicao(), 'a condição não chegou a valer');
}

async function portaLivre() {
  const servidor = net.createServer();
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const { port } = servidor.address();
  await new Promise((resolver) => servidor.close(resolver));
  return port;
}

async function servicoTransmitindo(porta, opcoes) {
  const servico = novoServico(opcoes);
  servicosAbertos.push(servico);
  const resposta = await servico.startLiveStream('R5', porta);
  assert.strictEqual(resposta.success, true);
  return servico;
}

function pedir(porta, caminho) {
  return new Promise((resolver, rejeitar) => {
    const pedido = http.get({ host: '127.0.0.1', port: porta, path: caminho, agent: false }, (resposta) => {
      const pedacos = [];
      resposta.on('data', (pedaco) => pedacos.push(pedaco));
      resposta.on('end', () => resolver({ status: resposta.statusCode, cabecalhos: resposta.headers, corpo: Buffer.concat(pedacos).toString() }));
    });
    pedido.on('error', rejeitar);
  });
}

async function conectarAoStream(porta, caminho = '/stream') {
  const recebido = { pedacos: [], fim: false };
  let pedido;
  recebido.resposta = new Promise((resolver, rejeitar) => {
    pedido = http.get({ host: '127.0.0.1', port: porta, path: caminho, agent: false }, (resposta) => {
      resposta.on('data', (pedaco) => recebido.pedacos.push(pedaco));
      resposta.on('end', () => { recebido.fim = true; });
      resposta.on('error', () => {});
      resolver(resposta);
    });
    pedido.on('error', rejeitar);
  });
  recebido.resposta.catch(() => {});
  recebido.destruir = () => pedido.destroy();
  clientesAbertos.push(recebido);
  await esperarUmPouco();
  return recebido;
}

const textoRecebido = (cliente) => Buffer.concat(cliente.pedacos);
const quadro = (bytes) => ({ base64: Buffer.from(bytes).toString('base64'), bytes: Buffer.from(bytes) });
const corpoDoQuadro = (bytes) => Buffer.concat([
  Buffer.from(`--novacamboundary\r\nContent-Type: image/jpeg\r\nContent-Length: ${bytes.length}\r\n\r\n`), bytes, Buffer.from('\r\n'),
]);

async function quadrosContados(porta) {
  const { corpo } = await pedir(porta, '/ping');
  return corpo;
}

test('startLiveStream: o id do iPhone vai para a câmera do iPhone e o adb não é chamado', async () => {
  const servico = novoServico();
  servico._iosCamera = { start: () => 'comecou-no-iphone', stop: () => 'parou-no-iphone' };
  assert.strictEqual(await servico.startLiveStream('ios-ABC', 1234), 'comecou-no-iphone');
  assert.strictEqual(await servico.stopLiveStream('ios-ABC'), 'parou-no-iphone');
  assert.deepStrictEqual(registro.comandos, []);
});

test('startLiveStream: sem o adb avisa e não abre porta', async () => {
  const servico = novoServico({ comAdb: false });
  assert.deepStrictEqual(await servico.startLiveStream('R5', await portaLivre()), { success: false, error: 'ADB not found. Install it from Phone Control tab.' });
  assert.deepStrictEqual(registro.comandos, []);
});

test('startLiveStream: para o anterior, abre o reverse e avisa o módulo, nesta ordem e com estes tempos', async () => {
  const porta = await portaLivre();
  const servico = novoServico();
  servicosAbertos.push(servico);
  const resposta = await servico.startLiveStream('R5', porta);
  assert.deepStrictEqual(resposta, {
    success: true,
    port: porta,
    reverseOk: true,
    message: `Live stream started on port ${porta}. Phone camera will show PC canvas in real-time.`,
  });
  assert.deepStrictEqual(registro.comandos, [
    'ADB -s R5 shell am broadcast -a com.nova.action.STOP_LIVE_STREAM',
    'ADB -s R5 reverse --remove tcp:8899',
    `ADB -s R5 reverse tcp:${porta} tcp:${porta}`,
    `ADB -s R5 shell am broadcast -a com.nova.action.START_LIVE_STREAM --es stream_url "http://127.0.0.1:${porta}/stream"`,
  ]);
  assert.deepStrictEqual(registro.tempos, [10000, 10000, 15000, 15000]);
  assert.ok(saida.informacao.includes(`[LiveStream] MJPEG server listening on 127.0.0.1:${porta}`));
});

test('startLiveStream: reverse que falha segue adiante e diz reverseOk falso; aviso sem su cai para o su', async () => {
  const porta = await portaLivre();
  const servico = novoServico();
  servicosAbertos.push(servico);
  registro.limpar((comando) => (/reverse tcp:|START_LIVE_STREAM --es stream_url "/.test(comando) ? { erro: 'recusou' } : {}));
  const resposta = await servico.startLiveStream('R5', porta);
  assert.strictEqual(resposta.success, true);
  assert.strictEqual(resposta.reverseOk, false);
  assert.deepStrictEqual(registro.comandos.slice(3), [
    `ADB -s R5 shell am broadcast -a com.nova.action.START_LIVE_STREAM --es stream_url "http://127.0.0.1:${porta}/stream"`,
    `ADB -s R5 shell su -c "am broadcast -a com.nova.action.START_LIVE_STREAM --es stream_url 'http://127.0.0.1:${porta}/stream'"`,
  ]);
  assert.ok(saida.avisos.some((linha) => linha.startsWith('[LiveStream] ADB reverse warning (may still work): recusou')));
});

test('o servidor responde /ping com a contagem, 404 no resto e o stream em /stream e em /', async () => {
  const porta = await portaLivre();
  const servico = await servicoTransmitindo(porta);
  const ping = await pedir(porta, '/ping');
  assert.strictEqual(ping.status, 200);
  assert.strictEqual(ping.cabecalhos['content-type'], 'text/plain');
  assert.strictEqual(ping.corpo, 'Nova Live Cam Stream OK — frames: 0');
  const outro = await pedir(porta, '/outro');
  assert.deepStrictEqual([outro.status, outro.corpo], [404, '']);
  for (const caminho of ['/stream', '/']) {
    const cliente = await conectarAoStream(porta, caminho);
    servico.pushLiveFrame(quadro([1]).base64);
    const resposta = await cliente.resposta;
    assert.strictEqual(resposta.statusCode, 200);
    for (const [nome, valor] of Object.entries(CABECALHO_DO_STREAM)) assert.strictEqual(resposta.headers[nome], valor, `${caminho} ${nome}`);
  }
});

test('pushLiveFrame: cada cliente recebe o cabeçalho multipart, os bytes e o fecho, e o /ping conta os quadros', async () => {
  const porta = await portaLivre();
  const servico = await servicoTransmitindo(porta);
  const primeiro = await conectarAoStream(porta);
  const segundo = await conectarAoStream(porta);
  const a = quadro([0xff, 0xd8, 1, 2, 3]);
  const b = quadro([0xff, 0xd8, 9]);
  servico.pushLiveFrame(a.base64);
  servico.pushLiveFrame(b.base64);
  const esperado = Buffer.concat([corpoDoQuadro(a.bytes), corpoDoQuadro(b.bytes)]);
  await esperarAte(() => textoRecebido(primeiro).length >= esperado.length && textoRecebido(segundo).length >= esperado.length);
  assert.deepStrictEqual(textoRecebido(primeiro), esperado);
  assert.deepStrictEqual(textoRecebido(segundo), esperado);
  assert.strictEqual(await quadrosContados(porta), 'Nova Live Cam Stream OK — frames: 2');
});

test('pushLiveFrame: sem ninguém assistindo o quadro não conta; quem desconecta deixa de receber', async () => {
  const porta = await portaLivre();
  const servico = await servicoTransmitindo(porta);
  servico.pushLiveFrame(quadro([1]).base64);
  assert.strictEqual(await quadrosContados(porta), 'Nova Live Cam Stream OK — frames: 0');
  const cliente = await conectarAoStream(porta);
  servico.pushLiveFrame(quadro([2]).base64);
  assert.strictEqual(await quadrosContados(porta), 'Nova Live Cam Stream OK — frames: 1');
  cliente.destruir();
  await esperarUmPouco();
  servico.pushLiveFrame(quadro([3]).base64);
  assert.strictEqual(await quadrosContados(porta), 'Nova Live Cam Stream OK — frames: 1');
});

test('pushLiveFrame: quadro que não é texto não derruba a transmissão nem conta, e o aviso sai no console', async () => {
  const porta = await portaLivre();
  const servico = await servicoTransmitindo(porta);
  const cliente = await conectarAoStream(porta);
  servico.pushLiveFrame(undefined);
  assert.strictEqual(await quadrosContados(porta), 'Nova Live Cam Stream OK — frames: 0');
  assert.ok(saida.avisos.some((linha) => linha.startsWith('[LiveStream] pushLiveFrame error:')));
  servico.pushLiveFrame(quadro([7]).base64);
  await esperarAte(() => textoRecebido(cliente).length >= corpoDoQuadro(Buffer.from([7])).length);
  assert.deepStrictEqual(textoRecebido(cliente), corpoDoQuadro(Buffer.from([7])));
});

test('pushLiveFrame: o quadro vai também para a câmera do iPhone quando ela tem servidor, mesmo sem transmissão Android', () => {
  const servico = novoServico();
  const recebidos = [];
  servico._iosCamera = { server: {}, pushFrame: (base64) => recebidos.push(base64) };
  servico.pushLiveFrame('AAAA');
  servico._iosCamera = { server: null, pushFrame: (base64) => recebidos.push(`sem-servidor-${base64}`) };
  servico.pushLiveFrame('BBBB');
  assert.deepStrictEqual(recebidos, ['AAAA']);
  assert.deepStrictEqual(registro.comandos, []);
});

test('pushLiveFrame: com a transmissão Android e a do iPhone ligadas o quadro segue para as duas', async () => {
  const porta = await portaLivre();
  const servico = await servicoTransmitindo(porta);
  const recebidos = [];
  servico._iosCamera = { server: {}, pushFrame: (base64) => recebidos.push(base64) };
  const cliente = await conectarAoStream(porta);
  const a = quadro([5, 6]);
  servico.pushLiveFrame(a.base64);
  await esperarAte(() => textoRecebido(cliente).length >= corpoDoQuadro(a.bytes).length);
  assert.deepStrictEqual(recebidos, [a.base64]);
  assert.deepStrictEqual(textoRecebido(cliente), corpoDoQuadro(a.bytes));
});

test('startLiveStream de novo: encerra os clientes do anterior, zera a contagem e abre outro servidor', async () => {
  const porta = await portaLivre();
  const servico = await servicoTransmitindo(porta);
  const antigo = await conectarAoStream(porta);
  servico.pushLiveFrame(quadro([1]).base64);
  assert.strictEqual(await quadrosContados(porta), 'Nova Live Cam Stream OK — frames: 1');
  const outraPorta = await portaLivre();
  assert.strictEqual((await servico.startLiveStream('R5', outraPorta)).success, true);
  await esperarAte(() => antigo.fim);
  assert.strictEqual(await quadrosContados(outraPorta), 'Nova Live Cam Stream OK — frames: 0');
  await assert.rejects(pedir(porta, '/ping'), { code: 'ECONNREFUSED' });
  assert.ok(registro.comandos.includes(`ADB -s R5 reverse --remove tcp:${porta}`));
});

test('startLiveStream: porta ocupada devolve o erro do sistema e a parada seguinte ainda responde com sucesso', async () => {
  const ocupante = net.createServer();
  await new Promise((resolver) => ocupante.listen(0, '127.0.0.1', resolver));
  const servico = novoServico();
  servicosAbertos.push(servico);
  try {
    const resposta = await servico.startLiveStream('R5', ocupante.address().port);
    assert.strictEqual(resposta.success, false);
    assert.match(resposta.error, /EADDRINUSE/);
  } finally {
    await new Promise((resolver) => ocupante.close(resolver));
  }
  assert.deepStrictEqual(await servico.stopLiveStream('R5'), { success: true, message: MENSAGEM_DE_PARADA });
});

test('stopLiveStream: avisa o módulo, tira o reverse da porta usada, encerra os clientes e fecha a porta', async () => {
  const porta = await portaLivre();
  const servico = await servicoTransmitindo(porta);
  const cliente = await conectarAoStream(porta);
  registro.limpar();
  assert.deepStrictEqual(await servico.stopLiveStream('R5'), { success: true, message: MENSAGEM_DE_PARADA });
  assert.deepStrictEqual(registro.comandos, [
    'ADB -s R5 shell am broadcast -a com.nova.action.STOP_LIVE_STREAM',
    `ADB -s R5 reverse --remove tcp:${porta}`,
  ]);
  assert.deepStrictEqual(registro.tempos, [10000, 10000]);
  await esperarAte(() => cliente.fim);
  await assert.rejects(pedir(porta, '/ping'), { code: 'ECONNREFUSED' });
  assert.ok(saida.informacao.includes('[LiveStream] MJPEG server stopped'));
  registro.limpar();
  await servico.stopLiveStream('R5');
  assert.deepStrictEqual(registro.comandos[1], `ADB -s R5 reverse --remove tcp:${porta}`);
});

test('stopLiveStream: nunca iniciada, tira o reverse da porta 8899; sem id ou sem adb não roda comando', async () => {
  const servico = novoServico();
  assert.deepStrictEqual(await servico.stopLiveStream('R5'), { success: true, message: MENSAGEM_DE_PARADA });
  assert.deepStrictEqual(registro.comandos, [
    'ADB -s R5 shell am broadcast -a com.nova.action.STOP_LIVE_STREAM',
    'ADB -s R5 reverse --remove tcp:8899',
  ]);
  registro.limpar();
  assert.deepStrictEqual(await servico.stopLiveStream(), { success: true, message: MENSAGEM_DE_PARADA });
  assert.deepStrictEqual(await novoServico({ comAdb: false }).stopLiveStream('R5'), { success: true, message: MENSAGEM_DE_PARADA });
  assert.deepStrictEqual(registro.comandos, []);
});

test('stopLiveStream: espera o servidor fechar por no máximo 2 s', async () => {
  const porta = await portaLivre();
  const servico = await servicoTransmitindo(porta);
  const { resposta, esperas } = await comEsperasRegistradas(() => servico.stopLiveStream('R5'));
  assert.strictEqual(resposta.success, true);
  assert.ok(esperas.includes(2000));
});
