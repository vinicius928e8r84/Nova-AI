const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { execFileSync } = require('child_process');
const toolPaths = require('../../app/electron/services/tool-paths');

const SERVICE = path.resolve(process.argv[2] || path.join(__dirname, '../../app/electron/services/kling-video-service.js'));
const FFMPEG = process.env.NOVA_FFMPEG || toolPaths.ffmpeg();
const LIMITE_DO_FFMPEG = 30000;

test('motor local do Kling: ffmpeg do pacote, pasta de saída e vídeo válido', { timeout: 120000 }, async () => {
  assert.ok(FFMPEG, 'ffmpeg não encontrado: ponha no PATH ou aponte NOVA_FFMPEG');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'kling-motor-'));
  const resources = path.join(base, 'resources');
  const empacotado = path.join(resources, 'bin', toolPaths.exe('ffmpeg'));
  fs.mkdirSync(path.dirname(empacotado), { recursive: true });
  fs.symlinkSync(FFMPEG, empacotado);
  const resourcesOriginal = process.resourcesPath;
  process.resourcesPath = resources;
  try {
    const KlingVideoService = require(SERVICE);
    const svc = new KlingVideoService({ getPath: () => base });
    assert.equal(svc._resolveFfmpegPath(), empacotado);
    assert.ok(svc._getExportDir().includes(path.join('youtube_auto', 'exports')));

    const saida = path.join(base, 'saida');
    fs.mkdirSync(saida);
    svc._getExportDir = () => saida;
    const imagem = path.join(base, 'imagem.png');
    execFileSync(FFMPEG, ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x400:duration=1', '-frames:v', '1', imagem], { stdio: 'ignore', timeout: LIMITE_DO_FFMPEG });

    const r = await svc.convertPictureToVideo({ imagePath: imagem, prompt: 'teste', duration: 3, aspectRatio: '9:16', motionPreset: 'zoom', apiKey: '', onProgress: () => {} });
    assert.equal(r.success, true);
    assert.ok(fs.existsSync(r.videoPath));
    assert.ok(r.sizeBytes > 0);
    assert.equal(path.dirname(r.videoPath), saida);
    execFileSync(FFMPEG, ['-i', r.videoPath, '-f', 'null', '-'], { stdio: 'ignore', timeout: LIMITE_DO_FFMPEG });
  } finally {
    if (resourcesOriginal === undefined) delete process.resourcesPath; else process.resourcesPath = resourcesOriginal;
    fs.rmSync(base, { recursive: true, force: true });
  }
});
