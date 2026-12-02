'use strict';

const { acharOIphone, conferir, doApp, montarOServico, naoDeu, prepararOAmbiente, terminar } = require('./comum');

const TOQUIO = { latitude: 35.6762, longitude: 139.6503 };

function localizarAsFerramentas() {
  const { gpsTool } = doApp('tool-paths');
  return { pymobiledevice3: gpsTool('pymobiledevice3'), idevicesetlocation: gpsTool('idevicesetlocation') };
}

async function provarOGps() {
  if (!prepararOAmbiente('gps', { iphone: true })) return;
  const celular = montarOServico();
  const aparelho = await acharOIphone(celular);
  if (!aparelho) return naoDeu('GPS do iPhone', 'sem iPhone ligado por USB');
  const ferramentas = localizarAsFerramentas();
  conferir('o app acha o pymobiledevice3 neste Windows', Boolean(ferramentas.pymobiledevice3), String(ferramentas.pymobiledevice3));
  conferir('o app acha o idevicesetlocation neste Windows', Boolean(ferramentas.idevicesetlocation), String(ferramentas.idevicesetlocation));
  const aplicado = await celular.iosSetLocation(aparelho.id, TOQUIO.latitude, TOQUIO.longitude);
  conferir('aplicar uma coordenada no iPhone pelo app', aplicado.success === true, aplicado.success ? `${aplicado.latitude}, ${aplicado.longitude}, fuso ${aplicado.timezone}` : String(aplicado.error).slice(0, 200));
  const resetado = await celular.iosStopLocation(aparelho.id);
  conferir('resetar a coordenada pelo app', resetado.success === true, resetado.success ? 'reset ok' : String(resetado.error).slice(0, 200));
}

terminar(provarOGps);
