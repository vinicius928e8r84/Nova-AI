'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const LARGURA = 1080;
const ALTURA = 1920;
const FRACAO_DO_PRIMEIRO_PLANO = 0.75;
const TAMANHO_DO_FIM_DA_SAIDA = 400;
const FILTROS_DE_ROTACAO = new Map([[90, 'transpose=1,'], [180, 'transpose=1,transpose=1,'], [270, 'transpose=2,']]);

function filtroDeVideo(rotacao) {
  const girar = FILTROS_DE_ROTACAO.get(rotacao) || '';
  const larguraDoPrimeiroPlano = Math.floor(LARGURA * FRACAO_DO_PRIMEIRO_PLANO);
  const alturaDoPrimeiroPlano = Math.floor(ALTURA * FRACAO_DO_PRIMEIRO_PLANO);
  const cadeia = `${girar}setpts='(RTCTIME - RTCSTART) / (TB * 1000000)',split[original][copy];[copy]scale=${LARGURA}:${ALTURA}:flags=lanczos:force_original_aspect_ratio=increase,crop=${LARGURA}:${ALTURA},boxblur=20:20[blurred];[original]scale=${larguraDoPrimeiroPlano}:${alturaDoPrimeiroPlano}:flags=lanczos:force_original_aspect_ratio=increase,crop=${larguraDoPrimeiroPlano}:${alturaDoPrimeiroPlano},eq=brightness=0.15:contrast=1.1[fg];[blurred][fg]overlay=(W-w)/2:(H-h)/2,unsharp=5:5:1.0:5:5:0.0`;
  return `${cadeia},format=yuv420p`;
}

function argumentosDoFfmpeg(entrada, saida, rotacao) {
  return [
    '-y',
    '-i', entrada,
    '-f', 'yuv4mpegpipe',
    '-c:v', 'rawvideo',
    '-pix_fmt', 'yuv420p',
    '-crf', '0',
    '-b:v', '20000k',
    '-minrate', '12000k',
    '-maxrate', '20000k',
    '-bufsize', '20000k',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-r', '29.97',
    '-vf', filtroDeVideo(rotacao),
    '-sws_flags', 'lanczos',
    '-map_metadata', '-1',
    '-fflags', '+bitexact',
    '-flags:v', '+bitexact',
    '-metadata', 'creation_time="now"',
    saida,
  ];
}

function gerarY4M(servico, entrada, rotacao) {
  return new Promise((resolve, reject) => {
    const args = argumentosDoFfmpeg(entrada, servico.y4mPath, rotacao);
    console.info('[GlobalSpoof] FFmpeg Y4M args:', args.join(' '));
    servico.ffmpegProcess = spawn(servico.ffmpegPath, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    servico.ffmpegProcess.stderr.on('data', (pedaco) => { stderr += pedaco.toString(); });
    servico.ffmpegProcess.on('close', (codigo) => {
      servico.ffmpegProcess = null;
      if (codigo !== 0) {
        reject(new Error(`FFmpeg exited ${codigo}: ${stderr.slice(-TAMANHO_DO_FIM_DA_SAIDA)}`));
        return;
      }
      console.info(`[GlobalSpoof] Y4M generated: ${servico.y4mPath}`);
      resolve();
    });
    servico.ffmpegProcess.on('error', (erro) => {
      servico.ffmpegProcess = null;
      reject(new Error(`FFmpeg spawn error: ${erro.message}`));
    });
  });
}

async function converterClipe(servico, buffer, rotacao, camera) {
  if (!buffer) return { success: false, error: 'No media buffer received from canvas.' };
  const webmPath = path.join(servico.tempDir, 'temp_canvas.webm');
  console.info(`[GlobalSpoof] Saving canvas clip to: ${webmPath}`);
  try {
    fs.writeFileSync(webmPath, Buffer.from(buffer));
  } catch (erro) {
    return { success: false, error: `Failed to save clip: ${erro.message}` };
  }
  console.info(`[GlobalSpoof] Converting clip to Y4M: ${camera.largura}x${camera.altura}`);
  try {
    await servico._generateY4M(webmPath, rotacao, `${camera.largura},${camera.altura}`);
  } catch (erro) {
    return { success: false, error: `FFmpeg conversion failed: ${erro.message}` };
  }
  return null;
}

module.exports = { gerarY4M, converterClipe };
