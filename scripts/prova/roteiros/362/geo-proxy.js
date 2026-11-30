'use strict';

const path = require('path');
const { acharOIphone, conferir, esperar, fotografarATela, montarOServico, pastaDaEvidencia, prepararOAmbiente, terminar } = require('./comum');

const ESPERA_DO_MAPAS_EM_MS = 7000;
const APP_DE_MAPAS = 'com.apple.Maps';

const ehCoordenada = (valor, limite) => Number.isFinite(valor) && Math.abs(valor) <= limite;
const veioDoAparelho = geo => geo.success === true && geo.via === 'aparelho';
const temCoordenadas = geo => ehCoordenada(geo.lat, 90) && ehCoordenada(geo.lon, 180);

async function provarOGpsNaCidade(celular, idDoAparelho, geo, evidencia) {
  const aplicado = await celular.iosSetLocation(idDoAparelho, geo.lat, geo.lon);
  conferir('o GPS do iPhone segue a cidade da saída do proxy', aplicado.success === true, aplicado.success ? `${geo.city}/${geo.countryCode}` : aplicado.error);
  if (!aplicado.success) return;
  await celular.iosControlApp(idDoAparelho, APP_DE_MAPAS, 'open');
  await esperar(ESPERA_DO_MAPAS_EM_MS);
  conferir('a tela do Mapas na cidade da saída foi guardada', fotografarATela(path.join(evidencia, 'geo-proxy-mapas.png')), 'geo-proxy-mapas.png');
}

async function seguirACidade(celular, idDoAparelho, geo) {
  try {
    await provarOGpsNaCidade(celular, idDoAparelho, geo, pastaDaEvidencia());
  } finally {
    const resetado = await celular.iosStopLocation(idDoAparelho);
    conferir('o GPS volta ao normal no fim', resetado.success === true, resetado.error || 'reset ok');
  }
}

function conferirAResposta(geo) {
  conferir('"geo pelo proxy" responde com sucesso, vindo do iPhone', veioDoAparelho(geo), geo.success ? `via ${geo.via}` : geo.error);
  if (!geo.success) return false;
  conferir('a resposta traz cidade e país da saída', Boolean(geo.city) && Boolean(geo.countryCode), `${geo.city}/${geo.countryCode}`);
  conferir('a resposta traz latitude e longitude válidas', temCoordenadas(geo), 'coordenadas dentro da faixa');
  return true;
}

async function provarOGeoPeloProxy() {
  prepararOAmbiente('geo-proxy');
  const celular = montarOServico();
  const aparelho = await acharOIphone(celular);
  if (!aparelho) return;
  const geo = await celular.geoFromProxy(aparelho.id, '');
  if (conferirAResposta(geo)) await seguirACidade(celular, aparelho.id, geo);
}

terminar(provarOGeoPeloProxy);
