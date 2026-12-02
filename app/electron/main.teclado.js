const { ipcMain } = require('electron');
const { exec } = require('child_process');
const macNative = require('./services/mac-native');

const TECLAS_DO_SENDKEYS = {
  'enter': '{ENTER}',
  'tab': '{TAB}',
  'escape': '{ESC}',
  'backspace': '{BACKSPACE}',
  'delete': '{DELETE}',
  'up': '{UP}',
  'down': '{DOWN}',
  'left': '{LEFT}',
  'right': '{RIGHT}',
  'home': '{HOME}',
  'end': '{END}',
  'pageup': '{PGUP}',
  'pagedown': '{PGDN}',
  'f1': '{F1}', 'f2': '{F2}', 'f3': '{F3}', 'f4': '{F4}',
  'f5': '{F5}', 'f6': '{F6}', 'f7': '{F7}', 'f8': '{F8}',
  'f9': '{F9}', 'f10': '{F10}', 'f11': '{F11}', 'f12': '{F12}',
  'ctrl+a': '^a', 'ctrl+c': '^c', 'ctrl+v': '^v', 'ctrl+x': '^x',
  'ctrl+z': '^z', 'ctrl+s': '^s', 'ctrl+enter': '^{ENTER}',
  'alt+f4': '%{F4}', 'alt+tab': '%{TAB}'
};

const ESCAPES_DO_SENDKEYS = [
  [/\+/g, '{+}'], [/\^/g, '{^}'], [/%/g, '{%}'], [/~/g, '{~}'],
  [/\(/g, '{(}'], [/\)/g, '{)}'], [/\[/g, '{[}'], [/\]/g, '{]}'],
  [/\{/g, '{{}'], [/\}/g, '{}}']
];

const escaparParaSendKeys = (texto) => ESCAPES_DO_SENDKEYS.reduce((atual, [padrao, troca]) => atual.replace(padrao, troca), texto);

const comandoDeTecla = (tecla, comEspera) => (comEspera
  ? `Add-Type -AssemblyName System.Windows.Forms; Start-Sleep -Seconds 8; [System.Windows.Forms.SendKeys]::SendWait('${tecla}')`
  : `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${tecla}')`);

const comandoDeTexto = (texto, comEnter) => (comEnter
  ? ['', '          Add-Type -AssemblyName System.Windows.Forms;',
    `          [System.Windows.Forms.SendKeys]::SendWait('${texto}');`,
    '          Start-Sleep -Seconds 5;',
    "          [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')",
    '        '].join('\n')
  : `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${texto}')`);

function rodarPowerShell(comando, limite, resultado) {
  return new Promise((resolve) => {
    exec(`powershell -Command "${comando}"`, { timeout: limite }, (error) => {
      resolve(error ? { error: error.message } : resultado);
    });
  });
}

async function pelaBibliotecaDoMac(chamada) {
  try { return await chamada(); } catch (e) { return { success: false, error: e.message }; }
}

async function pressionarTecla(evento, { key }) {
  if (process.platform === 'darwin') return pelaBibliotecaDoMac(() => macNative.pressKey(key));
  try {
    const teclaEmMinuscula = key.toLowerCase();
    const tecla = TECLAS_DO_SENDKEYS[teclaEmMinuscula] || key;
    const comEspera = teclaEmMinuscula === 'enter';
    return rodarPowerShell(comandoDeTecla(tecla, comEspera), 30000, { success: true, key: tecla, delayed: comEspera });
  } catch (e) { return { error: e.message }; }
}

async function digitarTexto(evento, { text, pressEnter }) {
  if (process.platform === 'darwin') return pelaBibliotecaDoMac(() => macNative.typeText(text, pressEnter));
  try {
    const comando = comandoDeTexto(escaparParaSendKeys(text), pressEnter);
    return rodarPowerShell(comando, 20000, { success: true, typed: text, enterPressed: pressEnter });
  } catch (e) { return { error: e.message }; }
}

function registrarTeclado() {
  ipcMain.handle('keyboard-press', pressionarTecla);
  ipcMain.handle('keyboard-type', digitarTexto);
}

module.exports = { registrarTeclado };
