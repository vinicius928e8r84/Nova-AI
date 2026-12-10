'use strict';

const OBSERVADOR = `(() => {
  if (window.top !== window || window.__provaDaAbertura) return;
  const prova = { apareceu: null, saiu: null, versao: '', texto: '', fundo: '', controles: 0, sons: [] };
  window.__provaDaAbertura = prova;
  const anotarSom = (origem) => prova.sons.push({ origem: String(origem), quando: performance.now() });
  const tocar = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...argumentos) {
    anotarSom(this.currentSrc || this.src || this.tagName);
    return tocar.apply(this, argumentos);
  };
  for (const Fonte of [window.AudioBufferSourceNode, window.OscillatorNode, window.ConstantSourceNode]) {
    if (!Fonte) continue;
    const comecar = Fonte.prototype.start;
    Fonte.prototype.start = function (...argumentos) {
      anotarSom(Fonte.name);
      return comecar.apply(this, argumentos);
    };
  }
  const ver = () => {
    const abertura = document.getElementById('abertura');
    if (!abertura) {
      if (prova.apareceu !== null && prova.saiu === null) prova.saiu = performance.now();
      return;
    }
    if (prova.apareceu === null) {
      prova.apareceu = performance.now();
      prova.fundo = getComputedStyle(abertura).backgroundColor;
    }
    prova.texto = abertura.innerText;
    prova.controles = Math.max(prova.controles, abertura.querySelectorAll('a,button,svg,input').length);
    const versao = abertura.querySelector('.ab-versao');
    if (versao && versao.textContent) prova.versao = versao.textContent;
  };
  new MutationObserver(ver).observe(document, { childList: true, subtree: true, characterData: true });
})();`;

const PRENDER_O_FIM = `(() => {
  if (window.top !== window) return;
  const original = window.setTimeout;
  const presos = [];
  window.__soltarAAbertura = () => {
    window.setTimeout = original;
    presos.splice(0).forEach(([funcao, argumentos]) => original(funcao, 0, ...argumentos));
    return true;
  };
  const ehDemorado = (funcao, espera) => typeof funcao === 'function' && Number(espera) >= 1000;
  const seguraOFim = (funcao, espera) => ehDemorado(funcao, espera) && Boolean(document.getElementById('abertura'));
  window.setTimeout = function (funcao, espera, ...argumentos) {
    if (seguraOFim(funcao, espera)) {
      presos.push([funcao, argumentos]);
      return 0;
    }
    return original.call(window, funcao, espera, ...argumentos);
  };
})();`;

const MEDIDA = 'window.__provaDaAbertura ? JSON.parse(JSON.stringify(window.__provaDaAbertura)) : null';

const ANIMACOES_PARADAS = `(() => {
  const abertura = document.getElementById('abertura');
  if (!abertura) return false;
  return document.getAnimations().filter((animacao) => animacao.effect && abertura.contains(animacao.effect.target)).every((animacao) => animacao.playState === 'finished');
})()`;

const LEITURA_DA_ABERTURA = `(() => {
  const abertura = document.getElementById('abertura');
  if (!abertura) return null;
  const marca = abertura.querySelector('img.glifo');
  return {
    texto: abertura.innerText,
    marca: marca ? { src: marca.getAttribute('src'), carregou: marca.complete && marca.naturalWidth > 0 } : null,
    fundo: getComputedStyle(abertura).backgroundColor,
    familiaDoNome: getComputedStyle(abertura.querySelector('.ab-nome')).fontFamily,
    fontesDoEncenario: [...document.fonts].filter((fonte) => fonte.family.replace(/["']/g, '') === 'Bricolage Grotesque').map((fonte) => fonte.status),
  };
})()`;

const SOLTAR = 'window.__soltarAAbertura ? window.__soltarAAbertura() : false';

module.exports = { ANIMACOES_PARADAS, LEITURA_DA_ABERTURA, MEDIDA, OBSERVADOR, PRENDER_O_FIM, SOLTAR };
