'use strict';

const { aguardar, avaliar, pausa } = require('./cam-live-janela.palco');
const { item, estudo, quadro } = require('./cam-live-janela.paineis.cenas');
const {
  interacao, paineis, fontes, abrir, apertar, arrastarAte, soltar,
} = require('./cam-live-janela.interacao.apoio');

const CLIPE = ['/fixtures/clip.mp4', 'clip.mp4', 'video/mp4'];
const TOM = ['/fixtures/tone.wav', 'tone.wav', 'audio/wav'];
const GEOMETRIA_INICIAL = { x: 120, y: 60, w: 900, h: 620 };
const TELA_GRANDE = { width: 1400, height: 900 };
const ESPERA_DO_OBSERVADOR_MS = 80;
const ESPERA_DO_BOTAO_MS = 400;

const ITENS = [item('cor', 'color', 'Cor', { frame: quadro(100, 400, 200, 200) }), item('teste', 'test', 'Teste')];
const clicar = (ctx, deps, seletor, texto) => deps.clicarEEsperar(ctx, seletor, texto);

async function lerPainel(ctx, passo, extras = {}) {
  await pausa(30);
  return { passo, painel: await interacao(ctx, 'painel'), ...extras };
}

async function arrastarAPartirDe(ctx, seletor, deslocamento) {
  const ponto = await interacao(ctx, 'centroDe', seletor);
  const alvo = { x: ponto.x + deslocamento[0], y: ponto.y + deslocamento[1] };
  await apertar(ctx, ponto);
  await arrastarAte(ctx, alvo);
  return { ponto, alvo };
}

async function arrastarOCabecalho(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const passos = [await lerPainel(ctx, 'a janela aberta')];
  const { alvo } = await arrastarAPartirDe(ctx, '.phead h2', [100, 50]);
  passos.push(await lerPainel(ctx, 'arrastando: a classe dragging e o quadro andam'));
  await soltar(ctx, alvo);
  passos.push(await lerPainel(ctx, 'soltou: a classe sai'));
  for (const [passo, deslocamento] of [['arrastar muito para a esquerda e para cima para no canto', [-3000, -3000]], ['arrastar muito para a direita e para baixo para no canto', [3000, 3000]]]) {
    const { alvo: destino } = await arrastarAPartirDe(ctx, '.phead h2', deslocamento);
    await soltar(ctx, destino);
    passos.push(await lerPainel(ctx, passo));
  }
  return passos;
}

async function arrastarPeloBotaoDoCabecalho(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const { alvo } = await arrastarAPartirDe(ctx, '[data-act="min"]', [120, 80]);
  const passos = [await lerPainel(ctx, 'apertar num botão do cabeçalho não arrasta')];
  await soltar(ctx, alvo);
  passos.push(await lerPainel(ctx, 'soltou longe do botão: não clicou'));
  return passos;
}

async function arrastarAPilula(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await clicar(ctx, deps, '[data-act="min"]');
  const passos = [await lerPainel(ctx, 'minimizada em pílula')];
  const { alvo } = await arrastarAPartirDe(ctx, '.pillbar b', [-200, 300]);
  passos.push(await lerPainel(ctx, 'arrastando a pílula'));
  await soltar(ctx, alvo);
  const { alvo: destino } = await arrastarAPartirDe(ctx, '.pillbar b', [5000, 0]);
  await soltar(ctx, destino);
  passos.push(await lerPainel(ctx, 'a pílula para na borda direita'));
  await clicar(ctx, deps, '[data-act="min"]');
  passos.push(await lerPainel(ctx, 'restaurada onde a pílula ficou'));
  return passos;
}

const ALCAS_DA_JANELA = [['e', [80, 0]], ['s', [0, 60]], ['w', [-50, 0]], ['n', [0, -30]], ['se', [70, 40]], ['sw', [-60, 50]], ['ne', [40, -20]], ['nw', [-30, -25]]];
const EXTREMOS_DA_JANELA = [['e', [3000, 0]], ['s', [0, 3000]], ['w', [-3000, 0]], ['n', [0, -3000]], ['nw', [3000, 3000]], ['se', [-3000, -3000]]];

