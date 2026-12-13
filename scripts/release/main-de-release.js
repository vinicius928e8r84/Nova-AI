'use strict';

const { ipcMain } = require('electron');
const { canaisProibidos } = require('./main-de-release.json');

const proibido = new RegExp(canaisProibidos);
const METODOS_QUE_REGISTRAM = ['handle', 'handleOnce', 'on', 'once', 'addListener'];

function recusarCanalDaCamera(metodo) {
  const original = ipcMain[metodo];
  if (typeof original !== 'function') return;
  ipcMain[metodo] = function registrar(canal, ...resto) {
    if (proibido.test(String(canal))) {
      console.warn(`[release] o canal ${canal} não existe nesta versão`);
      return ipcMain;
    }
    return original.call(this, canal, ...resto);
  };
}

METODOS_QUE_REGISTRAM.forEach(recusarCanalDaCamera);
require('./main.js');
