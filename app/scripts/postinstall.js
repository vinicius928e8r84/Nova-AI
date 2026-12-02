const { spawnSync } = require('child_process');
const path = require('path');
const raiz = path.join(__dirname, '..');
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const r = spawnSync(npx, ['electron-builder', 'install-app-deps'], { cwd: raiz, stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(r.status ?? 1);
