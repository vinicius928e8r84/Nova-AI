const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { execFileSync, spawnSync } = require('child_process');
const toolPaths = require('../../app/electron/services/tool-paths');

const SERVICE = path.resolve(process.argv[2] || path.join(__dirname, '../../app/electron/services/kling-video-service.js'));
const FFMPEG = process.env.NOVA_FFMPEG || toolPaths.ffmpeg();
const LIMITE_DO_FFMPEG = 120000;
const PRESETS = ['zoom', 'pan_right', 'pan_left', 'zoom_out', 'orbit'];
const LIMITE_DO_PSNR = 40;

const rodarFfmpeg = (args) => execFileSync(FFMPEG, ['-y', ...args], { stdio: 'ignore', timeout: LIMITE_DO_FFMPEG });

function psnrEntre(a, b) {
  const r = spawnSync(FFMPEG, ['-i', a, '-i', b, '-filter_complex', 'psnr', '-f', 'null', '-'], { encoding: 'utf8', timeout: LIMITE_DO_FFMPEG });
  const m = (r.stderr || '').match(/average:([0-9.inf]+)/);
  return m ? parseFloat(m[1]) : Infinity;
}

function criarImagens(pasta) {
  const imagem = (nome, tamanho, extras) => {
    const saida = path.join(pasta, nome);
    rodarFfmpeg(['-f', 'lavfi', '-i', `testsrc2=size=${tamanho}:duration=1`, '-frames:v', '1', ...extras, saida]);
    return saida;
  };
  const imagens = {
    'jpg-retrato': imagem('foto.jpg', '3024x4032', ['-q:v', '2']),
    'png-paisagem': imagem('img.png', '4000x3000', []),
    'jpg-pequeno': imagem('peq.jpg', '800x600', ['-q:v', '2']),
    'jpg-12mp': imagem('12mp.jpg', '4032x3024', ['-q:v', '3']),
  };
  const webp = path.join(pasta, 'img.webp');
  const convertido = spawnSync('sips', ['-s', 'format', 'webp', imagens['png-paisagem'], '--out', webp], { stdio: 'ignore', timeout: LIMITE_DO_FFMPEG });
  if (convertido.status === 0) imagens.webp = webp;
  return imagens;
}

test('motor local do Kling: todo preset move a imagem entre 1 s e 8 s', { timeout: 600000 }, async () => {
  assert.ok(FFMPEG, 'ffmpeg não encontrado: ponha no PATH ou aponte NOVA_FFMPEG');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'kling-movimento-'));
  try {
    const KlingVideoService = require(SERVICE);
    const svc = new KlingVideoService({ getPath: () => base });
    svc.ffmpegPath = FFMPEG;
    svc._getExportDir = () => base;
    const imagens = criarImagens(base);
    const parados = [];
    for (const preset of PRESETS) {
      for (const [rotulo, imagePath] of Object.entries(imagens)) {
        const r = await svc.convertPictureToVideo({ imagePath, prompt: 't', duration: 10, aspectRatio: '9:16', motionPreset: preset, apiKey: '', onProgress: () => {} });
        rodarFfmpeg(['-i', r.videoPath, '-ss', '1', '-frames:v', '1', path.join(base, 'f1.png')]);
        rodarFfmpeg(['-i', r.videoPath, '-ss', '8', '-frames:v', '1', path.join(base, 'f8.png')]);
        const psnr = psnrEntre(path.join(base, 'f1.png'), path.join(base, 'f8.png'));
        if (psnr >= LIMITE_DO_PSNR) parados.push(`${preset} ${rotulo} PSNR=${psnr}`);
        fs.rmSync(r.videoPath, { force: true });
      }
    }
    assert.deepEqual(parados, []);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
