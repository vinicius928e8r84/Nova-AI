'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const ADB = process.execPath;
const SCRCPY = process.execPath;
const ESPERADO = JSON.parse(fs.readFileSync(path.join(__dirname, 'celular-fisico-controle.esperado.json'), 'utf8'));

const registro = {
  comandos: [],
  processos: [],
  responder: () => ({}),
  limpar(responder = () => ({})) {
    this.comandos = [];
    this.processos = [];
    this.responder = responder;
  },
};

const cdp = {
  sockets: [],
  abas: { data: [] },
  consultas: [],
  aoCriar: () => {},
  aoEnviar: () => {},
  limpar() {
    this.sockets = [];
    this.consultas = [];
    this.abas = { data: [] };
    this.aoCriar = (socket) => process.nextTick(() => socket.emit('open'));
    this.aoEnviar = (socket, mensagem) => setImmediate(() => socket.emit('message', JSON.stringify({ id: mensagem.id, result: { ok: mensagem.method } })));
  },
};

const normalizar = (texto) => String(texto).split(`"${ADB}"`).join('ADB').split(ADB).join('ADB');

const processosFalsos = {
  exec(comando, opcoes, callback) {
    const cb = typeof opcoes === 'function' ? opcoes : callback;
    const texto = normalizar(comando);
    registro.comandos.push(texto);
    if (!cb) return;
    const { erro = null, stdout = '', stderr = '' } = registro.responder(texto) || {};
    cb(erro ? Object.assign(new Error(erro), { stderr }) : null, stdout, stderr);
  },
  execFile(arquivo, argumentos, opcoes, callback) {
    callback(null, '', '');
  },
  spawn(arquivo, argumentos, opcoes) {
    const filho = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), mortes: 0 });
    filho.kill = () => {
      filho.mortes++;
      if (registro.falhaAoMatar) throw new Error('não morreu');
    };
    registro.processos.push({ arquivo: normalizar(arquivo), argumentos, opcoes, filho });
    return filho;
  },
};

class WebSocketFalso extends EventEmitter {
  constructor(endereco) {
    super();
    if (cdp.falhaAoCriar) throw new Error('endereço inválido');
    Object.assign(this, { endereco, enviados: [], fechamentos: 0 });
    cdp.sockets.push(this);
    cdp.aoCriar(this);
  }

  send(texto) {
    const mensagem = JSON.parse(texto);
    this.enviados.push(mensagem);
    cdp.aoEnviar(this, mensagem);
  }

  close() {
    this.fechamentos++;
  }
}

const axiosFalso = {
  get: async (endereco) => {
    cdp.consultas.push(endereco);
    if (cdp.abas instanceof Error) throw cdp.abas;
    return cdp.abas;
  },
};

const carregadorOriginal = Module._load;
Module._load = function (pedido, ...resto) {
  if (pedido === 'child_process') return processosFalsos;
  if (pedido === 'ws') return WebSocketFalso;
  if (pedido === 'axios') return axiosFalso;
  if (pedido === './mac-native') return { tool: () => null };
  return carregadorOriginal.call(this, pedido, ...resto);
};
process.env.NOVA_SMOKE_TEST = '1';
for (const nivel of ['log', 'info', 'warn', 'error']) console[nivel] = () => {};
const caminhoDoServico = path.resolve(__dirname, '../physicalMobileService.js');
delete require.cache[caminhoDoServico];
const Servico = require(caminhoDoServico);
Module._load = carregadorOriginal;

const pastasCriadas = [];
test.after(() => { for (const pasta of pastasCriadas) fs.rmSync(pasta, { recursive: true, force: true }); });

function janelaFalsa() {
  const avisos = [];
  return { avisos, isDestroyed: () => false, webContents: { send: (evento, dados) => avisos.push([evento, dados]) } };
}

