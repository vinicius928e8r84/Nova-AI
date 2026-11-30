'use strict';

const fs = require('fs');
const path = require('path');
const { acharOAndroid, conferir, esperar, executar, montarOServico, naoDeu, prepararOAmbiente, processosPorNome, terminar } = require('./comum');

const PACOTE_DO_APK = 'com.nova.camspoofer';
const RESTRICAO_DO_MIUI = /INSTALL_FAILED_USER_RESTRICTED|Install canceled by user|Install failed/i;
const BOTAO_DE_INSTALAR = /text="(?:Install|Instalar)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/;
const TENTATIVAS_DE_ACEITAR = 8;

const primeiraLinha = texto => String(texto).split(/\r?\n/).find(Boolean) || '';

async function baixarAsFerramentas(celular) {
  const antes = await celular.getStatus();
  conferir('numa pasta limpa o app diz que faltam adb e scrcpy', antes.needsSetup === true, `needsSetup ${antes.needsSetup}`);
  const resposta = await celular.ensureTools(false);
  conferir('o app baixa e instala adb e scrcpy sozinho', resposta.success === true, resposta.message || resposta.error);
  const adb = executar(celular.adbPath, ['version']);
  const scrcpy = executar(celular.scrcpyPath, ['--version']);
  conferir('o adb baixado executa', adb.codigo === 0, primeiraLinha(adb.saida));
  conferir('o scrcpy baixado executa', scrcpy.codigo === 0, primeiraLinha(scrcpy.saida));
  return resposta.success === true;
}

function tituloDaJanelaDoScrcpy(id) {
  const saida = executar('tasklist', ['/v', '/fo', 'csv', '/nh', '/fi', 'imagename eq scrcpy.exe']).saida;
  return saida.includes(`Nova Phone Control - [${id}]`);
}

async function espelharATela(celular, aparelho) {
  const iniciado = await celular.startStream(aparelho.id);
  await esperar(6000);
  const janela = tituloDaJanelaDoScrcpy(aparelho.id);
  const processos = processosPorNome('scrcpy.exe');
  conferir('o espelhamento do scrcpy abre pelo app', iniciado.success === true && processos.length > 0, `scrcpy pids ${processos.join(', ')}; janela com o título do Nova: ${janela}`);
  await celular.stopStream(aparelho.id);
  await esperar(2000);
  const depois = processosPorNome('scrcpy.exe');
  conferir('parar o espelhamento fecha o scrcpy', depois.length === 0, `${depois.length} scrcpy(s) depois de parar`);
}

const pacoteInstalado = (celular, id) => executar(celular.adbPath, ['-s', id, 'shell', 'pm', 'list', 'packages', PACOTE_DO_APK]).saida.includes(PACOTE_DO_APK);

function centroDoBotao(xml) {
  const achado = String(xml).match(BOTAO_DE_INSTALAR);
  if (!achado) return null;
  const [esquerda, topo, direita, base] = achado.slice(1).map(Number);
  return [Math.round((esquerda + direita) / 2), Math.round((topo + base) / 2)];
}

async function aceitarAInstalacaoNoAparelho(celular, id) {
  const adb = (...argumentos) => executar(celular.adbPath, ['-s', id, ...argumentos]);
  for (let tentativa = 0; tentativa < TENTATIVAS_DE_ACEITAR; tentativa++) {
    adb('shell', 'uiautomator', 'dump', '/sdcard/nova_ui.xml');
    const centro = centroDoBotao(adb('shell', 'cat', '/sdcard/nova_ui.xml').saida);
    if (centro) return adb('shell', 'input', 'tap', ...centro.map(String)).codigo === 0;
    await esperar(500);
  }
  return false;
}

async function instalarOApk(celular, aparelho) {
  const apk = process.env.NOVA_PROVA_APK;
  if (!apk || !fs.existsSync(apk)) return naoDeu('instalar um APK pelo app', 'sem o APK do Nova (NOVA_PROVA_APK)');
  fs.copyFileSync(apk, path.join(process.resourcesPath, 'nova-cam-spoofer.apk'));
  const jaEstava = pacoteInstalado(celular, aparelho.id);
  const instalacao = celular.installCamSpoofer(aparelho.id);
  const aceitou = await aceitarAInstalacaoNoAparelho(celular, aparelho.id);
  const resposta = await instalacao;
  executar(celular.adbPath, ['-s', aparelho.id, 'shell', 'rm', '-f', '/sdcard/nova_ui.xml']);
  const restricao = RESTRICAO_DO_MIUI.test(String(resposta.error));
  if (restricao) return naoDeu('instalar um APK pelo app', `o aparelho recusou a instalação por USB (ajuste "Depuração USB (configurações de segurança)" do MIUI): ${String(resposta.error).trim().slice(0, 160)}`);
  conferir('instalar um APK pelo app (android-install)', resposta.success === true && pacoteInstalado(celular, aparelho.id), `${resposta.message || resposta.error}; aviso "Install via USB" do MIUI aceito pelo roteiro: ${aceitou}`);
  if (!jaEstava) executar(celular.adbPath, ['-s', aparelho.id, 'uninstall', PACOTE_DO_APK]);
}

async function provarOAndroid() {
  prepararOAmbiente('android');
  const celular = montarOServico();
  if (!(await baixarAsFerramentas(celular))) return;
  const aparelho = await acharOAndroid(celular);
  if (!aparelho) return;
  await espelharATela(celular, aparelho);
  await instalarOApk(celular, aparelho);
}

terminar(provarOAndroid);
