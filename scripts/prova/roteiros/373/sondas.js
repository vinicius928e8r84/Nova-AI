'use strict';

const CONFIGURACAO = { url: 'rtmp://127.0.0.1:1/live', key: 'prova', width: 640, height: 360, fps: 30, bitrate: 600, audio: 0, dropMs: 700, pframeDropMs: 900, dyn: false, maxRetries: 0, retryDelaySec: 1 };

module.exports = [
  ['iniciar sem servidor', `window.electronAPI.invoke('camlive:start', ${JSON.stringify(CONFIGURACAO)})`],
  ['parar', "window.electronAPI.invoke('camlive:stop')"],
  ['parar sem estar no ar', "window.electronAPI.invoke('camlive:stop')"],
];
