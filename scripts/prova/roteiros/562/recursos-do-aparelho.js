'use strict';

const fs = require('fs');
const path = require('path');

const FERRAMENTAS_OBRIGATORIAS = ['iproxy', 'idevice_id', 'ideviceinfo'];
const FERRAMENTAS_OPCIONAIS = ['ideviceinstaller'];
const PASTAS_DO_MAC = ['/opt/homebrew/bin', '/usr/local/bin'];

const executavel = (arquivo) => {
  try { fs.accessSync(arquivo, fs.constants.X_OK); return true; } catch { return false; }
};

const acharEm = (nome, pastas) => pastas.map((pasta) => path.join(pasta, nome)).find(executavel) || null;

function ferramentasAchadas(pastas) {
  const achadas = {};
  const faltam = [];
  for (const nome of FERRAMENTAS_OBRIGATORIAS) {
    const achada = acharEm(nome, pastas);
    if (achada) achadas[nome] = achada; else faltam.push(nome);
  }
  for (const nome of FERRAMENTAS_OPCIONAIS) {
    const achada = acharEm(nome, pastas);
    if (achada) achadas[nome] = achada;
  }
  return { achadas, faltam };
}

const pacoteDoEletronNoMac = (binarioDoEletron) => path.resolve(path.dirname(binarioDoEletron), '..', '..');

function eletronComAsFerramentasDoMac({ binarioDoEletron, destino, pastas = PASTAS_DO_MAC }) {
  const { achadas, faltam } = ferramentasAchadas(pastas);
  if (faltam.length) throw new Error(`faltam no Mac de prova as ferramentas do iPhone por USB: ${faltam.join(', ')} (procurei em ${pastas.join(', ')}); instale com brew install libimobiledevice`);
  const pacote = pacoteDoEletronNoMac(binarioDoEletron);
  const copia = path.join(destino, path.basename(pacote));
  fs.rmSync(destino, { recursive: true, force: true });
  fs.mkdirSync(destino, { recursive: true });
  fs.cpSync(pacote, copia, { recursive: true, verbatimSymlinks: true });
  const ferramentas = path.join(copia, 'Contents', 'Resources', 'ios-tools', 'bin');
  fs.mkdirSync(ferramentas, { recursive: true });
  for (const [nome, origem] of Object.entries(achadas)) fs.symlinkSync(origem, path.join(ferramentas, nome));
  return path.join(copia, path.relative(pacote, binarioDoEletron));
}

module.exports = { FERRAMENTAS_OBRIGATORIAS, PASTAS_DO_MAC, eletronComAsFerramentasDoMac };
