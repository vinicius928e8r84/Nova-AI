'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const VERSAO_DO_FFMPEG = 'b6.1.1';
const FFMPEG = {
  windows: { arquivo: 'ffmpeg-win32-x64.gz', sha256: '8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77', destino: path.join('bin', 'ffmpeg.exe') },
  mac: { arquivo: 'ffmpeg-darwin-arm64.gz', sha256: '8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa', destino: path.join('bin', 'ffmpeg') },
};
const MODO_EXECUTAVEL = 0o755;

const enderecoDoFfmpeg = (arquivo) => `https://github.com/eugeneware/ffmpeg-static/releases/download/${VERSAO_DO_FFMPEG}/${arquivo}`;

async function baixarBytes(endereco) {
  const resposta = await fetch(endereco);
  if (!resposta.ok) throw new Error(`${endereco} respondeu ${resposta.status}`);
  return Buffer.from(await resposta.arrayBuffer());
}

async function montarInsumosDaNuvem({ plataforma, destino, baixar = baixarBytes }) {
  const ffmpeg = FFMPEG[plataforma];
  if (!ffmpeg || !destino) throw new Error('Uso: node scripts/release/montar-insumos-da-nuvem.js <windows|mac> <pasta resources>');
  const compactado = await baixar(enderecoDoFfmpeg(ffmpeg.arquivo));
  const soma = crypto.createHash('sha256').update(compactado).digest('hex');
  if (soma !== ffmpeg.sha256) throw new Error(`O ffmpeg baixado tem SHA-256 ${soma} e o esperado é ${ffmpeg.sha256}. Nada foi montado.`);
  const arquivo = path.join(destino, ffmpeg.destino);
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, zlib.gunzipSync(compactado), { mode: MODO_EXECUTAVEL });
  return [ffmpeg.destino];
}

if (require.main === module) {
  const [plataforma, destino] = process.argv.slice(2);
  montarInsumosDaNuvem({ plataforma, destino })
    .then((itens) => console.log(`Insumos em ${destino}: ${itens.join(', ')}`))
    .catch((erro) => {
      console.error(erro.message);
      process.exit(1);
    });
}

module.exports = { montarInsumosDaNuvem, FFMPEG };
