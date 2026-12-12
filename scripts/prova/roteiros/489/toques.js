'use strict';

const path = require('path');
const { execFile } = require('child_process');

const SEGURAR_EM_MS = 5000;
const ESPERA_DA_CAMERA_EM_MS = 3000;

const ROTAS = {
  'com.burbn.instagram': {
    processo: 'Instagram',
    passos: [
      { gesto: ['swipe', '20', '1100', '1100', '1100', '300'], esperar: ESPERA_DA_CAMERA_EM_MS },
      { gesto: ['swipe', '621', '1868', '621', '1868', String(SEGURAR_EM_MS)], esperar: 1000 },
    ],
  },
  'net.whatsapp.WhatsApp': {
    processo: 'WhatsApp',
    passos: [
      { gesto: ['tap', '1000', '128'], esperar: ESPERA_DA_CAMERA_EM_MS },
      { gesto: ['swipe', '621', '1868', '621', '1868', String(SEGURAR_EM_MS)], esperar: 1000 },
    ],
  },
};

function ambienteDoIphoneSh(casa, ambiente = process.env) {
  return {
    ...ambiente,
    IPHONE_AUTO_VENV: path.join(casa, '.local', 'share', 'iphone-auto', 'venv'),
    IPHONE_SSH_HOST: '127.0.0.1',
    IPHONE_SSH_IDENTITY: path.join(casa, '.ssh', 'id_ed25519'),
    IPHONE_SSH_KNOWN_HOSTS: path.join(casa, '.ssh', 'known_hosts_iphone'),
  };
}

function criarToque(raiz, casa) {
  const script = path.join(raiz, 'iphone', 'automacao-de-prova', 'iphone.sh');
  const env = ambienteDoIphoneSh(casa);
  return argumentos => new Promise((resolve, reject) => {
    execFile('/bin/bash', [script, ...argumentos], { env, timeout: 30000 }, (erro, saida, falha) => {
      if (erro) reject(new Error(`iphone.sh ${argumentos.join(' ')}: ${String(falha || erro.message).trim()}`));
      else resolve(saida);
    });
  });
}

async function percorrer(rota, tocar, esperar) {
  for (const passo of rota.passos) {
    await tocar(passo.gesto);
    await esperar(passo.esperar);
  }
}

module.exports = { ROTAS, SEGURAR_EM_MS, ambienteDoIphoneSh, criarToque, percorrer };
