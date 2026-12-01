const fs = require('fs');
const path = require('path');

function hasUpdateConfig(resourcesPath = process.resourcesPath) {
  try {
    return !!resourcesPath && fs.existsSync(path.join(resourcesPath, 'app-update.yml'));
  } catch (_) {
    return false;
  }
}

function edgeTtsBinary(platform, python) {
  if (platform === 'darwin' || platform === 'win32') return `"${python()}" -m edge_tts`;
  return 'edge-tts';
}

const MAC_CAM_SPOOF_KILL_PATTERN = '^/.*/Contents/MacOS/(Google Chrome|Chromium)[^/]* (.* )?--use-file-for-fake-video-capture=[^=]*/nova_webcam_hijack/';

module.exports = { hasUpdateConfig, edgeTtsBinary, MAC_CAM_SPOOF_KILL_PATTERN };
