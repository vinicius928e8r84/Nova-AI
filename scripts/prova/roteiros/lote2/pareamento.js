'use strict';

const { acharOAndroid, conferir, esperar, executar, montarOServico, prepararOAmbiente, terminar } = require('./comum');

const TENTATIVAS_DA_VOLTA = 20;

const estaProntoPorUsb = (aparelhos, id) => aparelhos.some(aparelho => aparelho.id === id && aparelho.status === 'device');

async function esperarOUsbVoltar(celular, id) {
  for (let tentativa = 0; tentativa < TENTATIVAS_DA_VOLTA; tentativa++) {
    const estado = await celular.getStatus();
    if (estaProntoPorUsb(estado.devices, id)) return estado.devices;
    await esperar(1000);
  }
  return [];
}

async function parear(celular, aparelho) {
  const pareado = await celular.autoPairUsbToWireless(aparelho.id);
  conferir('o app passa o Android de USB para Wi-Fi (parear pelo adb)', pareado.success === true, pareado.message || pareado.error);
  return pareado;
}

async function conferirOWifi(celular) {
  const estado = await celular.getStatus();
  const porWifi = estado.devices.filter(item => item.type === 'wifi' && item.status === 'device');
  conferir('o aparelho aparece na lista também por Wi-Fi', porWifi.length === 1, `${estado.devices.length} entrada(s), ${porWifi.length} por Wi-Fi`);
}

async function desconectar(celular, pareado) {
  const desconectado = await celular.disconnectDevice(pareado.deviceId);
  conferir('desconectar o Wi-Fi pelo app', desconectado.success === true, JSON.stringify(desconectado));
}

async function voltarParaUsb(celular, aparelho) {
  executar(celular.adbPath, ['-s', aparelho.id, 'usb']);
  const final = await esperarOUsbVoltar(celular, aparelho.id);
  conferir('o aparelho volta só por USB', final.length === 1 && final[0].type === 'usb', `${final.length} entrada(s) no fim`);
}

async function provarOPareamento() {
  prepararOAmbiente('pareamento');
  const celular = montarOServico();
  await celular.ensureTools(false);
  const aparelho = await acharOAndroid(celular);
  if (!aparelho) return;
  const pareado = await parear(celular, aparelho);
  await conferirOWifi(celular);
  if (pareado.deviceId) await desconectar(celular, pareado);
  await voltarParaUsb(celular, aparelho);
}

terminar(provarOPareamento);
