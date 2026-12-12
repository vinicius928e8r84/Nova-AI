'use strict';

const { LIDOS, ESCRITOS } = require('./dados');

const RESPOSTAS = {
  'get-gemini-token': LIDOS.motor,
  'get-app-version': LIDOS.versao,
  'get-detailed-system-info': { os: { platform: LIDOS.sistema } },
  'get-youtube-settings': { geminiKey: LIDOS.youtube, clientSecret: LIDOS.segredo, selectedVideoPath: '', selectedThumbnailPath: '' },
  'select-media-file': ESCRITOS.video,
  'save-gemini-token': true,
  'save-youtube-settings': { success: true },
  'run-youtube-pipeline': true,
};

const pedidos = [];

function semNada() {
  const nada = new Proxy(function nadaFeito() { return Promise.resolve(null); }, {
    get: (_alvo, nome) => (nome === 'then' || typeof nome === 'symbol' ? undefined : nada),
    apply: () => Promise.resolve(null),
  });
  return nada;
}

const base = {
  isElectron: true,
  farm: undefined,
  pedidos,
  invoke: (canal, ...argumentos) => {
    pedidos.push({ canal, argumentos: JSON.parse(JSON.stringify(argumentos)) });
    if (canal === 'save-gemini-token') RESPOSTAS['get-gemini-token'] = argumentos[0];
    if (canal === 'save-youtube-settings') RESPOSTAS['get-youtube-settings'] = argumentos[0];
    return Promise.resolve(Object.prototype.hasOwnProperty.call(RESPOSTAS, canal) ? JSON.parse(JSON.stringify(RESPOSTAS[canal])) : null);
  },
  on: () => () => {},
};

const NOMES_QUE_A_PROMESSA_PROCURA = new Set(['then']);
const passaDireto = (nome) => typeof nome === 'symbol' || NOMES_QUE_A_PROMESSA_PROCURA.has(nome);

window.electronAPI = new Proxy(base, {
  get: (alvo, nome) => (nome in alvo || passaDireto(nome) ? alvo[nome] : semNada()),
});