function novoServico({ comAdb = true, comScrcpy = true } = {}) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-controle-'));
  pastasCriadas.push(pasta);
  const janela = janelaFalsa();
  const servico = new Servico(janela, { getPath: () => pasta });
  Object.defineProperty(servico, 'adbPath', { value: comAdb ? ADB : path.join(pasta, 'sem-adb'), writable: true });
  Object.defineProperty(servico, 'scrcpyPath', { value: comScrcpy ? SCRCPY : path.join(pasta, 'sem-scrcpy'), writable: true });
  servico.getIosDevices = async () => [];
  servico.avisos = janela.avisos;
  registro.limpar();
  registro.falhaAoMatar = false;
  cdp.limpar();
  cdp.falhaAoCriar = false;
  return servico;
}

async function comEsperasRegistradas(fn) {
  const original = global.setTimeout;
  const esperas = [];
  global.setTimeout = (callback, ms, ...resto) => {
    esperas.push(ms);
    return original(callback, 0, ...resto);
  };
  try {
    return { resposta: await fn(), esperas };
  } finally {
    global.setTimeout = original;
  }
}

function comPlataforma(plataforma, fn) {
  const guardada = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: plataforma, configurable: true });
  try {
    return fn();
  } finally {
    Object.defineProperty(process, 'platform', guardada);
  }
}

const ARGUMENTOS_DO_SCRCPY = (id) => [
  '-s', id, '--window-title', `Encenario Phone Control - [${id}]`, '--stay-awake', '--no-audio', '--video-codec=h264',
  '--max-size', '1024', '--video-bit-rate', '4M', '--max-fps', '60', '--tunnel-host=127.0.0.1',
];

test('startStream: abre o scrcpy com os argumentos de sempre, sem env fora do Mac, e avisa a tela que está transmitindo', async () => {
  const servico = novoServico();
  const resposta = await comPlataforma('linux', () => servico.startStream('R5'));
  assert.deepStrictEqual(resposta, { success: true });
  assert.strictEqual(registro.processos.length, 1);
  assert.strictEqual(registro.processos[0].arquivo, 'ADB');
  assert.deepStrictEqual(registro.processos[0].argumentos, ARGUMENTOS_DO_SCRCPY('R5'));
  assert.deepStrictEqual(registro.processos[0].opcoes, { windowsHide: false });
  assert.deepStrictEqual(servico.avisos, [['physical-mobile:status-updated', { deviceId: 'R5', streaming: true }]]);
  assert.strictEqual(servico.runningStreams.get('R5'), registro.processos[0].filho);
});

test('startStream: no Mac o scrcpy leva o adb do Nova no ambiente, sobre o ambiente de quem chamou', async () => {
  const servico = novoServico();
  process.env.NOVA_TESTE_AMBIENTE = 'presente';
  try {
    await comPlataforma('darwin', () => servico.startStream('R5'));
  } finally {
    delete process.env.NOVA_TESTE_AMBIENTE;
  }
  const { opcoes } = registro.processos[0];
  assert.strictEqual(opcoes.windowsHide, false);
  assert.strictEqual(opcoes.env.ADB, ADB);
  assert.strictEqual(opcoes.env.NOVA_TESTE_AMBIENTE, 'presente');
  assert.deepStrictEqual(Object.keys(opcoes), ['windowsHide', 'env']);
});

test('startStream: aparelho já transmitindo devolve o aviso sem abrir outro scrcpy e sem avisar a tela', async () => {
  const servico = novoServico();
  await servico.startStream('R5');
  servico.avisos.length = 0;
  assert.deepStrictEqual(await servico.startStream('R5'), { success: true, message: 'Já transmitindo' });
  assert.strictEqual(registro.processos.length, 1);
  assert.deepStrictEqual(servico.avisos, []);
  await servico.startStream('R6');
  assert.deepStrictEqual(registro.processos.map((p) => p.argumentos[1]), ['R5', 'R6']);
});

test('startStream: sem o scrcpy no computador devolve o erro e não abre nada nem avisa a tela', async () => {
  const servico = novoServico({ comScrcpy: false });
  assert.deepStrictEqual(await servico.startStream('R5'), { success: false, error: 'Scrcpy stream client not found.' });
  assert.deepStrictEqual(registro.processos, []);
  assert.deepStrictEqual(servico.avisos, []);
  assert.strictEqual(servico.runningStreams.size, 0);
});

