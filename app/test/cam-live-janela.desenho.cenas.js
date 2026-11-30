'use strict';

const { aguardar, avaliar, moverMouse, pausa } = require('./cam-live-janela.palco');
const { auxiliaresDoDesenho } = require('./cam-live-janela.desenho.pagina.cenas');
const { auxiliaresDasFontes } = require('./cam-live-janela.fontes.pagina.cenas');

const FOTO = ['/fixtures/photo.png', 'photo.png', 'image/png'];
const TOM = ['/fixtures/tone.wav', 'tone.wav', 'audio/wav'];
const SEM_ARQUIVO = [null, 'sem-imagem.png', ''];
const HORA_PARADA = '12:34:56';
const INICIO_DO_RELOGIO_MS = 5000;
const PASSO_DA_ESPERA_MS = 40;
const SEM_AUDIO_EM_DB = -90;
const SILENCIO_EM_DB = -99;
const ESPERA_DO_NIVEL_MS = 250;
const QUADRO_DE_TESTE = '336699';
const COR_DO_VIDEO = 'aa3366';

const desenho = (ctx, expressao) => avaliar(ctx.cdp, `window.__desenho.${expressao}`);
const fontes = (ctx, expressao) => avaliar(ctx.cdp, `window.__fontes.${expressao}`);
const argumentos = (...valores) => valores.map((valor) => JSON.stringify(valor)).join(', ');
const itensDe = (estado) => estado.P.scenes[0].items;
const idDoNome = (estado, nome) => itensDe(estado).find((item) => item.name === nome).id;

async function abrirComORelogioParado(ctx, deps, { video } = {}) {
  await deps.abrirJanelaDaBancada(ctx);
  await avaliar(ctx.cdp, `(${auxiliaresDasFontes.toString()})()`);
  await avaliar(ctx.cdp, `(${auxiliaresDoDesenho.toString()})()`);
  if (video) await desenho(ctx, `prepararVideo(${argumentos(video)})`);
  await desenho(ctx, 'espiarOContexto()');
  await desenho(ctx, `congelarOTexto(${argumentos(HORA_PARADA)})`);
  await desenho(ctx, `instalarORelogio(${INICIO_DO_RELOGIO_MS})`);
  await deps.abrirPeloBotao(ctx);
  await desenho(ctx, 'avancar(100)');
}

const passarTempo = (ctx, milissegundos) => desenho(ctx, `avancar(${milissegundos})`);

async function esperarOQuadro(ctx, condicao, motivo) {
  await aguardar(async () => {
    await passarTempo(ctx, PASSO_DA_ESPERA_MS);
    return condicao();
  }, motivo);
}

async function adicionarPeloMenu(ctx, deps, rotulo) {
  await deps.clicarEEsperar(ctx, '[data-m="add"]');
  await deps.clicarEEsperar(ctx, '.ctxm div', rotulo);
}

async function clicarNoItem(ctx, deps, acao, nome) {
  const id = idDoNome(await deps.estadoDaJanela(ctx), nome);
  await deps.clicarEEsperar(ctx, `[data-m="${acao}"][data-id="${id}"]`);
}

async function ocultarOPadrao(ctx, deps) {
  await clicarNoItem(ctx, deps, 'eye', 'Padrão de teste');
}

const medidaDoQuadro = async (ctx, deps) => {
  const { w, h } = (await deps.estadoDaJanela(ctx)).P.video;
  return [w, h];
};

async function lerPadrao(ctx, deps, nome) {
  const { textos } = await desenho(ctx, 'lerDesenho()');
  return { passo: nome, video: await medidaDoQuadro(ctx, deps), barraEm: await desenho(ctx, 'posicaoDaBarra()'), amostras: await desenho(ctx, 'amostrarOPadrao()'), textos };
}

async function cobrirOQuadro(ctx, deps, nome) {
  const [w, h] = await medidaDoQuadro(ctx, deps);
  await desenho(ctx, `enquadrar(${argumentos(nome, { x: 0, y: 0, w, h }, 0)})`);
  await passarTempo(ctx, 100);
}

async function padraoDeTeste(ctx, deps) {
  await abrirComORelogioParado(ctx, deps);
  const passos = [await lerPadrao(ctx, deps, 'celular em pé')];
  await passarTempo(ctx, 1000);
  passos.push(await lerPadrao(ctx, deps, 'um segundo depois: a barra andou'));
  await deps.clicarEEsperar(ctx, '[data-m="fmt"][data-v="pc"]');
  await deps.clicarEEsperar(ctx, '[data-m="q"][data-v="1080"]');
  await cobrirOQuadro(ctx, deps, 'Padrão de teste');
  passos.push(await lerPadrao(ctx, deps, 'computador em 1080p'));
  await deps.clicarEEsperar(ctx, '[data-m="orient"][data-v="port"]');
  await cobrirOQuadro(ctx, deps, 'Padrão de teste');
  passos.push(await lerPadrao(ctx, deps, 'computador em pé'));
  return passos;
}

