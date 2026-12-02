'use strict';

const { acharOIphone, conferir, doApp, esperar, executar, montarOServico, naoDeu, portaEmUso, prepararOAmbiente, processosPorNome, terminar } = require('./comum');

const NOME_COM_VERSAO = /\(iOS \d+(\.\d+)+\)$/;
const PORTA_DO_TUNEL_DO_APP = 2222;
const FUSO_DO_IPHONE = /^[A-Za-z_]+\/[A-Za-z_]+/;

function encerrarOsNovos(antes) {
  const novos = processosPorNome('iproxy.exe').filter(pid => !antes.includes(pid));
  for (const pid of novos) executar('taskkill', ['/F', '/PID', String(pid)]);
  return novos;
}

async function provarOSsh(celular) {
  if (await portaEmUso(PORTA_DO_TUNEL_DO_APP)) return naoDeu('o ssh real do app executa um comando no iPhone', `a porta ${PORTA_DO_TUNEL_DO_APP} já está em uso por um túnel que não é do app, então o app não abre o dele; feche esse túnel e rode de novo`);
  const { garantirTunelDoAparelho } = doApp('iphone-setup/setup-ssh');
  const aberto = await garantirTunelDoAparelho();
  conferir('o app abre o túnel USB até o ssh do iPhone', aberto === true, `túnel aberto: ${aberto}`);
  if (!aberto) return;
  const sistema = await celular.iosSsh('uname -sm');
  conferir('o ssh real do app executa um comando no iPhone', sistema.ok && /Darwin/.test(sistema.stdout), sistema.ok ? sistema.stdout.trim() : sistema.error);
  const fuso = await celular.iosDeviceTimeZone();
  conferir('o app lê o fuso do iPhone pelo ssh', FUSO_DO_IPHONE.test(String(fuso)), String(fuso));
}

async function provarOIphone() {
  if (!prepararOAmbiente('iphone', { iphone: true })) return;
  const celular = montarOServico();
  const aparelho = await acharOIphone(celular);
  if (!aparelho) return naoDeu('iPhone', 'sem iPhone ligado por USB');
  conferir('o iPhone aparece com o nome e o (iOS versão) de sempre', NOME_COM_VERSAO.test(aparelho.name), aparelho.name);
  const antes = processosPorNome('iproxy.exe');
  try {
    await provarOSsh(celular);
  } finally {
    await esperar(300);
    console.log(`iproxy criados pela prova e encerrados: ${encerrarOsNovos(antes).length}`);
  }
}

terminar(provarOIphone);