test('startStream: quando o scrcpy fecha, tira o aparelho da lista, avisa a tela e deixa abrir de novo', async () => {
  const servico = novoServico();
  await servico.startStream('R5');
  servico.avisos.length = 0;
  registro.processos[0].filho.emit('close', 1);
  assert.strictEqual(servico.runningStreams.has('R5'), false);
  assert.deepStrictEqual(servico.avisos, [['physical-mobile:status-updated', { deviceId: 'R5', streaming: false }]]);
  assert.deepStrictEqual(await servico.startStream('R5'), { success: true });
  assert.strictEqual(registro.processos.length, 2);
});

test('startStream: a saída do scrcpy é lida sem derrubar nada, e um processo sem stdout nem stderr também abre', async () => {
  const servico = novoServico();
  await servico.startStream('R5');
  const { filho } = registro.processos[0];
  filho.stdout.emit('data', 'linha');
  filho.stderr.emit('data', 'aviso');
  assert.strictEqual(filho.stdout.listenerCount('data'), 1);
  assert.strictEqual(filho.stderr.listenerCount('data'), 1);
  const original = processosFalsos.spawn;
  processosFalsos.spawn = () => Object.assign(new EventEmitter(), { kill() {} });
  try {
    assert.deepStrictEqual(await servico.startStream('R6'), { success: true });
  } finally {
    processosFalsos.spawn = original;
  }
  assert.strictEqual(servico.runningStreams.has('R6'), true);
});

test('getStatus: o aparelho com scrcpy aberto aparece transmitindo', async () => {
  const servico = novoServico();
  servico.getConnectedDevices = async () => [{ id: 'R5' }, { id: 'R6' }];
  await servico.startStream('R5');
  const { devices } = await servico.getStatus();
  assert.deepStrictEqual(devices.map((d) => [d.id, d.streaming]), [['R5', true], ['R6', false]]);
});

test('stopStream: mata o scrcpy, tira da lista e devolve sucesso, com ou sem processo, mesmo se o kill falhar', async () => {
  const servico = novoServico();
  await servico.startStream('R5');
  const { filho } = registro.processos[0];
  assert.deepStrictEqual(await servico.stopStream('R5'), { success: true });
  assert.strictEqual(filho.mortes, 1);
  assert.strictEqual(servico.runningStreams.has('R5'), false);
  assert.deepStrictEqual(await servico.stopStream('R5'), { success: true });
  assert.strictEqual(filho.mortes, 1);
  await servico.startStream('R7');
  registro.falhaAoMatar = true;
  assert.deepStrictEqual(await servico.stopStream('R7'), { success: true });
  assert.strictEqual(servico.runningStreams.has('R7'), false);
  assert.deepStrictEqual(servico.avisos.filter(([, dados]) => dados.streaming === false), []);
});

test('o iPhone (ids com ios-) desvia startStream, stopStream, toggleSetting, controlApp e automateBrowser para os métodos do iPhone', async () => {
  const servico = novoServico({ comAdb: false, comScrcpy: false });
  const chamadas = [];
  for (const nome of ['iosStartStream', 'iosStopStream', 'iosToggleSetting', 'iosControlApp', 'iosAutomateBrowser']) {
    servico[nome] = async (...argumentos) => { chamadas.push([nome, ...argumentos]); return { via: nome }; };
  }
  assert.deepStrictEqual(await servico.startStream('ios-U1'), { via: 'iosStartStream' });
  assert.deepStrictEqual(await servico.stopStream('ios-U1'), { via: 'iosStopStream' });
  assert.deepStrictEqual(await servico.toggleSetting('ios-U1', 'wifi', true), { via: 'iosToggleSetting' });
  assert.deepStrictEqual(await servico.controlApp('ios-U1', 'com.app', 'start'), { via: 'iosControlApp' });
  assert.deepStrictEqual(await servico.automateBrowser('ios-U1', 'https://a.b', 'x'), { via: 'iosAutomateBrowser' });
  assert.deepStrictEqual(chamadas, [
    ['iosStartStream', 'ios-U1'], ['iosStopStream', 'ios-U1'], ['iosToggleSetting', 'ios-U1', 'wifi', true],
    ['iosControlApp', 'ios-U1', 'com.app', 'start'], ['iosAutomateBrowser', 'ios-U1', 'https://a.b', 'x'],
  ]);
  assert.deepStrictEqual(registro.comandos, []);
  assert.deepStrictEqual(registro.processos, []);
});

