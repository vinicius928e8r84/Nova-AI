'use strict';

const APARELHOS = {
  success: true,
  devices: [
    { id: 'ios-prova-562', ios: true, type: 'usb', status: 'device', model: 'iPhone 8 Plus' },
    { id: 'android-prova-562', type: 'usb', status: 'device', model: 'Pixel' },
  ],
};

const RESPOSTAS = {
  'physical-mobile:get-status': APARELHOS,
  'spoofer:get-models': { success: true, brands: { Samsung: [{ model: 'SM-G991B', name: 'Galaxy S21' }] } },
  'spoofer:get-ios-models': { success: true, models: [] },
};

const chamadas = [];
let ponte;

const responder = (alvo, canal, argumentos) => {
  chamadas.push(canal);
  if (RESPOSTAS[canal]) return Promise.resolve(RESPOSTAS[canal]);
  return Promise.resolve(alvo.invoke(canal, ...argumentos)).catch(() => ({ success: true }));
};

const comInvokeContado = (alvo) => new Proxy(alvo, {
  get: (original, nome) => (nome === 'invoke' ? (canal, ...argumentos) => responder(original, canal, argumentos) : original[nome]),
});

Object.defineProperty(window, 'electronAPI', {
  configurable: true,
  get: () => ponte,
  set: (valor) => { ponte = comInvokeContado(valor); },
});

window.alert = () => {};
window.confirm = () => true;
window.prompt = () => null;
window.__prova562 = { chamadas };

require('./pagina');
