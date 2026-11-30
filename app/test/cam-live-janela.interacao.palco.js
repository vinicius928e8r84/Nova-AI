'use strict';

const { avaliar, pausa } = require('./cam-live-janela.palco');
const { auxiliaresDaInteracao } = require('./cam-live-janela.interacao.pagina.cenas');
const { auxiliaresDosPaineis } = require('./cam-live-janela.paineis.pagina.cenas');
const { auxiliaresDasFontes } = require('./cam-live-janela.fontes.pagina.cenas');

const MODIFICADOR_SHIFT = 8;

const argumentos = (...valores) => valores.map((valor) => JSON.stringify(valor)).join(', ');
const interacao = (ctx, nome, ...valores) => avaliar(ctx.cdp, `window.__interacao.${nome}(${argumentos(...valores)})`);
const paineis = (ctx, nome, ...valores) => avaliar(ctx.cdp, `window.__paineis.${nome}(${argumentos(...valores)})`);
const fontes = (ctx, nome, ...valores) => avaliar(ctx.cdp, `window.__fontes.${nome}(${argumentos(...valores)})`);

async function abrir(ctx, deps, documento, antesDeAbrir) {
  await deps.abrirJanelaDaBancada(ctx);
  for (const auxiliares of [auxiliaresDosPaineis, auxiliaresDasFontes, auxiliaresDaInteracao]) await avaliar(ctx.cdp, `(${auxiliares.toString()})()`);
  await interacao(ctx, 'espiarOSalvamento');
  await deps.chamar(ctx, `trocarEstudo(${argumentos(documento, false)})`);
  if (antesDeAbrir) await antesDeAbrir();
  await avaliar(ctx.cdp, 'window.camLive.open()');
  await deps.esperarEstado(ctx, ({ R }) => R.open && R.loaded, 'a janela não abriu');
}

const enviarMouse = (ctx, tipo, ponto, { apertado = false, shift = false } = {}) => ctx.cdp.enviar('Input.dispatchMouseEvent', {
  type: tipo,
  x: ponto.x,
  y: ponto.y,
  button: apertado || tipo === 'mouseReleased' ? 'left' : 'none',
  buttons: apertado ? 1 : 0,
  clickCount: tipo === 'mouseMoved' ? 0 : 1,
  modifiers: shift ? MODIFICADOR_SHIFT : 0,
});

const passar = (ctx, ponto, opcoes) => enviarMouse(ctx, 'mouseMoved', ponto, opcoes);

async function apertar(ctx, ponto, opcoes) {
  await passar(ctx, ponto, opcoes);
  await enviarMouse(ctx, 'mousePressed', ponto, { ...opcoes, apertado: true });
}

const arrastarAte = (ctx, ponto, opcoes) => enviarMouse(ctx, 'mouseMoved', ponto, { ...opcoes, apertado: true });
const soltar = (ctx, ponto, opcoes) => enviarMouse(ctx, 'mouseReleased', ponto, opcoes);

async function clicarNaPrevia(ctx, ponto) {
  await apertar(ctx, ponto);
  await soltar(ctx, ponto);
}

async function ler(ctx, passo, extras = {}) {
  await pausa(20);
  return { passo, ...(await interacao(ctx, 'leitura')), ...extras };
}

async function esperarOSalvamento(ctx, vezes) {
  const limite = Date.now() + 5000;
  while (Date.now() < limite) {
    if ((await interacao(ctx, 'salvamentos')).vezes >= vezes) return;
    await pausa(50);
  }
  throw new Error('a janela não guardou o estudo');
}

module.exports = {
  argumentos, interacao, paineis, fontes, abrir, passar, apertar, arrastarAte, soltar, clicarNaPrevia, ler, esperarOSalvamento,
};
