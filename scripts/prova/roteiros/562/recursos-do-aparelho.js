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

const procurarTodas = (nomes, pastas) => nomes.map((nome) => [nome, acharEm(nome, pastas)]);

function ferramentasAchadas(pastas) {
  const obrigatorias = procurarTodas(FERRAMENTAS_OBRIGATORIAS, pastas);
  const opcionais = procurarTodas(FERRAMENTAS_OPCIONAIS, pastas);
  const achadas = Object.fromEntries([...obrigatorias, ...opcionais].filter(([, achada]) => achada));
  const faltam = obrigatorias.filter(([, achada]) => !achada).map(([nome]) => nome);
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