async function soltarASelecao(ctx) {
  await desenho(ctx, 'soltarASelecao()');
  await passarTempo(ctx, 100);
}

async function lerItem(ctx, nome, rotulo) {
  await soltarASelecao(ctx);
  return { passo: rotulo, amostras: await desenho(ctx, `amostrarOItem(${argumentos(nome)})`) };
}

async function enquadrarEVer(ctx, nome, { frame, rot }, rotulo) {
  await desenho(ctx, `enquadrar(${argumentos(nome, frame, rot)})`);
  await passarTempo(ctx, 100);
  return lerItem(ctx, nome, rotulo);
}

const ENQUADRAMENTOS_DA_COR = [
  [{ frame: { x: 140, y: 300, w: 400, h: 300 }, rot: 30 }, 'a cor girada 30 graus'],
  [{ frame: { x: 140, y: 300, w: 400, h: 300 }, rot: 0 }, 'a cor sem girar'],
  [{ frame: { x: 100, y: 80, w: 320, h: 200 }, rot: -75 }, 'a cor girada -75 graus'],
  [{ frame: { x: 300, y: 500, w: 260, h: 420 }, rot: 135 }, 'a cor girada 135 graus'],
];

async function corGirada(ctx, deps) {
  await abrirComORelogioParado(ctx, deps);
  await ocultarOPadrao(ctx, deps);
  await adicionarPeloMenu(ctx, deps, 'Cor');
  await desenho(ctx, `pintarItem(${argumentos('Cor', { color: '#2266cc' })})`);
  const passos = [];
  for (const [enquadramento, rotulo] of ENQUADRAMENTOS_DA_COR) passos.push(await enquadrarEVer(ctx, 'Cor', enquadramento, rotulo));
  return passos;
}

async function lerRetangulo(ctx, nome, rotulo) {
  await soltarASelecao(ctx);
  return { passo: rotulo, amostras: await desenho(ctx, `amostrarORetangulo(${argumentos(nome, 14)})`) };
}

const pintouOCentro = (ctx, nome, corEsperada) => async () => {
  const { centro } = await desenho(ctx, `amostrarORetangulo(${argumentos(nome, 14)})`);
  return corEsperada ? centro === corEsperada : centro !== '000000';
};

const esperarOItemEncaixado = (ctx, deps, nome) => deps.esperarEstado(ctx, ({ P }) => P.scenes[0].items.some((item) => item.name === nome && item.fitMode === 'fit'), `o item ${nome} não entrou`);

async function fotoEVideoEsticados(ctx, deps) {
  await abrirComORelogioParado(ctx, deps, { video: 'clipe.webm' });
  await ocultarOPadrao(ctx, deps);
  await fontes(ctx, `adicionar(${argumentos([FOTO])})`);
  await esperarOItemEncaixado(ctx, deps, 'photo');
  await desenho(ctx, `enquadrar(${argumentos('photo', { x: 60, y: 700, w: 600, h: 400 }, 0)})`);
  await esperarOQuadro(ctx, pintouOCentro(ctx, 'photo'), 'a foto não apareceu na prévia');
  const passos = [await lerRetangulo(ctx, 'photo', 'a foto esticada no quadro')];
  await desenho(ctx, 'adicionarOVideo()');
  await esperarOItemEncaixado(ctx, deps, 'clipe');
  await desenho(ctx, `enquadrar(${argumentos('clipe', { x: 80, y: 120, w: 520, h: 300 }, 0)})`);
  await esperarOQuadro(ctx, pintouOCentro(ctx, 'clipe', COR_DO_VIDEO), 'o vídeo não apareceu na prévia');
  passos.push(await lerRetangulo(ctx, 'clipe', 'o vídeo esticado no quadro'));
  await desenho(ctx, `enquadrar(${argumentos('clipe', { x: 80, y: 120, w: 520, h: 300 }, 25)})`);
  await passarTempo(ctx, 100);
  passos.push(await lerItem(ctx, 'clipe', 'o vídeo girado 25 graus'));
  return passos;
}

