'use strict';

const { aguardar, avaliar, moverMouse, pausa, abrirPagina } = require('./cam-live-janela.palco');
const { cenasDeDocumento } = require('./cam-live-janela.documentos.cenas');
const { auxiliaresDaPagina } = require('./cam-live-janela.pagina.cenas');
const { cenasDasFontes } = require('./cam-live-janela.fontes.cenas');
const { cenasDoDesenho } = require('./cam-live-janela.desenho.cenas');
const { cenasDaTransmissao } = require('./cam-live-janela.transmissao.cenas');
const { cenasDosPaineis } = require('./cam-live-janela.paineis.cenas');
const { cenasDoArraste } = require('./cam-live-janela.arraste.cenas');
const { cenasDosEventos } = require('./cam-live-janela.eventos.cenas');
const { cenasDaPosicao } = require('./cam-live-janela.posicao.cenas');

const FOTO = ['/fixtures/photo.png', 'photo.png', 'image/png'];
const TOM = ['/fixtures/tone.wav', 'tone.wav', 'audio/wav'];
const ESPERA_DO_QUADRO_MS = 60;
const AVISO_DO_ATRASO = 'O áudio ficou atrasado';
const TENTATIVAS_COM_O_AUDIO_ATRASADO = 4;

const chamar = (ctx, expressao) => avaliar(ctx.cdp, `window.__aux.${expressao}`);
const argumentos = (...valores) => valores.map((valor) => JSON.stringify(valor)).join(', ');
const estadoDaJanela = (ctx) => chamar(ctx, 'estado()');

async function limparArmazenamento(ctx) {
  await ctx.cdp.enviar('Storage.clearDataForOrigin', { origin: ctx.url, storageTypes: 'all' });
}

async function instalarAuxiliares(ctx) {
  await avaliar(ctx.cdp, `(${auxiliaresDaPagina.toString()})()`);
}

async function abrirJanelaDaBancada(ctx) {
  await limparArmazenamento(ctx);
  await abrirPagina(ctx.cdp, `${ctx.url}/`);
  await instalarAuxiliares(ctx);
  await chamar(ctx, 'registrarLogs()');
}

const lerJanela = async (ctx) => {
  const [estado, janela, amostra] = await Promise.all([estadoDaJanela(ctx), chamar(ctx, 'janela()'), chamar(ctx, 'amostrar()')]);
  return { ...estado, janela, amostra };
};

async function estavel(ler, motivo) {
  let anterior = null;
  const { leitura } = await aguardar(async () => {
    const atual = await ler();
    const igual = JSON.stringify(atual) === JSON.stringify(anterior);
    anterior = atual;
    await pausa(ESPERA_DO_QUADRO_MS);
    return igual ? { leitura: atual } : null;
  }, motivo);
  return leitura;
}

const leituraEstavel = (ctx) => estavel(() => lerJanela(ctx), 'a janela não parou de mudar');
const estadoEstavel = (ctx) => estavel(() => estadoDaJanela(ctx), 'o estado não parou de mudar');

async function registrar(ctx, nome, extras = {}) {
  return { passo: nome, ...(await leituraEstavel(ctx)), ...extras };
}

async function esperarEstado(ctx, condicao, motivo) {
  await aguardar(async () => condicao(await estadoDaJanela(ctx)), motivo);
}

async function clicarEEsperar(ctx, seletor, texto) {
  await chamar(ctx, `clicar(${argumentos(seletor, texto)})`);
}

async function arrastar(ctx, nome, deslocamento) {
  const { x, y, k } = await chamar(ctx, `pontoDoItem(${argumentos(nome)})`);
  await moverMouse(ctx.cdp, 'mouseMoved', x, y);
  await moverMouse(ctx.cdp, 'mousePressed', x, y);
  await moverMouse(ctx.cdp, 'mouseMoved', x + deslocamento[0] / k, y + deslocamento[1] / k);
  await moverMouse(ctx.cdp, 'mouseReleased', x + deslocamento[0] / k, y + deslocamento[1] / k);
}

const idDoItem = (estado, nome) => estado.P.scenes[0].items.find((item) => item.name === nome).id;

async function abrirPeloBotao(ctx) {
  await aguardar(() => avaliar(ctx.cdp, "!!document.getElementById('nova-cam-live-btn')"), 'o botão CAM LIVE não apareceu');
  await avaliar(ctx.cdp, "document.getElementById('nova-cam-live-btn').click()");
  await esperarEstado(ctx, ({ R }) => R.open && R.loaded, 'a janela não abriu');
}