async function redimensionarPelaBorda(ctx, nome, deslocamento) {
  const { alvo } = await arrastarAPartirDe(ctx, `.rz[data-rz="${nome}"]`, deslocamento);
  const passo = await lerPainel(ctx, `${nome}: arrastando`);
  await soltar(ctx, alvo);
  return passo;
}

async function restaurarAGeometria(ctx, geometria = GEOMETRIA_INICIAL) {
  await interacao(ctx, 'fixarGeometria', geometria);
  await paineis(ctx, 'repintar');
}

async function cadaBordaDaJanela(ctx, deps, lista, geometria) {
  const passos = [];
  for (const [nome, deslocamento] of lista) {
    await restaurarAGeometria(ctx, geometria);
    passos.push(await redimensionarPelaBorda(ctx, nome, deslocamento));
  }
  return passos;
}

async function redimensionarAJanela(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  return cadaBordaDaJanela(ctx, deps, ALCAS_DA_JANELA);
}

async function redimensionarAteOsLimites(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  return cadaBordaDaJanela(ctx, deps, EXTREMOS_DA_JANELA);
}

async function redimensionarJanelaEstreita(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const estreita = { x: 100, y: 80, w: 500, h: 400 };
  const passos = await cadaBordaDaJanela(ctx, deps, [['e', [-200, 0]], ['e', [60, 0]], ['s', [0, -100]], ['nw', [100, 100]]], estreita);
  await restaurarAGeometria(ctx, estreita);
  passos.push(await lerPainel(ctx, 'a janela estreita ganha a classe compact'));
  return passos;
}

async function trocarOTamanhoDaTela(ctx, largura, altura) {
  await ctx.cdp.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: false });
}

async function janelaEmTelaPequena(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const passos = [];
  try {
    await trocarOTamanhoDaTela(ctx, 1000, 560);
    await paineis(ctx, 'repintar');
    passos.push(await lerPainel(ctx, 'tela de 1000 por 560: a janela volta para dentro, sem encolher'));
    await clicar(ctx, deps, '[data-act="min"]');
    passos.push(await lerPainel(ctx, 'a pílula cabe na tela pequena'));
    await trocarOTamanhoDaTela(ctx, 300, 200);
    await paineis(ctx, 'repintar');
    passos.push(await lerPainel(ctx, 'tela menor que a pílula: o canto fica em zero'));
  } finally {
    await trocarOTamanhoDaTela(ctx, TELA_GRANDE.width, TELA_GRANDE.height);
  }
  return passos;
}

const CASOS_DO_PHONE_CONTROL = [
  ['à direita do Phone Control marcado pelo atributo', 'atributo', { x: 20, y: 100, w: 360, h: 700 }],
  ['à esquerda do Phone Control quando a direita não cabe', 'arrastavel', { x: 1000, y: 80, w: 380, h: 700 }],
  ['sem lado que caiba: embaixo do Phone Control', 'cabecalho', { x: 100, y: 50, w: 1100, h: 300 }],
  ['sem lado que caiba: em cima do Phone Control', 'atributo', { x: 100, y: 700, w: 1100, h: 180 }],
  ['sem lugar nenhum: a janela fica onde estava', 'atributo', { x: 0, y: 0, w: 1400, h: 900 }],
  ['a direita é mais estreita que o mínimo mas maior que a esquerda: a janela encolhe', 'atributo', { x: 250, y: 40, w: 400, h: 300 }],
  ['a direita estreita deixa a janela compacta', 'atributo', { x: 300, y: 40, w: 560, h: 300 }],
  ['a esquerda estreita deixa a janela compacta', 'arrastavel', { x: 600, y: 40, w: 760, h: 300 }],
  ['o cabeçalho sem contêiner arrastável usa o pai direto', 'cabecalho', { x: 20, y: 300, w: 300, h: 400 }],
];

async function umCasoDoPhoneControl(ctx, deps, [rotulo, modo, retangulo]) {
  await abrir(ctx, deps, estudo(ITENS), () => interacao(ctx, 'criarPhoneControl', { modo, ...retangulo }));
  return lerPainel(ctx, rotulo, { retangulo });
}

