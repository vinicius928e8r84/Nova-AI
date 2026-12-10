const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { hasUpdateConfig, edgeTtsBinary } = require('../electron/services/paridade-utils');

test('hasUpdateConfig: sem app-update.yml devolve false e com ele true', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-upd-'));
  assert.strictEqual(hasUpdateConfig(dir), false);
  assert.strictEqual(hasUpdateConfig(undefined), false);
  fs.writeFileSync(path.join(dir, 'app-update.yml'), 'provider: generic\n');
  assert.strictEqual(hasUpdateConfig(dir), true);
});

test('edgeTtsBinary: Mac e Windows por python -m com o python resolvido', () => {
  assert.strictEqual(edgeTtsBinary('darwin', () => '/py/python3'), '"/py/python3" -m edge_tts');
  assert.strictEqual(edgeTtsBinary('win32', () => 'python'), '"python" -m edge_tts');
  assert.strictEqual(edgeTtsBinary('linux', () => ''), 'edge-tts');
});

const soEmPosix = { skip: process.platform === 'win32' };

test('main.atualizador.js: atualizador sem ramo por sistema e sem linha em branco dupla na configuração', () => {
  const fonte = fs.readFileSync(path.join(__dirname, '../electron/main.atualizador.js'), 'utf8');
  assert.ok(!fonte.includes('process.platform'));
  for (const canal of ['check-for-update', 'download-update', 'install-update']) {
    assert.ok(fonte.indexOf(`ipcMain.handle('${canal}'`) > 0, canal);
  }
  const chamadaDaAbertura = fonte.indexOf('autoUpdater.checkForUpdates().catch');
  assert.ok(chamadaDaAbertura > 0);
  assert.strictEqual(fonte.lastIndexOf('autoUpdater.checkForUpdates().catch'), chamadaDaAbertura);
  const inicioDaAbertura = fonte.lastIndexOf('function buscarAtualizacaoSeHouverFeed', chamadaDaAbertura);
  const fimDaAbertura = fonte.indexOf('\n}', chamadaDaAbertura);
  assert.ok(inicioDaAbertura > 0 && fimDaAbertura > chamadaDaAbertura);
  assert.ok(!fonte.slice(inicioDaAbertura, fimDaAbertura).includes('process.platform'));
  const marca = fonte.indexOf('autoUpdater.autoInstallOnAppQuit');
  assert.ok(!fonte.slice(marca, marca + 200).includes('\n\n\n'));
});

test('pkill do CAM spoof no Mac: so mata o Chrome com o Y4M do nova_webcam_hijack (só Mac e Linux: o Windows não tem pkill nem executa o binário .app)', soEmPosix, () => {
  const { spawn, spawnSync } = require('child_process');
  const { MAC_CAM_SPOOF_KILL_PATTERN } = require('../electron/services/paridade-utils');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-cam-'));
  const mk = (rel) => {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.symlinkSync(process.execPath, f);
    return f;
  };
  const IDLE = 'setTimeout(()=>{},60000)';
  const hijack = '/var/folders/x/T/nova_webcam_hijack';
  const chrome = mk('Google Chrome.app/Contents/MacOS/Google Chrome');
  const outro = mk('Outro/Chromium.app/Contents/MacOS/Chromium');
  const kids = [
    spawn(chrome, ['-e', IDLE, '--', `--use-file-for-fake-video-capture=${hijack}/fake_cam.y4m`, '--no-first-run'], { stdio: 'ignore' }),
  ];
  const vivos = [
    spawn(outro, ['-e', IDLE, '--', '--user-data-dir=/x/pessoal'], { stdio: 'ignore' }),
    spawn(chrome, ['-e', IDLE, '--', `--use-file-for-fake-video-capture=/x/nova_webcam_hijack_outro/a.y4m`], { stdio: 'ignore' }),
    spawn(chrome, ['-e', IDLE, '--', `--user-data-dir=${hijack}/chrome_profile`], { stdio: 'ignore' }),
    spawn('bash', ['-c', 'sleep 60; : $0', `--use-file-for-fake-video-capture=${hijack}/fake_cam.y4m`], { stdio: 'ignore' }),
    spawn(process.execPath, ['-e', IDLE, '--', `--use-file-for-fake-video-capture=${hijack}/fake_cam.y4m`], { stdio: 'ignore' }),
  ];
  return new Promise(r => setTimeout(r, 400)).then(() => {
    spawnSync('pkill', ['-f', '--', MAC_CAM_SPOOF_KILL_PATTERN]);
    return new Promise(r => setTimeout(r, 400));
  }).then(() => {
    kids.forEach(k => assert.strictEqual(k.signalCode, 'SIGTERM', 'deveria morrer'));
    vivos.forEach(k => assert.strictEqual(k.signalCode, null, 'nao deveria morrer'));
  }).finally(() => [...kids, ...vivos].forEach(k => { try { k.kill('SIGKILL'); } catch (e) {} }));
});