test('toggleSetting: sem adb vale antes de ajuste desconhecido, e o erro do plano B volta como o texto do stderr', async () => {
  assert.deepStrictEqual(await novoServico({ comAdb: false }).toggleSetting('R5', 'nfc', true), { success: false, error: 'ADB missing.' });
  const servico = novoServico();
  registro.limpar(() => ({ erro: 'x', stderr: 'sem permissão' }));
  assert.deepStrictEqual(await servico.toggleSetting('R5', 'wifi', true), { success: false, error: 'sem permissão' });
  assert.deepStrictEqual(registro.comandos, ['ADB -s R5 shell su -c "svc wifi enable"', 'ADB -s R5 shell svc wifi enable']);
  registro.limpar();
  assert.deepStrictEqual(await servico.toggleSetting('R5', 'Wifi', true), { success: false, error: 'Unsupported setting.' });
  assert.deepStrictEqual(await servico.toggleSetting('R5', 'constructor', true), { success: false, error: 'Unsupported setting.' });
  assert.deepStrictEqual(registro.comandos, []);
});

test('controlApp: sem adb avisa antes de qualquer comando, e uma ação desconhecida que falha ainda tenta parar o app', async () => {
  assert.deepStrictEqual(await novoServico({ comAdb: false }).controlApp('R5', 'com.app', 'start'), { success: false, error: 'ADB missing.' });
  const servico = novoServico();
  registro.limpar((comando) => (comando.endsWith('R5 ') ? { erro: 'falhou' } : {}));
  assert.deepStrictEqual(await servico.controlApp('R5', 'com.app', 'outra'), { success: true });
  assert.deepStrictEqual(registro.comandos, ['ADB -s R5 ', 'ADB -s R5 shell am force-stop com.app']);
  registro.limpar(() => ({ erro: 'falhou' }));
  assert.deepStrictEqual(await servico.controlApp('R5', 'com.app', 'stop'), { success: false });
  assert.deepStrictEqual(registro.comandos, ['ADB -s R5 shell su -c "am force-stop com.app"', 'ADB -s R5 shell am force-stop com.app']);
});

