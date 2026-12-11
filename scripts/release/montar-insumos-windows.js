'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { itensQueFaltam } = require('./insumos');

const ITENS_DA_INSTALACAO = ['bin', 'platform-tools', 'scrcpy', 'cloudflared.exe', 'nova-cam-spoofer.apk'];

const PASTAS_DA_INSTALACAO = ['Nova AI', 'Encenario'];

function programasDoUsuario() {
  return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs');
}

function instalacaoPadrao({ programas = programasDoUsuario(), existe = fs.existsSync } = {}) {
  const pastas = PASTAS_DA_INSTALACAO.map((nome) => path.join(programas, nome));
  return pastas.find((pasta) => existe(pasta)) || pastas[0];
}

function montarInsumosDoWindows({ instalacao = instalacaoPadrao(), destino }) {
  if (!destino) throw new Error('Uso: node scripts/release/montar-insumos-windows.js <pasta-de-destino> [instalação]');
  const recursos = path.join(instalacao, 'resources');
  const ausentes = ITENS_DA_INSTALACAO.filter((item) => !fs.existsSync(path.join(recursos, item)));
  if (ausentes.length) throw new Error(`A instalação em ${instalacao} não tem: ${ausentes.join(', ')}`);
  fs.rmSync(destino, { recursive: true, force: true });
  fs.mkdirSync(destino, { recursive: true });
  ITENS_DA_INSTALACAO.forEach((item) => fs.cpSync(path.join(recursos, item), path.join(destino, item), { recursive: true }));
  const faltam = itensQueFaltam(destino, 'windows');
  if (faltam.length) throw new Error(`Insumos incompletos depois de copiar: ${faltam.join(', ')}`);
  return ITENS_DA_INSTALACAO;
}

if (require.main === module) {
  try {
    const [destino, instalacao] = process.argv.slice(2);
    console.log(`Copiado para ${destino}: ${montarInsumosDoWindows({ destino, instalacao }).join(', ')}`);
  } catch (erro) {
    console.error(erro.message);
    process.exit(1);
  }
}

module.exports = { montarInsumosDoWindows, instalacaoPadrao, ITENS_DA_INSTALACAO };
