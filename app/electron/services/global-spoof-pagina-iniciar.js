'use strict';

const {
  tentar, limparRastroDoDriver, mascararToString, fusoEData, geolocalizacao, propriedadesDoNavigator, gpuDoWebgl, rastreioDoNavegador, bloqueioDePortas,
} = require('./global-spoof-pagina-ambiente');
const {
  trilhasDeMidia, trocarEnumerateDevices, trocarGetUserMedia, ruidoDoCanvas, ruidoDoWebgl, ruidoDosRetangulos, ruidoDoAudio, ruidoDasVozes,
} = require('./global-spoof-pagina-midia');

function lerDoQuadro(alvo, chave, cfg) {
  const valor = alvo[chave];
  if (typeof chave === 'string' && /^\d+$/.test(chave)) {
    if (valor) tentar(() => aplicarDisfarce(valor, cfg));
    return valor;
  }
  return typeof valor === 'function' ? valor.bind(alvo) : valor;
}

function espelharFrames(janela, cfg) {
  const espelho = new Proxy(janela, { get: (alvo, chave) => lerDoQuadro(alvo, chave, cfg) });
  Object.defineProperty(janela, 'frames', { get: function () { return espelho; }, configurable: true });
}

function aplicarDisfarce(janela, cfg) {
  if (!janela || janela.__nova_stealth_applied) return;
  janela.__nova_stealth_applied = true;
  const secoes = [
    mascararToString, espelharFrames, fusoEData, geolocalizacao, propriedadesDoNavigator, gpuDoWebgl, trilhasDeMidia, trocarEnumerateDevices,
    trocarGetUserMedia, ruidoDoCanvas, ruidoDoWebgl, ruidoDosRetangulos, ruidoDoAudio, ruidoDasVozes, rastreioDoNavegador, bloqueioDePortas,
  ];
  secoes.forEach((secao) => tentar(() => secao(janela, cfg)));
}

function vigiarContentWindow(cfg) {
  tentar(() => {
    const original = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get;
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      get: function () {
        const janela = original.call(this);
        if (janela) tentar(() => aplicarDisfarce(janela, cfg));
        return janela;
      },
      configurable: true,
    });
  });
}

function iniciarNaPagina(cfg) {
  console.info('[Nova] CDP Stealth Injector Initializing (MAIN World)...');
  limparRastroDoDriver();
  aplicarDisfarce(window, cfg);
  vigiarContentWindow(cfg);
}

module.exports = { lerDoQuadro, espelharFrames, aplicarDisfarce, vigiarContentWindow, iniciarNaPagina };
