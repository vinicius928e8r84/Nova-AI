'use strict';

function menuTemplate(platform) {
  const edit = {label: 'Editar', submenu: [{role: 'undo'}, {role: 'redo'}, {type: 'separator'}, {role: 'cut'}, {role: 'copy'}, {role: 'paste'}, {role: 'selectAll'}]};
  if (platform === 'darwin') {
    return [
      {label: 'Encenario', submenu: [{role: 'about', label: 'Sobre o Encenario'}, {type: 'separator'}, {role: 'hide', label: 'Ocultar o Encenario'}, {role: 'hideOthers'}, {role: 'unhide'}, {type: 'separator'}, {role: 'quit', label: 'Sair do Encenario'}]},
      edit,
      {label: 'Visualizar', submenu: [{role: 'reload'}, {role: 'togglefullscreen'}, {role: 'toggleDevTools'}]},
      {label: 'Janela', submenu: [{role: 'minimize'}, {role: 'zoom'}, {role: 'front'}]}
    ];
  }
  if (platform === 'win32') {
    return [
      {label: 'Encenario', submenu: [{role: 'quit'}]},
      edit,
      {label: 'Visualizar', submenu: [{role: 'reload'}, {role: 'togglefullscreen'}, {role: 'toggleDevTools'}]}
    ];
  }
  return null;
}

function extraShutdownTasks({app, getIosBridge, getIproxyDoApp, rtmp}) {
  return [
    () => getIosBridge().stop(),
    () => getIproxyDoApp().encerrarTodos(),
    () => app.camLiveService?.iphone.stop(),
    () => app.camLiveService?.stop(),
    () => app.liveCamBridgeService?.stopServer(),
    () => rtmp.stopBroadcast(),
    () => rtmp.stopRtmpServer(),
  ];
}

async function runShutdownTasks(tasks, log = console.error) {
  const results = await Promise.allSettled(tasks.map(fn => Promise.resolve().then(fn)));
  for (const result of results) {
    if (result.status === 'rejected') log('[Shutdown]', result.reason);
  }
}

function guardBeforeQuit(app, run, limitMs = 2000) {
  let state = 'idle';
  app.on('before-quit', event => {
    if (state === 'done') return;
    event.preventDefault();
    if (state === 'running') return;
    state = 'running';
    let timer;
    const limit = new Promise(resolve => { timer = setTimeout(resolve, limitMs); });
    Promise.race([Promise.resolve().then(run).catch(() => {}), limit]).finally(() => {
      clearTimeout(timer);
      state = 'done';
      app.quit();
    });
  });
}

module.exports = {menuTemplate, extraShutdownTasks, runShutdownTasks, guardBeforeQuit};
