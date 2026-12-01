'use strict';

const fs = require('fs');
const path = require('path');

const OBRIGATORIOS = {
  windows: [
    'bin/ffmpeg.exe',
    'bin/yt-dlp.exe',
    'bin/adb.exe',
    'cloudflared.exe',
    'nova-cam-spoofer.apk',
  ],
  mac: [
    'ios-tools/bin/iproxy',
    'ios-tools/bin/idevice_id',
    'ios-tools/bin/ideviceinfo',
    'ios-tools/bin/ideviceinstaller',
    'bin/ffmpeg',
    'bin/yt-dlp',
    'bin/cloudflared',
    'nova-cam-spoofer.apk',
  ],
};

function itensQueFaltam(pasta, plataforma) {
  const esperados = OBRIGATORIOS[plataforma];
  if (!esperados) throw new Error(`Plataforma desconhecida: ${plataforma}`);
  return esperados.filter((item) => !fs.existsSync(path.join(pasta, ...item.split('/'))));
}

function copiarInsumos(origem, destino) {
  fs.rmSync(destino, { recursive: true, force: true });
  fs.mkdirSync(destino, { recursive: true });
  fs.cpSync(origem, destino, { recursive: true });
}

module.exports = { OBRIGATORIOS, itensQueFaltam, copiarInsumos };
