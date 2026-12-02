'use strict';

const LINHA_DO_EXIF = /^([^=]+)=(.*)$/;
const COMANDO_DO_FFPROBE = ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames,r_frame_rate,width,height:format=duration', '-of', 'default=nw=1'];

function lerExif(texto) {
  const campos = new Map();
  for (const linha of String(texto).split('\n')) {
    const achado = LINHA_DO_EXIF.exec(linha);
    if (achado) campos.set(achado[1], achado[2]);
  }
  return campos;
}

function lerFfprobe(texto) {
  const pares = String(texto).split('\n').map(linha => linha.split('=')).filter(par => par.length === 2);
  const valores = Object.fromEntries(pares);
  const quadros = Number(valores.nb_read_frames);
  const duracao = Number(valores.duration);
  const medido = quadros > 0 && duracao > 0;
  return { quadros: medido ? quadros : 0, duracao: medido ? duracao : 0, quadrosPorSegundo: medido ? quadros / duracao : 0 };
}

function lerResultadoDoSafari(texto) {
  const linhas = String(texto).split('\n').filter(linha => linha.trim());
  if (!linhas.length) return null;
  try {
    return JSON.parse(linhas.at(-1));
  } catch {
    return null;
  }
}

function lerEstado(texto) {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

module.exports = { COMANDO_DO_FFPROBE, lerEstado, lerExif, lerFfprobe, lerResultadoDoSafari };