async function janelaAoLadoDoPhoneControl(ctx, deps) {
  const passos = [];
  for (const caso of CASOS_DO_PHONE_CONTROL) passos.push(await umCasoDoPhoneControl(ctx, deps, caso));
  return passos;
}

async function semPhoneControl(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const passos = [await lerPainel(ctx, 'sem Phone Control a janela fica no lugar de sempre')];
  await interacao(ctx, 'criarPhoneControl', { modo: 'cabecalho', x: 0, y: 0, w: 0, h: 0 });
  await pausa(ESPERA_DO_OBSERVADOR_MS);
  passos.push(await lerPainel(ctx, 'um Phone Control sem tamanho não conta'));
  await interacao(ctx, 'moverPhoneControl', { x: 20, y: 100, w: 360, h: 700 });
  await interacao(ctx, 'mexerNoDocumento');
  await pausa(ESPERA_DO_OBSERVADOR_MS);
  passos.push(await lerPainel(ctx, 'o Phone Control ganhou tamanho e o DOM mudou: a janela se encaixa'));
  await interacao(ctx, 'criarPhoneControl', { id: 'phone-control-atributo', modo: 'atributo', x: 700, y: 100, w: 300, h: 400 });
  await pausa(ESPERA_DO_OBSERVADOR_MS);
  passos.push(await lerPainel(ctx, 'o marcado pelo atributo vale mais que o do cabeçalho: a janela vai para ele'));
  return passos;
}

async function phoneControlQueChega(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const passos = [];
  await interacao(ctx, 'criarPhoneControl', { modo: 'atributo', x: 20, y: 100, w: 360, h: 700 });
  await pausa(ESPERA_DO_OBSERVADOR_MS);
  passos.push(await lerPainel(ctx, 'o Phone Control abriu com a janela aberta: ela se encaixa'));
  await interacao(ctx, 'moverPhoneControl', { x: 600, y: 200, w: 400, h: 300 });
  await interacao(ctx, 'mexerNoDocumento');
  await pausa(ESPERA_DO_OBSERVADOR_MS);
  passos.push(await lerPainel(ctx, 'o mesmo Phone Control movido não reposiciona a janela'));
  return passos;
}

async function phoneControlEscondidoEMostrado(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS), () => interacao(ctx, 'criarPhoneControl', { modo: 'atributo', x: 20, y: 100, w: 360, h: 700 }));
  const passos = [await lerPainel(ctx, 'encaixada no Phone Control da esquerda')];
  await interacao(ctx, 'esconderPhoneControl', true);
  await pausa(ESPERA_DO_OBSERVADOR_MS);
  passos.push(await lerPainel(ctx, 'o Phone Control escondido não mexe na janela'));
  await interacao(ctx, 'moverPhoneControl', { x: 1000, y: 80, w: 380, h: 700 });
  await interacao(ctx, 'esconderPhoneControl', false);
  await pausa(ESPERA_DO_OBSERVADOR_MS);
  passos.push(await lerPainel(ctx, 'o Phone Control volta em outro lugar: a janela se encaixa de novo'));
  await interacao(ctx, 'removerPhoneControl');
  await pausa(ESPERA_DO_OBSERVADOR_MS);
  await interacao(ctx, 'criarPhoneControl', { modo: 'cabecalho', x: 20, y: 300, w: 300, h: 400 });
  await pausa(ESPERA_DO_OBSERVADOR_MS);
  passos.push(await lerPainel(ctx, 'um Phone Control novo, depois de o outro sair, atrai a janela'));
  return passos;
}

async function phoneControlComAJanelaMinimizada(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await clicar(ctx, deps, '[data-act="min"]');
  await interacao(ctx, 'criarPhoneControl', { modo: 'atributo', x: 20, y: 100, w: 360, h: 700 });
  await pausa(ESPERA_DO_OBSERVADOR_MS);
  const passos = [await lerPainel(ctx, 'minimizada: o Phone Control que chega não mexe na pílula')];
  await clicar(ctx, deps, '[data-act="min"]');
  passos.push(await lerPainel(ctx, 'restaurar a janela a encaixa no Phone Control'));
  return passos;
}

