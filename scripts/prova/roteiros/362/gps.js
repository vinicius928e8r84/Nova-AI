'use strict';

const path = require('path');
const { acharOIphone, conferir, esperar, fotografarATela, montarOServico, pastaDaEvidencia, prepararOAmbiente, restaurarOFuso, terminar } = require('./comum');

const TOQUIO = { latitude: 35.6762, longitude: 139.6503 };
const ESPERA_DO_MAPAS_EM_MS = 7000;
const ESPERA_DO_RESET_EM_MS = 8000;
const APP_DE_MAPAS = 'com.apple.Maps';

async function mostrarNoMapas(celular, idDoAparelho, arquivo) {
  await celular.iosControlApp(idDoAparelho, APP_DE_MAPAS, 'open');
  await esperar(ESPERA_DO_MAPAS_EM_MS);
  return fotografarATela(arquivo);
}

async function provarOGps(celular, idDoAparelho, evidencia) {
  const antes = await celular.iosDeviceTimeZone();
  const aplicado = await celular.iosSetLocation(idDoAparelho, TOQUIO.latitude, TOQUIO.longitude);
  conferir('aplicar uma coordenada no iPhone pelo app', aplicado.success === true, aplicado.success ? `${aplicado.latitude}, ${aplicado.longitude}` : aplicado.error);
  if (!aplicado.success) return;
  conferir('o app devolve o fuso lido no aparelho', Boolean(aplicado.timezone), `antes ${antes}, depois ${aplicado.timezone}`);
  conferir('o fuso devolvido pelo app é o que o iPhone mostra agora', aplicado.timezone === await celular.iosDeviceTimeZone(), aplicado.timezone);
  console.log(`nota | o iOS ${aplicado.timezone === antes ? 'não trocou' : 'trocou'} o fuso por conta própria: antes ${antes}, depois ${aplicado.timezone}`);
  const fotografou = await mostrarNoMapas(celular, idDoAparelho, path.join(evidencia, 'gps-mapas-aplicado.png'));
  conferir('a tela do Mapas com a coordenada foi guardada', fotografou, 'gps-mapas-aplicado.png');
  const resetado = await celular.iosStopLocation(idDoAparelho);
  conferir('resetar a coordenada pelo app', resetado.success === true, resetado.error || 'reset ok');
  await esperar(ESPERA_DO_RESET_EM_MS);
  const depois = await celular.iosDeviceTimeZone();
  console.log(`nota | depois do reset o fuso ficou em ${depois}: o app só tira o GPS e o iOS recalcula o fuso sozinho minutos depois`);
  conferir('o fuso de antes volta ao iPhone (o roteiro o devolve quando o reset não devolve)', depois === antes || restaurarOFuso(antes), `antes ${antes}`);
  conferir('a tela do Mapas depois do reset foi guardada', fotografarATela(path.join(evidencia, 'gps-mapas-resetado.png')), 'gps-mapas-resetado.png');
}

async function provarOGpsDoIphone() {
  prepararOAmbiente('gps-iphone');
  const celular = montarOServico();
  const aparelho = await acharOIphone(celular);
  if (!aparelho) return;
  try {
    await provarOGps(celular, aparelho.id, pastaDaEvidencia());
  } finally {
    await celular.iosStopLocation(aparelho.id);
  }
}

terminar(provarOGpsDoIphone);
