'use strict';

const fs = require('fs');
const path = require('path');
const { python } = require('../../app/electron/services/python-runtime');

const EXECUTAVEIS_DO_CHROMIUM = [path.join('chrome-win64', 'chrome.exe'), path.join('chrome-win', 'chrome.exe')];

function chromiumEmbutido(recursos) {
  const pasta = path.join(recursos, 'browsers');
  if (!fs.existsSync(pasta)) return null;
  return fs.readdirSync(pasta)
    .filter((nome) => /^chromium-\d+$/.test(nome))
    .flatMap((nome) => EXECUTAVEIS_DO_CHROMIUM.map((executavel) => path.join(pasta, nome, executavel)))
    .find((arquivo) => fs.existsSync(arquivo)) ?? null;
}

function itensQueFaltamNoPacote(pasta) {
  const recursos = path.resolve(pasta);
  const faltam = [];
  if (!path.isAbsolute(python({ platform: 'win32', roots: [recursos] }))) faltam.push('python/python.exe');
  if (!chromiumEmbutido(recursos)) faltam.push('browsers/chromium-<revisão>/chrome-win64/chrome.exe');
  return faltam;
}

function conferirPacoteWindows(recursos) {
  const faltam = itensQueFaltamNoPacote(recursos);
  if (faltam.length) throw new Error(`O pacote do Windows em ${recursos} saiu sem: ${faltam.join(', ')}`);
}

module.exports = { itensQueFaltamNoPacote, conferirPacoteWindows };