async function reabrirAoLadoDoPhoneControl(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS), () => interacao(ctx, 'criarPhoneControl', { modo: 'atributo', x: 20, y: 100, w: 360, h: 700 }));
  const passos = [await lerPainel(ctx, 'encaixada')];
  await restaurarAGeometria(ctx, { x: 700, y: 300, w: 640, h: 500 });
  passos.push(await lerPainel(ctx, 'a janela foi para outro lugar'));
  await clicar(ctx, deps, '[data-act="close"]');
  await avaliar(ctx.cdp, 'window.camLive.open()');
  await pausa(ESPERA_DO_OBSERVADOR_MS);
  passos.push(await lerPainel(ctx, 'fechou e abriu: encaixa de novo no Phone Control'));
  return passos;
}

const lerCapturas = (ctx) => fontes(ctx, 'lerCapturas');

async function abrirComCapturasFalsas(ctx, deps, documento) {
  await abrir(ctx, deps, documento, async () => {
    await paineis(ctx, 'falsificar', { aceitarCapturas: true });
    await fontes(ctx, 'controlarCaptura', 'falso');
    await interacao(ctx, 'contarPausas');
  });
  await aguardar(async () => (await lerCapturas(ctx)).length >= 2, 'a câmera e a tela não foram pedidas');
}

const ITENS_DE_CAPTURA = [item('camera', 'camera', 'Câmera', { deviceId: 'camera-a' }), item('tela', 'screen', 'Tela'), item('cor', 'color', 'Cor')];

async function lerOFechamento(ctx, deps, passo) {
  await pausa(150);
  return {
    ...(await lerPainel(ctx, passo)),
    capturas: await lerCapturas(ctx),
    pausas: await interacao(ctx, 'pausasFeitas'),
    estado: await interacao(ctx, 'lerEstado', ['open', 'streaming']),
    menu: (await deps.chamar(ctx, 'janela()')).menu,
  };
}

async function fecharSoltaACamera(ctx, deps) {
  await abrirComCapturasFalsas(ctx, deps, estudo(ITENS_DE_CAPTURA));
  await deps.chamar(ctx, `adicionar(${JSON.stringify([TOM, CLIPE])})`);
  const passos = [{ passo: 'aberta com câmera e tela', capturas: await lerCapturas(ctx) }];
  await clicar(ctx, deps, '[data-m="add"]');
  await clicar(ctx, deps, '[data-act="close"]');
  passos.push(await lerOFechamento(ctx, deps, 'fechou parado: a câmera e a tela são soltas e a mídia pausa'));
  await avaliar(ctx.cdp, 'window.camLive.open()');
  await aguardar(async () => (await lerCapturas(ctx)).length >= 4, 'a câmera e a tela não voltaram');
  passos.push({ passo: 'abriu de novo: pede a câmera e a tela outra vez', capturas: await lerCapturas(ctx) });
  return passos;
}

async function fecharTransmitindoMantemACamera(ctx, deps) {
  await abrirComCapturasFalsas(ctx, deps, estudo(ITENS_DE_CAPTURA));
  await deps.chamar(ctx, `adicionar(${JSON.stringify([TOM, CLIPE])})`);
  await paineis(ctx, 'definir', 'R.streaming', true);
  await clicar(ctx, deps, '[data-act="close"]');
  const passos = [await lerOFechamento(ctx, deps, 'fechou no ar: a câmera, a tela e a mídia continuam')];
  await paineis(ctx, 'definir', 'R.streaming', false);
  return passos;
}

const lerOBotao = async (ctx, passo) => ({ passo, botao: await interacao(ctx, 'botao'), estado: await interacao(ctx, 'lerEstado', ['open', 'min', 'streaming']) });

