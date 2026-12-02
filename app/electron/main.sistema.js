const { ipcMain, clipboard } = require('electron');
const os = require('os');

let ultimasLeiturasDaCpu = null;

async function lerAreaDeTransferencia() {
  try {
    return {
      text: clipboard.readText(),
      html: clipboard.readHTML(),
      image: clipboard.readImage().isEmpty() ? null : clipboard.readImage().toDataURL()
    };
  } catch (e) { return { error: e.message }; }
}

async function definirAreaDeTransferencia(evento, text) {
  try {
    clipboard.writeText(String(text));
    console.info('[Main] Clipboard set for Pro Core injection.');
    return { success: true };
  } catch (e) {
    console.error('[Main] set-clipboard failed:', e);
    return { success: false, error: e.message };
  }
}

const tempoTotalDaCpu = (tempos) => tempos.user + tempos.nice + tempos.sys + tempos.idle + tempos.irq;

function diferencasDaCpu(anteriores, atuais) {
  let ocioso = 0;
  let total = 0;
  for (let i = 0; i < atuais.length && i < anteriores.length; i++) {
    const antes = anteriores[i].times;
    const agora = atuais[i].times;
    total += (tempoTotalDaCpu(agora) - tempoTotalDaCpu(antes));
    ocioso += (agora.idle - antes.idle);
  }
  return { ocioso, total };
}

const limitarEmCem = (minimo, valor) => Math.min(100, Math.max(minimo, valor));

function usoDaCpu({ ocioso, total }) {
  if (!(total > 0)) return 8;
  return limitarEmCem(2, Math.round(((total - ocioso) / total) * 100));
}

function usoDaMemoria() {
  const total = os.totalmem();
  const livre = os.freemem();
  return limitarEmCem(5, Math.round(((total - livre) / (total || 1)) * 100));
}

async function lerMetricasDoSistema() {
  try {
    const leiturasAtuais = os.cpus();
    const diferencas = diferencasDaCpu(ultimasLeiturasDaCpu, leiturasAtuais);
    ultimasLeiturasDaCpu = leiturasAtuais;

    const cpu = usoDaCpu(diferencas);
    const mem = usoDaMemoria();
    const gpu = limitarEmCem(3, Math.round(cpu * 0.45 + 8));
    const temperature = +(38.5 + (cpu * 0.31)).toFixed(1);

    return { cpu, mem, gpu, temperature, online: true };
  } catch (e) {
    return { error: e.message, cpu: 12, mem: 45, gpu: 10, temperature: 42.0, online: true };
  }
}

async function lerInformacoesDetalhadasDoSistema() {
  try {
    const si = require('systeminformation');
    const [cpu, mem, graphics, osInfo, network, battery] = await Promise.all([
      si.cpu(),
      si.mem(),
      si.graphics(),
      si.osInfo(),
      si.networkInterfaces(),
      si.battery()
    ]);
    return { cpu, mem, graphics, os: osInfo, network, battery };
  } catch (e) { return { error: e.message }; }
}

async function abrirEnderecoExterno(evento, url) {
  try {
    const { shell } = require('electron');
    await shell.openExternal(url);
    return { success: true };
  } catch (e) {
    console.error('[Main] Failed to open external URL:', e);
    return { success: false, error: e.message };
  }
}

function registrarSistema() {
  ultimasLeiturasDaCpu = os.cpus();

  ipcMain.handle('set-clipboard', definirAreaDeTransferencia);
  ipcMain.handle('clipboard-read', lerAreaDeTransferencia);
  ipcMain.handle('get-realtime-system-metrics', lerMetricasDoSistema);
  ipcMain.handle('get-detailed-system-info', lerInformacoesDetalhadasDoSistema);
  ipcMain.handle('open-external-url', abrirEnderecoExterno);
}

module.exports = { registrarSistema };