async function lerAvisos(ctx, nomes, rotulo) {
  await soltarASelecao(ctx);
  const { textos } = await desenho(ctx, 'lerDesenho()');
  const regioes = {};
  for (const nome of nomes) regioes[nome] = await desenho(ctx, `amostrarORetangulo(${argumentos(nome, 8)})`);
  return { passo: rotulo, regioes, textos };
}

const QUADRO_DE_AVISO = (indice) => ({ x: 0, y: indice * 320, w: 720, h: 300 });

async function acomodarEmFaixas(ctx, nomes) {
  for (const [indice, nome] of nomes.entries()) await desenho(ctx, `enquadrar(${argumentos(nome, QUADRO_DE_AVISO(indice), 0)})`);
  await passarTempo(ctx, 100);
}

async function avisoNoLugarDaFonte(ctx, deps) {
  await abrirComORelogioParado(ctx, deps);
  await ocultarOPadrao(ctx, deps);
  await fontes(ctx, 'controlarCaptura("segurar")');
  await adicionarPeloMenu(ctx, deps, 'Câmera (só vídeo)');
  await acomodarEmFaixas(ctx, ['Câmera']);
  const passos = [await lerAvisos(ctx, ['Câmera'], 'a câmera espera a permissão')];
  await fontes(ctx, 'controlarCaptura("recusar")');
  await adicionarPeloMenu(ctx, deps, 'Câmera (só vídeo)');
  await acomodarEmFaixas(ctx, ['Câmera', 'Câmera 2']);
  passos.push(await lerAvisos(ctx, ['Câmera', 'Câmera 2'], 'a segunda câmera foi recusada'));
  await fontes(ctx, `responderCanal(${argumentos('screen-recorder:get-sources', [])})`);
  await adicionarPeloMenu(ctx, deps, 'Captura de Tela');
  await acomodarEmFaixas(ctx, ['Câmera', 'Câmera 2', 'Captura de Tela']);
  passos.push(await lerAvisos(ctx, ['Câmera', 'Câmera 2', 'Captura de Tela'], 'a tela sem fontes'));
  await fontes(ctx, `adicionar(${argumentos([SEM_ARQUIVO])})`);
  await acomodarEmFaixas(ctx, ['Câmera', 'Câmera 2', 'Captura de Tela', 'sem-imagem']);
  passos.push(await lerAvisos(ctx, ['sem-imagem'], 'o arquivo que não abre mostra o nome'));
  await desenho(ctx, 'marcarArquivoAusente("sem-imagem")');
  await passarTempo(ctx, 100);
  passos.push(await lerAvisos(ctx, ['sem-imagem'], 'o arquivo ausente mostra o aviso'));
  return passos;
}

const estaOCentroEmCor = (ctx, nome, corEsperada) => async () => (await desenho(ctx, `amostrarOItem(${argumentos(nome)})`)).centro === corEsperada;

async function capturaQuePreencheERecorta(ctx, deps) {
  await abrirComORelogioParado(ctx, deps);
  await ocultarOPadrao(ctx, deps);
  await fontes(ctx, 'controlarCaptura("falso")');
  await adicionarPeloMenu(ctx, deps, 'Câmera (só vídeo)');
  await desenho(ctx, `enquadrar(${argumentos('Câmera', { x: 200, y: 300, w: 320, h: 420 }, 0)})`);
  await esperarOQuadro(ctx, estaOCentroEmCor(ctx, 'Câmera', QUADRO_DE_TESTE), 'a câmera falsa não apareceu na prévia');
  const passos = [await lerRetangulo(ctx, 'Câmera', 'a captura larga num quadro alto, recortada')];
  passos.push(await enquadrarEVer(ctx, 'Câmera', { frame: { x: 200, y: 300, w: 320, h: 420 }, rot: 40 }, 'a mesma captura girada 40 graus'));
  await desenho(ctx, `enquadrar(${argumentos('Câmera', { x: 60, y: 500, w: 600, h: 120 }, 0)})`);
  passos.push(await lerRetangulo(ctx, 'Câmera', 'a captura num quadro baixo e largo'));
  return passos;
}

async function selecionar(ctx, deps, nome) {
  await clicarNoItem(ctx, deps, 'item', nome);
  await passarTempo(ctx, 100);
}

async function lerAlcas(ctx, rotulo) {
  return { passo: rotulo, amostras: await desenho(ctx, `amostrarAsAlcas(${argumentos('Cor')})`) };
}

