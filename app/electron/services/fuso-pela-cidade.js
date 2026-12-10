'use strict';
const CIDADES_DOS_FUSOS = require('./cidades-dos-fusos.json');

const PRAZO_DA_VOLTA_DO_FUSO_MS = 300000;
const PAUSA_ENTRE_LEITURAS_DO_FUSO_MS = 10000;
const TEMPO_DE_RESETAR_MS = 20000;
const PREFIXO_DO_IPHONE = /^ios-/;
const MOTIVO_SEM_CIDADE = 'helper-not-installed, e o fuso não tem cidade na tabela';
const MOTIVO_DO_PRAZO = 'helper-not-installed, e o GPS na cidade do fuso não o trouxe de volta em 5 min';
const motivoDaCidadeRecusada = (erro) => `helper-not-installed, e o GPS na cidade do fuso falhou: ${erro || 'sem resposta'}`;

const pausar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));
const udidDoIphone = (deviceId) => String(deviceId || '').replace(PREFIXO_DO_IPHONE, '');

async function esperarOFusoVoltar(servico, fuso) {
  for (let esperado = 0; esperado < PRAZO_DA_VOLTA_DO_FUSO_MS; esperado += PAUSA_ENTRE_LEITURAS_DO_FUSO_MS) {
    await pausar(PAUSA_ENTRE_LEITURAS_DO_FUSO_MS);
    if ((await servico.iosDeviceTimeZone()) === fuso) return true;
  }
  return false;
}

async function devolverFusoPelaCidade(servico, deviceId, fuso) {
  const cidade = CIDADES_DOS_FUSOS[fuso];
  if (!cidade) return { voltou: false, motivo: MOTIVO_SEM_CIDADE };
  const udid = udidDoIphone(deviceId);
  const naCidade = await servico.runIdevicesetlocation(udid, ['--', String(cidade[0]), String(cidade[1])]);
  if (!naCidade.ok) return { voltou: false, motivo: motivoDaCidadeRecusada(naCidade.err) };
  const voltou = await esperarOFusoVoltar(servico, fuso);
  const reset = await servico.runIdevicesetlocation(udid, ['reset'], TEMPO_DE_RESETAR_MS);
  return { voltou, motivo: MOTIVO_DO_PRAZO, gpsNaCidade: reset.ok ? '' : reset.err || 'sem resposta' };
}

module.exports = { devolverFusoPelaCidade };