async function cliquesNoBotao(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await aguardar(() => avaliar(ctx.cdp, "!!document.getElementById('nova-cam-live-btn')"), 'o botão CAM LIVE não apareceu');
  const passos = [await lerOBotao(ctx, 'a janela aberta pelo estudo')];
  await avaliar(ctx.cdp, "document.getElementById('nova-cam-live-btn').click()");
  passos.push(await lerOBotao(ctx, 'o botão fecha a janela'));
  passos.push({ passo: 'o mouse entra com a janela fechada', botao: await interacao(ctx, 'passarPeloBotao', 'mouseenter') });
  passos.push({ passo: 'o mouse sai', botao: await interacao(ctx, 'passarPeloBotao', 'mouseleave') });
  await avaliar(ctx.cdp, "document.getElementById('nova-cam-live-btn').click()");
  await deps.esperarEstado(ctx, ({ R }) => R.open && R.loaded, 'a janela não abriu');
  passos.push(await lerOBotao(ctx, 'o botão abre a janela'));
  passos.push({ passo: 'o mouse entra com a janela aberta', botao: await interacao(ctx, 'passarPeloBotao', 'mouseenter') });
  await paineis(ctx, 'definir', 'R.streaming', true);
  await avaliar(ctx.cdp, "document.getElementById('nova-cam-live-btn').click()");
  await avaliar(ctx.cdp, "document.getElementById('nova-cam-live-btn').click()");
  await deps.esperarEstado(ctx, ({ R }) => R.open && R.loaded, 'a janela não reabriu');
  passos.push(await lerOBotao(ctx, 'transmitindo, o ponto vermelho aparece no botão'));
  await paineis(ctx, 'definir', 'R.streaming', false);
  return passos;
}

async function botaoApagadoVolta(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await aguardar(() => avaliar(ctx.cdp, "!!document.getElementById('nova-cam-live-btn')"), 'o botão CAM LIVE não apareceu');
  await avaliar(ctx.cdp, "document.getElementById('nova-cam-live-btn').remove()");
  const passos = [await lerOBotao(ctx, 'a tela apagou o botão')];
  await aguardar(() => avaliar(ctx.cdp, "!!document.getElementById('nova-cam-live-btn')"), 'o botão CAM LIVE não voltou');
  await pausa(ESPERA_DO_BOTAO_MS);
  passos.push(await lerOBotao(ctx, 'o botão voltou sozinho, com o estilo da janela aberta'));
  await avaliar(ctx.cdp, "document.getElementById('nova-cam-live-btn').click()");
  passos.push(await lerOBotao(ctx, 'o botão novo fecha a janela'));
  return passos;
}

function cenasDaPosicao(deps) {
  return [
    ['posição: arrastar a janela pelo cabeçalho até as bordas', arrastarOCabecalho],
    ['posição: apertar um botão do cabeçalho não arrasta', arrastarPeloBotaoDoCabecalho],
    ['posição: arrastar a pílula da janela minimizada', arrastarAPilula],
    ['posição: redimensionar a janela pelas oito bordas', redimensionarAJanela],
    ['posição: redimensionar a janela até os limites da tela e o tamanho mínimo', redimensionarAteOsLimites],
    ['posição: redimensionar a janela que já é menor que o mínimo', redimensionarJanelaEstreita],
    ['posição: a janela volta para dentro da tela pequena', janelaEmTelaPequena],
    ['posição: ao lado do Phone Control, de cada lado e sem lugar', janelaAoLadoDoPhoneControl],
    ['posição: sem Phone Control e com um que não tem tamanho', semPhoneControl],
    ['posição: o Phone Control que chega com a janela aberta', phoneControlQueChega],
    ['posição: o Phone Control escondido, mostrado e trocado', phoneControlEscondidoEMostrado],
    ['posição: o Phone Control que chega com a janela minimizada', phoneControlComAJanelaMinimizada],
    ['posição: fechar e abrir de novo ao lado do Phone Control', reabrirAoLadoDoPhoneControl],
    ['posição: fechar a janela solta a câmera e a tela e pausa a mídia', fecharSoltaACamera],
    ['posição: fechar no ar mantém a câmera, a tela e a mídia', fecharTransmitindoMantemACamera],
    ['posição: os cliques e o mouse no botão CAM LIVE', cliquesNoBotao],
    ['posição: o botão que a tela apaga volta sozinho', botaoApagadoVolta],
  ].map(([nome, funcao]) => ({ nome, compactar: true, roteiro: (ctx) => funcao(ctx, deps) }));
}

module.exports = { cenasDaPosicao };