async function alcasDaSelecao(ctx, deps) {
  await abrirComORelogioParado(ctx, deps);
  await ocultarOPadrao(ctx, deps);
  await adicionarPeloMenu(ctx, deps, 'Cor');
  await desenho(ctx, `pintarItem(${argumentos('Cor', { color: '#2266cc' })})`);
  await desenho(ctx, `enquadrar(${argumentos('Cor', { x: 140, y: 300, w: 400, h: 300 }, 30)})`);
  await selecionar(ctx, deps, 'Cor');
  const passos = [await lerAlcas(ctx, 'selecionada e livre, girada 30 graus')];
  await clicarNoItem(ctx, deps, 'lock', 'Cor');
  await passarTempo(ctx, 100);
  passos.push(await lerAlcas(ctx, 'bloqueada: só a moldura, em âmbar'));
  await clicarNoItem(ctx, deps, 'lock', 'Cor');
  await desenho(ctx, `enquadrar(${argumentos('Cor', { x: 140, y: 300, w: 400, h: 300 }, 0)})`);
  await passarTempo(ctx, 100);
  passos.push(await lerAlcas(ctx, 'livre de novo, sem girar'));
  await desenho(ctx, `enquadrar(${argumentos('Cor', { x: 140, y: 300, w: 400, h: 300 }, 90)})`);
  await passarTempo(ctx, 100);
  passos.push(await lerAlcas(ctx, 'girada 90 graus'));
  await clicarNoItem(ctx, deps, 'eye', 'Cor');
  await passarTempo(ctx, 100);
  passos.push(await lerAlcas(ctx, 'oculta: nem o item nem a moldura'));
  await clicarNoItem(ctx, deps, 'eye', 'Cor');
  await avaliar(ctx.cdp, 'window.camLive.state().R.sel = null');
  await passarTempo(ctx, 100);
  passos.push(await lerAlcas(ctx, 'visível e sem seleção'));
  return passos;
}

async function contar(ctx, rotulo, milissegundos) {
  await desenho(ctx, 'zerarContagens()');
  await passarTempo(ctx, milissegundos);
  const { quadros, atraso } = await desenho(ctx, 'lerDesenho()');
  return { passo: rotulo, quadros, atraso };
}

async function definirNoEstado(ctx, expressao) {
  await avaliar(ctx.cdp, `window.camLive.state().${expressao}`);
}

async function ritmoDoLaco(ctx, deps) {
  await abrirComORelogioParado(ctx, deps);
  const passos = [await contar(ctx, 'aberta, 30 quadros por segundo', 1000)];
  await definirNoEstado(ctx, 'P.video.fps = 60');
  passos.push(await contar(ctx, 'a 60 quadros por segundo', 1000));
  await definirNoEstado(ctx, 'R.streaming = true');
  passos.push(await contar(ctx, 'transmitindo para o iPhone: no máximo 30', 1000));
  await definirNoEstado(ctx, 'R.streaming = false');
  await deps.clicarEEsperar(ctx, '[data-act="min"]');
  passos.push(await contar(ctx, 'minimizada: desenha a saída e não a prévia', 1000));
  await deps.clicarEEsperar(ctx, '[data-act="min"]');
  passos.push(await contar(ctx, 'restaurada: a prévia volta', 1000));
  await desenho(ctx, 'saltar(500)');
  passos.push(await contar(ctx, 'o relógio saltou 500 ms: os quadros atrasados são contados', 100));
  await deps.clicarEEsperar(ctx, '[data-act="close"]');
  passos.push(await contar(ctx, 'fechada: o laço para', 1000));
  await avaliar(ctx.cdp, 'window.camLive.open(); window.camLive.close(); window.camLive.open()');
  passos.push(await contar(ctx, 'aberta, fechada e aberta antes do quadro: um laço só', 1000));
  return passos;
}

const nivelEstavel = (ctx) => {
  let anterior = null;
  return async () => {
    const atual = await desenho(ctx, 'nivelDoMixer()');
    const parado = anterior !== null && Math.abs(atual - anterior) < 0.01;
    anterior = atual;
    await pausa(ESPERA_DO_NIVEL_MS);
    return parado;
  };
};

async function lerMedidores(ctx, rotulo) {
  await passarTempo(ctx, 100);
  return { passo: rotulo, medidores: await desenho(ctx, 'medidores()') };
}

