const path = require('path');
const { app } = require('electron');
const RtmpServerService = require('./services/rtmp-server');
const { extraShutdownTasks, runShutdownTasks, guardBeforeQuit } = require('./services/nova-desktop-parity');
const { encerrarPalavraDeAtivacao } = require('./main.sistema');
const { estado } = require('./main.estado');

function pararOServidorLocal() {
  if (!estado.servidor) return;
  estado.servidor.close();
  estado.servidor = null;
}

function pararOAcessoRemoto(pendentes) {
  if (!estado.acessoRemoto) return;
  pendentes.push(estado.acessoRemoto.stop());
  estado.acessoRemoto = null;
}

function pararOWhatsApp(pendentes) {
  if (!estado.whatsapp) return;
  pendentes.push(estado.whatsapp.shutdown());
  estado.whatsapp = null;
}

function registrarRejeicoes(resultados) {
  for (const resultado of resultados) {
    if (resultado.status === 'rejected') console.error('[Shutdown]', resultado.reason);
  }
}

function pararServicosDaJanela() {
  const pendentes = [];
  pararOServidorLocal();
  pararOAcessoRemoto(pendentes);
  encerrarPalavraDeAtivacao();
  pararOWhatsApp(pendentes);
  return Promise.allSettled(pendentes).then(registrarRejeicoes);
}

const tarefasExtras = () => extraShutdownTasks({
  app,
  getIosBridge: () => require('./services/ios-bridge'),
  rtmp: RtmpServerService,
  getTelegram: () => estado.telegram,
});

const encerrarServicos = () => runShutdownTasks([pararServicosDaJanela, ...tarefasExtras()]);

async function encerrarServicosAguardando() {
  await encerrarServicos();
}

const sairDoApp = () => app.quit();

function criarLimpezaDeProcessos(nova) {
  if (process.platform === 'win32') return nova.createWindowsProcessCleanup();
  return nova.createProcessCleanup(path.join(process.resourcesPath, '..', 'Frameworks') + path.sep);
}

function ligarEncerramentoGerenciado() {
  const nova = require('./services/nova-shutdown');
  estado.desligando = nova.registerShutdown(app, encerrarServicosAguardando, criarLimpezaDeProcessos(nova));
  if (process.platform !== 'darwin') return;
  process.on('SIGTERM', sairDoApp);
  process.on('SIGINT', sairDoApp);
}

function ligarEncerramento() {
  if (process.platform === 'darwin' || process.platform === 'win32') ligarEncerramentoGerenciado();
  else guardBeforeQuit(app, encerrarServicos);
}

module.exports = { ligarEncerramento };