const ABA = { type: 'page', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/AAA' };
const OUTRA_ABA = { type: 'page', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/BBB' };
const ABA_DE_FUNDO = { type: 'background_page', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/CCC' };

const comandosDoChrome = (id) => [
  `ADB -s ${id} forward tcp:9222 localabstract:chrome_devtools_remote`,
  `ADB -s ${id} shell am start -n com.android.chrome/com.google.android.apps.chrome.Main`,
];

test('automateBrowser: encaminha a porta, abre o Chrome, espera 4 s, navega, espera 5 s, busca e fecha o socket', async () => {
  const servico = novoServico();
  cdp.abas = { data: [ABA, OUTRA_ABA] };
  const { resposta, esperas } = await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://www.google.com', 'gatos'));
  assert.deepStrictEqual(resposta, { success: true });
  assert.deepStrictEqual(registro.comandos, comandosDoChrome('R5'));
  assert.deepStrictEqual(esperas, [4000, 5000]);
  assert.deepStrictEqual(cdp.consultas, ['http://localhost:9222/json']);
  assert.strictEqual(cdp.sockets.length, 1);
  const [socket] = cdp.sockets;
  assert.strictEqual(socket.endereco, ABA.webSocketDebuggerUrl);
  assert.deepStrictEqual(socket.enviados, [
    { id: 1, method: 'Page.navigate', params: { url: 'https://www.google.com' } },
    { id: 2, method: 'Runtime.evaluate', params: { expression: ESPERADO.scriptDaBusca } },
  ]);
  assert.strictEqual(socket.fechamentos, 1);
  assert.strictEqual(socket.listenerCount('message'), 0);
});

test('automateBrowser: o texto da busca entra no script do jeito que veio, sem escapar', async () => {
  const servico = novoServico();
  cdp.abas = { data: [ABA] };
  await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', 'a"b'));
  const { expression } = cdp.sockets[0].enviados[1].params;
  assert.ok(expression.includes('searchInput.value = "a"b";'));
  assert.strictEqual(expression, ESPERADO.scriptDaBusca.replace('"gatos"', '"a"b"'));
});

test('automateBrowser: sem texto de busca só navega, espera os 5 s e fecha o socket', async () => {
  const servico = novoServico();
  cdp.abas = { data: [ABA] };
  for (const busca of [undefined, '', null]) {
    cdp.limpar();
    cdp.abas = { data: [ABA] };
    const { resposta, esperas } = await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', busca));
    assert.deepStrictEqual(resposta, { success: true }, String(busca));
    assert.deepStrictEqual(esperas, [4000, 5000]);
    assert.deepStrictEqual(cdp.sockets[0].enviados, [{ id: 1, method: 'Page.navigate', params: { url: 'https://a.b' } }]);
    assert.strictEqual(cdp.sockets[0].fechamentos, 1);
  }
});

test('automateBrowser: escolhe a primeira aba do tipo page, ou a primeira da lista quando nenhuma é page', async () => {
  const servico = novoServico();
  cdp.abas = { data: [ABA_DE_FUNDO, OUTRA_ABA, ABA] };
  await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', null));
  assert.strictEqual(cdp.sockets[0].endereco, OUTRA_ABA.webSocketDebuggerUrl);
  cdp.limpar();
  cdp.abas = { data: [ABA_DE_FUNDO, { type: 'service_worker', webSocketDebuggerUrl: 'ws://x' }] };
  await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', null));
  assert.strictEqual(cdp.sockets[0].endereco, ABA_DE_FUNDO.webSocketDebuggerUrl);
});

test('automateBrowser: sem adb devolve o erro antes de rodar qualquer comando', async () => {
  const servico = novoServico({ comAdb: false });
  const { resposta, esperas } = await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', 'x'));
  assert.deepStrictEqual(resposta, { success: false, error: 'ADB missing.' });
  assert.deepStrictEqual(registro.comandos, []);
  assert.deepStrictEqual(esperas, []);
});

test('automateBrowser: erro no encaminhamento da porta para ali, sem abrir o Chrome nem esperar', async () => {
  const servico = novoServico();
  registro.limpar(() => ({ erro: 'device offline', stderr: 'error: device offline' }));
  const { resposta, esperas } = await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', 'x'));
  assert.deepStrictEqual(resposta, { success: false, error: 'CDP Port forwarding failed.' });
  assert.deepStrictEqual(registro.comandos, [comandosDoChrome('R5')[0]]);
  assert.deepStrictEqual(esperas, []);
  assert.deepStrictEqual(cdp.consultas, []);
});

test('automateBrowser: o erro ao abrir o Chrome não importa, porque o comando roda sem esperar resposta', async () => {
  const servico = novoServico();
  registro.limpar((comando) => (comando.includes('am start') ? { erro: 'sem chrome' } : {}));
  cdp.abas = { data: [ABA] };
  const { resposta } = await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', null));
  assert.deepStrictEqual(resposta, { success: true });
});

test('automateBrowser: lista de abas vazia ou ausente, aba sem endereço do depurador e falha da consulta têm cada uma o seu erro', async () => {
  const casos = [
    [{ data: [] }, 'No active Chrome tabs found. Make sure Chrome is running.'],
    [{ data: null }, 'No active Chrome tabs found. Make sure Chrome is running.'],
    [{ data: [{ type: 'page' }] }, 'Debugger WebSocket URL not found.'],
    [{ data: { naoELista: true } }, 'Could not connect to Chrome debugging interface.'],
    [new Error('ECONNREFUSED'), 'Could not connect to Chrome debugging interface.'],
  ];
  for (const [abas, erro] of casos) {
    const servico = novoServico();
    cdp.abas = abas;
    const { resposta, esperas } = await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', 'x'));
    assert.deepStrictEqual(resposta, { success: false, error: erro }, erro);
    assert.deepStrictEqual(esperas, [4000]);
    assert.deepStrictEqual(registro.comandos, comandosDoChrome('R5'));
    assert.strictEqual(cdp.sockets.length, 0);
  }
});

test('automateBrowser: o socket que não abre por endereço inválido cai no erro da consulta', async () => {
  const servico = novoServico();
  cdp.abas = { data: [ABA] };
  cdp.falhaAoCriar = true;
  const { resposta } = await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', 'x'));
  assert.deepStrictEqual(resposta, { success: false, error: 'Could not connect to Chrome debugging interface.' });
});

test('automateBrowser: erro do socket antes de abrir devolve a mensagem dele, e erro depois de terminar não derruba nada', async () => {
  const servico = novoServico();
  cdp.abas = { data: [ABA] };
  cdp.aoCriar = (socket) => process.nextTick(() => socket.emit('error', new Error('conexão recusada')));
  const { resposta, esperas } = await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', 'x'));
  assert.deepStrictEqual(resposta, { success: false, error: 'conexão recusada' });
  assert.deepStrictEqual(esperas, [4000]);
  assert.deepStrictEqual(cdp.sockets[0].enviados, []);
  assert.strictEqual(cdp.sockets[0].fechamentos, 0);
  cdp.limpar();
  cdp.abas = { data: [ABA] };
  await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', null));
  assert.doesNotThrow(() => cdp.sockets[0].emit('error', new Error('tarde')));
});

test('automateBrowser: falha ao mandar um comando fecha o socket e devolve a mensagem da falha, sem esperar os 5 s', async () => {
  const servico = novoServico();
  cdp.abas = { data: [ABA] };
  cdp.aoEnviar = () => { throw new Error('canal fechado'); };
  const { resposta, esperas } = await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', 'x'));
  assert.deepStrictEqual(resposta, { success: false, error: 'canal fechado' });
  assert.deepStrictEqual(esperas, [4000]);
  assert.strictEqual(cdp.sockets[0].fechamentos, 1);
});

test('automateBrowser: falha ao buscar depois de navegar fecha o socket e devolve a mensagem da falha', async () => {
  const servico = novoServico();
  cdp.abas = { data: [ABA] };
  cdp.aoEnviar = (socket, mensagem) => {
    if (mensagem.method === 'Runtime.evaluate') throw new Error('sem contexto');
    setImmediate(() => socket.emit('message', JSON.stringify({ id: mensagem.id, result: {} })));
  };
  const { resposta, esperas } = await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', 'x'));
  assert.deepStrictEqual(resposta, { success: false, error: 'sem contexto' });
  assert.deepStrictEqual(esperas, [4000, 5000]);
  assert.strictEqual(cdp.sockets[0].fechamentos, 1);
});

test('automateBrowser: respostas de outros ids são ignoradas até chegar a do comando, e cada comando solta o seu ouvinte', async () => {
  const servico = novoServico();
  cdp.abas = { data: [ABA] };
  cdp.aoEnviar = (socket, mensagem) => setImmediate(() => {
    socket.emit('message', JSON.stringify({ id: mensagem.id + 100, result: { errada: true } }));
    socket.emit('message', JSON.stringify({ id: mensagem.id, result: {} }));
  });
  const { resposta } = await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', 'x'));
  assert.deepStrictEqual(resposta, { success: true });
  assert.deepStrictEqual(cdp.sockets[0].enviados.map((m) => m.id), [1, 2]);
  assert.strictEqual(cdp.sockets[0].listenerCount('message'), 0);
});

test('automateBrowser: cada chamada abre o seu socket e recomeça os ids em 1', async () => {
  const servico = novoServico();
  cdp.abas = { data: [ABA] };
  await comEsperasRegistradas(() => servico.automateBrowser('R5', 'https://a.b', null));
  await comEsperasRegistradas(() => servico.automateBrowser('R6', 'https://c.d', null));
  assert.deepStrictEqual(cdp.sockets.map((s) => s.enviados.map((m) => m.id)), [[1], [1]]);
  assert.deepStrictEqual(registro.comandos.filter((c) => c.includes('forward')), [comandosDoChrome('R5')[0], comandosDoChrome('R6')[0]]);
});
