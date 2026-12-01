'use strict';

const controlar = (acao) => `window.electronAPI.virtualCam.control({ action: '${acao}' })`;

module.exports = [
  ['detect', controlar('detect')],
  ['list-profiles', controlar('list-profiles')],
  ['status', controlar('status')],
  ['restore sem estar ativa', controlar('restore')],
  ['ação inventada', controlar('voar')],
  ['install-driver', controlar('install-driver')],
  ['update-regional', "window.electronAPI.invoke('virtual-cam:update-regional', { pais: 'BR', fuso: 'America/Sao_Paulo' })"],
  ['update-transform', "window.electronAPI.invoke('virtual-cam:update-transform', { zoom: 1.5, rotate: 90, mirror: true })"],
  ['spoof-registry', "window.electronAPI.invoke('virtual-cam:spoof-registry')"],
  ['chaves do virtualCam no preload', 'Object.keys(window.electronAPI.virtualCam).sort()'],
];