async function acrescentarCor(ctx) {
  await clicarEEsperar(ctx, '[data-m="add"]');
  await clicarEEsperar(ctx, '.ctxm div', 'Cor');
}

async function ocultarPadraoDeTeste(ctx) {
  const id = idDoItem(await estadoDaJanela(ctx), 'Padrão de teste');
  await clicarEEsperar(ctx, `[data-m="eye"][data-id="${id}"]`);
}

async function acrescentarArquivos(ctx) {
  await chamar(ctx, `adicionar(${JSON.stringify([FOTO, TOM])})`);
  await esperarEstado(ctx, ({ P }) => P.scenes[0].items.some((i) => i.name === 'photo' && i.fitMode === 'fit'), 'a foto não entrou');
}

async function silenciarEMonitorar(ctx) {
  const id = idDoItem(await estadoDaJanela(ctx), 'tone');
  await clicarEEsperar(ctx, `[data-m="mute"][data-id="${id}"]`);
  await clicarEEsperar(ctx, `[data-m="monitor"][data-id="${id}"]`);
}

async function arrastarAFoto(ctx) {
  const id = idDoItem(await estadoDaJanela(ctx), 'photo');
  await clicarEEsperar(ctx, `[data-m="item"][data-id="${id}"]`);
  await arrastar(ctx, 'photo', [40, 25]);
}

async function mudarAsPropriedades(ctx) {
  await clicarEEsperar(ctx, '[data-m="src-props"]');
  await chamar(ctx, `digitar('#f-x', '120')`);
  await chamar(ctx, `digitar('#f-rot', '15')`);
  await clicarEEsperar(ctx, '[data-m="modal-ok"]');
}

async function passarParaComputador(ctx) {
  await clicarEEsperar(ctx, '[data-m="fmt"][data-v="pc"]');
}

async function passarParaFullHd(ctx) {
  await clicarEEsperar(ctx, '[data-m="q"][data-v="1080"]');
}

async function abrirEFecharConfiguracoes(ctx, passos) {
  await clicarEEsperar(ctx, '[data-m="settings"]');
  passos.push(await registrar(ctx, 'abriu as configurações'));
  await clicarEEsperar(ctx, '[data-m="modal-close"]');
}

async function renomear(ctx) {
  const id = idDoItem(await estadoDaJanela(ctx), 'photo');
  await chamar(ctx, `duploClique('[data-m="item"][data-id="${id}"] .nm')`);
  await chamar(ctx, `digitar('[data-edit]', 'Foto da cena')`);
  await chamar(ctx, `teclar('[data-edit]', 'Enter')`);
}

async function bloquear(ctx) {
  const id = idDoItem(await estadoDaJanela(ctx), 'Foto da cena');
  await clicarEEsperar(ctx, `[data-m="lock"][data-id="${id}"]`);
}

const resumoDasContagens = (atual, base) => ({
  inicios: atual.starts - base.starts,
  paradas: atual.stops - base.stops,
  ultimoInicio: atual.lastStart,
  quadros: atual.frames - base.frames > 0,
  quadrosRuins: atual.badFrames - base.badFrames,
  pcm: atual.pcm - base.pcm > 0,
  taxas: Object.keys(atual.sampleRates),
});

const atrasou = ({ R }) => R.error.startsWith(AVISO_DO_ATRASO);

async function iniciarATransmissao(ctx, base) {
  await clicarEEsperar(ctx, '[data-m="stream"]');
  await esperarEstado(ctx, ({ R }) => (R.streaming && !R.starting) || R.error, 'a transmissão não começou');
  await aguardar(async () => {
    const contagens = await ctx.bancada.contagens();
    return (contagens.frames > base.frames && contagens.pcm > base.pcm) || atrasou(await estadoDaJanela(ctx));
  }, 'nenhum quadro nem áudio chegou à bancada');
}

async function pararATransmissao(ctx) {
  const estado = await estadoDaJanela(ctx);
  if (!estado.R.streaming) return;
  await clicarEEsperar(ctx, '[data-m="stream"]');
  await esperarEstado(ctx, ({ R }) => !R.streaming && !R.stopping, 'a transmissão não parou');
}

