'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { menuTemplate, extraShutdownTasks, runShutdownTasks, guardBeforeQuit } = require('../nova-desktop-parity');

const roles = tpl => tpl.flatMap(m => m.submenu.map(i => i.role).filter(Boolean));

test('darwin mantem o menu de antes, com o nome Encenario', () => {
  const tpl = menuTemplate('darwin');
  assert.deepStrictEqual(tpl.map(m => m.label), ['Encenario', 'Editar', 'Visualizar', 'Janela']);
  assert.ok(roles(tpl).includes('about') && roles(tpl).includes('zoom'));
});

test('darwin: os itens que o Electron rotularia com o nome do pacote dizem Encenario', () => {
  const [doApp] = menuTemplate('darwin');
  const rotulados = doApp.submenu.filter(i => i.label).map(i => [i.role, i.label]);
  assert.deepStrictEqual(rotulados, [['about', 'Sobre o Encenario'], ['hide', 'Ocultar o Encenario'], ['quit', 'Sair do Encenario']]);
});

test('win32: o primeiro menu se chama Encenario', () => {
  assert.strictEqual(menuTemplate('win32')[0].label, 'Encenario');
});

test('win32 tem recarregar e DevTools', () => {
  const r = roles(menuTemplate('win32'));
  assert.ok(r.includes('reload') && r.includes('toggleDevTools') && r.includes('copy'));
});

test('linux continua sem menu', () => assert.strictEqual(menuTemplate('linux'), null));

test('tarefas extras param todos os servicos e toleram falha', async () => {
  const calls = [];
  const app = {
    camLiveService: { iphone: { stop: () => calls.push('camIphone') }, stop: () => calls.push('cam') },
    liveCamBridgeService: { stopServer: () => calls.push('bridge') },
  };
  const tasks = extraShutdownTasks({
    app,
    getIosBridge: () => ({ stop: () => { calls.push('ios'); throw new Error('x'); } }),
    getIproxyDoApp: () => ({ encerrarTodos: () => calls.push('iproxy') }),
    rtmp: { stopBroadcast: () => calls.push('bc'), stopRtmpServer: () => calls.push('rtmp') },
  });
  const logs = [];
  await runShutdownTasks(tasks, (...a) => logs.push(a));
  assert.deepStrictEqual(calls.sort(), ['bc', 'bridge', 'cam', 'camIphone', 'ios', 'iproxy', 'rtmp']);
  assert.strictEqual(logs.length, 1);
});

test('sem servicos criados nao lanca', async () => {
  const tasks = extraShutdownTasks({
    app: {}, getIosBridge: () => ({ stop() {} }), getIproxyDoApp: () => ({ encerrarTodos() {} }),
    rtmp: { stopBroadcast() {}, stopRtmpServer() {} },
  });
  const logs = [];
  await runShutdownTasks(tasks, (...a) => logs.push(a));
  assert.strictEqual(logs.length, 0);
});

test('win32 nao tem close nem minimize no menu', () => {
  const r = roles(menuTemplate('win32'));
  assert.ok(!r.includes('close') && !r.includes('minimize') && r.includes('quit'));
});

test('guardBeforeQuit para os servicos uma vez e depois deixa sair', async () => {
  let handler; let quits = 0; let runs = 0;
  const app = { on: (_, fn) => { handler = fn; }, quit: () => { quits++; handler({ preventDefault() { prevented++; } }); } };
  let prevented = 0;
  guardBeforeQuit(app, async () => { runs++; });
  handler({ preventDefault() { prevented++; } });
  handler({ preventDefault() { prevented++; } });
  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(runs, 1);
  assert.strictEqual(quits, 1);
  assert.strictEqual(prevented, 2);
});

test('guardBeforeQuit sai mesmo se a parada nunca termina', async () => {
  let handler; let quits = 0;
  const app = { on: (_, fn) => { handler = fn; }, quit: () => { quits++; handler({ preventDefault() {} }); } };
  guardBeforeQuit(app, () => new Promise(() => {}), 50);
  handler({ preventDefault() {} });
  await new Promise(r => setTimeout(r, 200));
  assert.strictEqual(quits, 1);
});