async function medidorDeAudio(ctx, deps) {
  await abrirComORelogioParado(ctx, deps);
  const passos = [await lerMedidores(ctx, 'sem áudio: os medidores no zero')];
  await fontes(ctx, `adicionar(${argumentos([TOM])})`);
  await aguardar(async () => (await desenho(ctx, 'nivelDoMixer()')) > SEM_AUDIO_EM_DB, 'o tom não começou a tocar');
  await aguardar(nivelEstavel(ctx), 'o nível do tom não parou de mudar');
  passos.push(await lerMedidores(ctx, 'o tom tocando'));
  await clicarNoItem(ctx, deps, 'mute', 'tone');
  await aguardar(async () => (await desenho(ctx, 'nivelDoMixer()')) <= SILENCIO_EM_DB, 'o tom mudo não chegou ao silêncio');
  passos.push(await lerMedidores(ctx, 'o tom mudo'));
  return passos;
}

async function lerPrevia(ctx, rotulo, anterior) {
  await passarTempo(ctx, 100);
  const { area, ...previa } = await desenho(ctx, 'previaPorFora()');
  const comparacao = anterior ? { maiorQueAntes: area > anterior.area, menorQueAntes: area < anterior.area } : {};
  return { passo: rotulo, previa: { ...previa, ...comparacao }, area };
}

const semAArea = ({ area, ...resto }) => resto;

async function trocarOFormato(ctx, deps, passos) {
  await deps.clicarEEsperar(ctx, '[data-m="fmt"][data-v="pc"]');
  passos.push(await lerPrevia(ctx, 'computador 720p'));
  await deps.clicarEEsperar(ctx, '[data-m="q"][data-v="1080"]');
  passos.push(await lerPrevia(ctx, 'computador 1080p'));
  await deps.clicarEEsperar(ctx, '[data-m="orient"][data-v="port"]');
  passos.push(await lerPrevia(ctx, 'computador em pé'));
}

async function pontoDaAlcaDaJanela(ctx, canto) {
  return avaliar(ctx.cdp, `(() => { const r = document.getElementById('nova-cam-live-host').shadowRoot.querySelector('.rz[data-rz="${canto}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
}

async function arrastarACanto(ctx, canto, deslocamento) {
  const { x, y } = await pontoDaAlcaDaJanela(ctx, canto);
  await moverMouse(ctx.cdp, 'mouseMoved', x, y);
  await moverMouse(ctx.cdp, 'mousePressed', x, y);
  await moverMouse(ctx.cdp, 'mouseMoved', x + deslocamento[0], y + deslocamento[1]);
  await moverMouse(ctx.cdp, 'mouseReleased', x + deslocamento[0], y + deslocamento[1]);
}

async function previaNaCaixa(ctx, deps) {
  await abrirComORelogioParado(ctx, deps);
  const passos = [await lerPrevia(ctx, 'celular em pé')];
  await trocarOFormato(ctx, deps, passos);
  await arrastarACanto(ctx, 'se', [90, 60]);
  passos.push(await lerPrevia(ctx, 'a janela ficou maior', passos[passos.length - 1]));
  await arrastarACanto(ctx, 'se', [-120, -150]);
  passos.push(await lerPrevia(ctx, 'a janela ficou menor', passos[passos.length - 1]));
  await deps.clicarEEsperar(ctx, '[data-act="min"]');
  await deps.clicarEEsperar(ctx, '[data-act="min"]');
  passos.push(await lerPrevia(ctx, 'minimizou e restaurou', passos[passos.length - 1]));
  return passos.map(semAArea);
}

const cenasDoDesenho = (deps) => [
  { nome: 'desenho: o Padrão de teste, a barra que anda e a hora', roteiro: (ctx) => padraoDeTeste(ctx, deps) },
  { nome: 'desenho: a cor girada e recortada no quadro', roteiro: (ctx) => corGirada(ctx, deps) },
  { nome: 'desenho: a foto e o vídeo esticados no quadro', roteiro: (ctx) => fotoEVideoEsticados(ctx, deps) },
  { nome: 'desenho: o aviso no lugar da fonte', roteiro: (ctx) => avisoNoLugarDaFonte(ctx, deps) },
  { nome: 'desenho: a captura preenche o quadro e é recortada', roteiro: (ctx) => capturaQuePreencheERecorta(ctx, deps) },
  { nome: 'desenho: as alças e a moldura da seleção', roteiro: (ctx) => alcasDaSelecao(ctx, deps) },
  { nome: 'desenho: o ritmo do laço e os quadros atrasados', roteiro: (ctx) => ritmoDoLaco(ctx, deps) },
  { nome: 'desenho: os medidores de áudio', roteiro: (ctx) => medidorDeAudio(ctx, deps) },
  { nome: 'desenho: a prévia cabe na caixa da janela', roteiro: (ctx) => previaNaCaixa(ctx, deps) },
];

module.exports = { cenasDoDesenho };