async function tentarTransmitir(ctx) {
  await abrirJanelaDaBancada(ctx);
  await abrirPeloBotao(ctx);
  const base = await ctx.bancada.contagens();
  await iniciarATransmissao(ctx, base);
  const emTransmissao = await estadoDaJanela(ctx);
  const noAr = { passo: 'transmitiu', status: emTransmissao.R.status, erro: emTransmissao.R.error, transmitindo: emTransmissao.R.streaming, contagens: resumoDasContagens(await ctx.bancada.contagens(), base) };
  await pararATransmissao(ctx);
  const depois = await registrar(ctx, 'parou a transmissão', { contagens: resumoDasContagens(await ctx.bancada.contagens(), base) });
  return { passos: [noAr, depois], atrasou: atrasou(emTransmissao) || atrasou(depois) };
}

async function transmitirPelaBancada(ctx) {
  for (let tentativa = 1; tentativa < TENTATIVAS_COM_O_AUDIO_ATRASADO; tentativa++) {
    const { passos, atrasou: perdeuOAudio } = await tentarTransmitir(ctx);
    if (!perdeuOAudio) return passos;
  }
  return (await tentarTransmitir(ctx)).passos;
}

async function minimizarEFechar(ctx, passos) {
  await clicarEEsperar(ctx, '[data-act="min"]');
  passos.push(await registrar(ctx, 'minimizou'));
  await clicarEEsperar(ctx, '[data-act="close"]');
}

const ETAPAS_DO_ROTEIRO = [
  ['abriu pelo botão', abrirPeloBotao], ['acrescentou Cor', acrescentarCor], ['ocultou o Padrão de teste', ocultarPadraoDeTeste],
  ['acrescentou a foto e o tom', acrescentarArquivos], ['mudo e monitor', silenciarEMonitorar], ['arrastou a foto', arrastarAFoto],
  ['aplicou as propriedades', mudarAsPropriedades], ['Computador', passarParaComputador], ['1080p', passarParaFullHd],
];

async function roteiroDaJanela(ctx) {
  const passos = [];
  await abrirJanelaDaBancada(ctx);
  for (const [nome, acao] of ETAPAS_DO_ROTEIRO) {
    await acao(ctx);
    passos.push(await registrar(ctx, nome));
  }
  await abrirEFecharConfiguracoes(ctx, passos);
  passos.push(await registrar(ctx, 'fechou as configurações'));
  await renomear(ctx);
  passos.push(await registrar(ctx, 'renomeou'));
  await bloquear(ctx);
  passos.push(await registrar(ctx, 'bloqueou'));
  await minimizarEFechar(ctx, passos);
  passos.push(await registrar(ctx, 'fechou a janela'));
  return passos;
}

async function exportadoPelaJanela(ctx) {
  await abrirJanelaDaBancada(ctx);
  await abrirPeloBotao(ctx);
  const exportado = await avaliar(ctx.cdp, 'Object.entries(window.camLive).map(([nome, valor]) => [nome, typeof valor])');
  return [{ passo: 'window.camLive', exportado }];
}

module.exports = [
  { nome: 'janela: o roteiro pela bancada USB', compactar: true, roteiro: roteiroDaJanela },
  { nome: 'janela: o que o window.camLive exporta', roteiro: exportadoPelaJanela },
  { nome: 'janela: transmitir e parar pela bancada USB', roteiro: transmitirPelaBancada },
  ...cenasDeDocumento({ registrar, estadoEstavel, estadoDaJanela, esperarEstado }),
  ...cenasDasFontes({ chamar, clicarEEsperar, estavel, estadoDaJanela, esperarEstado, abrirJanelaDaBancada, abrirPeloBotao, instalarAuxiliares }),
  ...cenasDoDesenho({ clicarEEsperar, estadoDaJanela, esperarEstado, abrirJanelaDaBancada, abrirPeloBotao }),
  ...cenasDaTransmissao({ clicarEEsperar, abrirJanelaDaBancada, abrirPeloBotao, instalarAuxiliares }),
  ...cenasDosPaineis({ chamar, estavel, clicarEEsperar, estadoDaJanela, esperarEstado, abrirJanelaDaBancada }),
  ...cenasDoArraste({ chamar, esperarEstado, abrirJanelaDaBancada }),
  ...cenasDosEventos({ chamar, clicarEEsperar, esperarEstado, abrirJanelaDaBancada }),
  ...cenasDaPosicao({ chamar, clicarEEsperar, esperarEstado, abrirJanelaDaBancada }),
];
