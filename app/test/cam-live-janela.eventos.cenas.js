'use strict';

const { aguardar, avaliar, pausa } = require('./cam-live-janela.palco');
const { item, estudo, quadro } = require('./cam-live-janela.paineis.cenas');
const {
  interacao, paineis, fontes, abrir, ler, esperarOSalvamento,
} = require('./cam-live-janela.interacao.apoio');

const FOTO = ['/fixtures/photo.png', 'photo.png', 'image/png'];
const TOM = ['/fixtures/tone.wav', 'tone.wav', 'audio/wav'];
const LINHA_DO_ITEM = (id) => `[data-m="item"][data-id="${id}"]`;
const TEMPO_DO_DESTAQUE_MS = 220;

const ITENS = [
  item('foto', 'image', 'Foto', { path: 'logo.png', frame: quadro(40, 60, 320, 180) }),
  item('tom', 'audio', 'Tom', { path: 'tom.wav', frame: null, volume: 0.8 }),
  item('cor', 'color', 'Cor', { frame: quadro(100, 400, 200, 200) }),
  item('travada', 'color', 'Travada', { frame: quadro(300, 500, 200, 200), locked: true }),
];

const clicar = (ctx, deps, seletor, texto) => deps.clicarEEsperar(ctx, seletor, texto);
const aviso = (ctx) => interacao(ctx, 'aviso');
const lerR = (ctx, ...campos) => interacao(ctx, 'lerEstado', campos);
const janela = (ctx, deps) => deps.chamar(ctx, 'janela()');

async function lerComAviso(ctx, passo, ...campos) {
  return { ...(await ler(ctx, passo)), aviso: await aviso(ctx), R: await lerR(ctx, ...campos) };
}

async function cliqueQueNaoFazNada(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await clicar(ctx, deps, LINHA_DO_ITEM('cor'));
  const passos = [await lerComAviso(ctx, 'a cor está escolhida', 'sel')];
  await interacao(ctx, 'marcarDesabilitado', '[data-m="src-del"]');
  await clicar(ctx, deps, '[data-m="src-del"]');
  passos.push({ ...(await lerComAviso(ctx, 'o botão desabilitado não remove', 'sel')), itens: await interacao(ctx, 'nomesDosItens') });
  await paineis(ctx, 'definir', 'R.editing', 'foto');
  await paineis(ctx, 'repintar');
  await clicar(ctx, deps, '[data-edit]');
  passos.push(await lerComAviso(ctx, 'clicar no campo de nome não escolhe a linha', 'sel', 'editing'));
  await interacao(ctx, 'clicarEmElementoNovo', { atributos: { 'data-m': 'inexistente' } });
  passos.push(await lerComAviso(ctx, 'uma ação desconhecida não faz nada', 'sel', 'editing'));
  await interacao(ctx, 'clicarEmElementoNovo', { atributos: { 'data-act': 'inexistente', 'data-m': 'src-del' } });
  passos.push({ ...(await lerComAviso(ctx, 'um data-act desconhecido para antes de olhar o data-m', 'sel')), itens: await interacao(ctx, 'nomesDosItens') });
  return passos;
}

async function cliqueQueDestravaOAudio(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await interacao(ctx, 'espiarOAudio');
  await paineis(ctx, 'definir', 'R.needGesture', true);
  await clicar(ctx, deps, '.ostatus');
  const passos = [{ passo: 'um clique retoma o áudio e toca de novo', R: await lerR(ctx, 'needGesture'), audio: await interacao(ctx, 'chamadasDoAudio') }];
  await interacao(ctx, 'audioQueFalha');
  await paineis(ctx, 'definir', 'R.needGesture', true);
  await clicar(ctx, deps, '.ostatus');
  passos.push({ passo: 'o áudio que falha não impede o resto do clique', R: await lerR(ctx, 'needGesture'), audio: await interacao(ctx, 'chamadasDoAudio') });
  await avaliar(ctx.cdp, 'window.CamLiveAudio = null');
  await paineis(ctx, 'definir', 'R.needGesture', true);
  await clicar(ctx, deps, '.ostatus');
  passos.push({ passo: 'sem o módulo de áudio o clique também toca de novo', R: await lerR(ctx, 'needGesture'), audio: await interacao(ctx, 'chamadasDoAudio') });
  await clicar(ctx, deps, '.ostatus');
  passos.push({ passo: 'sem pedido de toque nada muda', R: await lerR(ctx, 'needGesture') });
  return passos;
}

const BOTOES_DE_FORMATO = [
  ['#fbar [data-m="fmt"][data-v="pc"]', 'o formato Computador'], ['#fbar [data-m="q"][data-v="1080"]', 'a qualidade Full HD'], ['#fbar [data-m="orient"][data-v="land"]', 'a orientação deitado'],
];

const lerFormato = async (ctx, deps, passo) => ({ ...(await lerComAviso(ctx, passo)), video: await avaliar(ctx.cdp, 'window.camLive.state().P.video'), formato: (await janela(ctx, deps)).formato });

async function formatoNoAr(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await paineis(ctx, 'definir', 'R.streaming', true);
  await paineis(ctx, 'repintar');
  const passos = [];
  for (const [seletor, rotulo] of BOTOES_DE_FORMATO) {
    await clicar(ctx, deps, seletor);
    passos.push(await lerFormato(ctx, deps, `no ar: ${rotulo} só avisa`));
  }
  await paineis(ctx, 'mudar', '#f-ratio', '4:5');
  passos.push(await lerFormato(ctx, deps, 'no ar: a proporção só avisa'));
  return passos;
}

async function formatoForaDoAr(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const passos = [];
  for (const [seletor, rotulo] of BOTOES_DE_FORMATO) {
    await clicar(ctx, deps, seletor);
    passos.push(await lerFormato(ctx, deps, `parado: ${rotulo} muda sem avisar`));
  }
  await paineis(ctx, 'mudar', '#f-ratio', '4:3');
  passos.push(await lerFormato(ctx, deps, 'parado: a proporção muda sem avisar'));
  return passos;
}

async function reabrirOArquivo(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await fontes(ctx, 'interceptarEscolha');
  await clicar(ctx, deps, LINHA_DO_ITEM('foto'));
  await clicar(ctx, deps, '[data-m="src-props"]');
  const passos = [{ ...(await lerComAviso(ctx, 'as propriedades da foto sem o arquivo', 'missing', 'modal')), janela: (await janela(ctx, deps)).modal }];
  await clicar(ctx, deps, '[data-m="modal-reopen"]');
  passos.push({ passo: 'pediu a escolha de uma foto', pedidos: await fontes(ctx, 'pedidosDeEscolha') });
  await fontes(ctx, 'escolher', 0, [FOTO]);
  await aguardar(async () => (await fontes(ctx, 'guardados')).length > 0, 'o arquivo não foi guardado');
  passos.push({ ...(await lerComAviso(ctx, 'escolheu a foto: o nome entra e o aviso de ausente sai', 'missing', 'modal')), janela: (await janela(ctx, deps)).modal, guardados: (await fontes(ctx, 'guardados')).length });
  return passos;
}

async function reabrirSemOItem(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await fontes(ctx, 'interceptarEscolha');
  await clicar(ctx, deps, LINHA_DO_ITEM('foto'));
  await clicar(ctx, deps, '[data-m="src-props"]');
  await clicar(ctx, deps, '[data-m="modal-reopen"]');
  await interacao(ctx, 'removerItem', 'foto');
  await fontes(ctx, 'escolher', 0, [FOTO]);
  await pausa(150);
  return [{ ...(await lerComAviso(ctx, 'o item sumiu antes da escolha: nada acontece', 'missing', 'modal')), itens: await interacao(ctx, 'nomesDosItens') }];
}

async function lerTeclas(ctx, passo, ...campos) {
  return { passo, teclas: await interacao(ctx, 'teclasQueChegaram'), R: await lerR(ctx, ...campos) };
}

async function teclarEm(ctx, seletor, tecla) {
  return { alvo: seletor, tecla, ...(await interacao(ctx, 'teclarEm', seletor, tecla)) };
}

async function tecladoForaDosModais(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await interacao(ctx, 'observarTeclas');
  const passos = [];
  for (const tecla of ['a', 'Escape', 'Enter']) {
    passos.push({ ...(await teclarEm(ctx, 'documento', tecla)), ...(await lerTeclas(ctx, `sem modal, a tecla ${tecla} segue para o app`, 'modal', 'editing')) });
  }
  await clicar(ctx, deps, '[data-m="settings"]');
  for (const [seletor, tecla] of [['#f-br', 'a'], ['#f-target', 'Enter'], ['#f-dyn', 'Enter'], ['#f-br', 'Tab']]) {
    passos.push({ ...(await teclarEm(ctx, seletor, tecla)), ...(await lerTeclas(ctx, `com o modal, ${tecla} em ${seletor} não segue para o app`, 'modal')) });
  }
  return passos;
}

async function tecladoNoCampoDeNome(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await interacao(ctx, 'observarTeclas');
  await paineis(ctx, 'definir', 'R.editing', 'cor');
  await paineis(ctx, 'repintar');
  const passos = [];
  for (const tecla of ['a', 'Tab', 'Escape']) {
    passos.push({ ...(await teclarEm(ctx, '[data-edit]', tecla)), ...(await lerTeclas(ctx, `no campo de nome, ${tecla} não segue para o app`, 'editing')) });
  }
  return passos;
}

async function duploCliqueNaJanela(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const passos = [];
  for (const [seletor, rotulo] of [[`${LINHA_DO_ITEM('cor')} .oic`, 'no ícone do olho'], ['.ostatus', 'fora das linhas'], [`${LINHA_DO_ITEM('cor')} .nm`, 'no nome']]) {
    passos.push({ passo: `duplo clique ${rotulo}`, ...(await interacao(ctx, 'duploCliqueEm', seletor)) });
  }
  passos.push({ passo: 'duplo clique no campo de nome aberto', ...(await interacao(ctx, 'duploCliqueEm', '[data-edit]')) });
  return passos;
}

async function menuDeContextoForaDasLinhas(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const passos = [];
  for (const [seletor, rotulo] of [['.ostatus', 'na barra de estado'], ['#cv', 'na prévia'], [`${LINHA_DO_ITEM('cor')} .nm`, 'no nome de um item']]) {
    passos.push({ passo: `botão direito ${rotulo}`, ...(await interacao(ctx, 'contextoEm', seletor)) });
    await paineis(ctx, 'apertarFora');
  }
  return passos;
}

async function escolherNoMenu(ctx, deps, rotulo) {
  await paineis(ctx, 'clicarComOBotaoDireito', `${LINHA_DO_ITEM('foto')} .nm`);
  await clicar(ctx, deps, '.ctxm div', rotulo);
}

async function lerOItemDoMenu(ctx, passo, indice = 0) {
  return { ...(await lerComAviso(ctx, passo)), item: (await avaliar(ctx.cdp, `window.camLive.state().P.scenes[0].items[${indice}]`)) };
}

const ENTRADAS_DO_MENU = ['Ajustar', 'Preencher tela', 'Esticar', 'Girar 90°', 'Girar 90°', 'Girar 90°', 'Girar 90°', 'Zerar rotação', 'Bloquear posição', 'Girar 90°', 'Desbloquear posição', 'Ocultar na saída', 'Mostrar na saída'];

async function entradasDoMenuDoItem(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const passos = [];
  for (const rotulo of ENTRADAS_DO_MENU) {
    await escolherNoMenu(ctx, deps, rotulo);
    passos.push(await lerOItemDoMenu(ctx, rotulo));
  }
  return passos;
}

async function menuDoItemSemQuadro(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await paineis(ctx, 'clicarComOBotaoDireito', `${LINHA_DO_ITEM('tom')} .nm`);
  const passos = [{ passo: 'o menu do áudio só tem renomear, propriedades, bloquear, ocultar e remover', menu: (await janela(ctx, deps)).menu }];
  await clicar(ctx, deps, '.ctxm div', 'Bloquear posição');
  passos.push(await lerOItemDoMenu(ctx, 'bloqueou o áudio pelo menu', 1));
  return passos;
}

async function menuDoItemQueSumiu(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await paineis(ctx, 'clicarComOBotaoDireito', `${LINHA_DO_ITEM('cor')} .nm`);
  await interacao(ctx, 'removerItem', 'cor');
  await clicar(ctx, deps, '.ctxm div', 'Renomear');
  return [{ ...(await lerComAviso(ctx, 'o item sumiu com o menu aberto: Renomear ainda abre o campo do id antigo', 'editing')), itens: await interacao(ctx, 'nomesDosItens') }];
}

async function volumeDasLinhas(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const passos = [];
  await paineis(ctx, 'entrada', '[data-vol="tom"]', '35');
  passos.push({ ...(await lerComAviso(ctx, 'mexer no volume muda o item e o rótulo')), volume: await avaliar(ctx.cdp, 'window.camLive.state().P.scenes[0].items[1].volume'), rotulo: (await janela(ctx, deps)).docas.match(/data-volv="tom">([^<]*)</)[1] });
  await esperarOSalvamento(ctx, 1);
  passos.push({ passo: 'o volume é guardado', salvamentos: await interacao(ctx, 'salvamentos') });
  await paineis(ctx, 'mudar', '[data-vol="tom"]', '20');
  await esperarOSalvamento(ctx, 2);
  passos.push({ passo: 'soltar o controle guarda de novo', salvamentos: (await interacao(ctx, 'salvamentos')).vezes });
  await paineis(ctx, 'entrada', '[data-vol="tom"]', '500');
  passos.push({ passo: 'o volume passa de 100 e fica em 100', volume: await avaliar(ctx.cdp, 'window.camLive.state().P.scenes[0].items[1].volume') });
  return passos;
}

async function arrastarArquivos(ctx, tipo, lista, soTexto) {
  const resposta = await interacao(ctx, 'arrastarArquivos', tipo, lista, soTexto);
  await pausa(TEMPO_DO_DESTAQUE_MS);
  return { ...resposta, depois: (await interacao(ctx, 'painel')).classe };
}

async function soltarArquivosNaJanela(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  const passos = [];
  passos.push({ passo: 'passar arquivos por cima destaca a janela', ...(await arrastarArquivos(ctx, 'dragover', [FOTO])) });
  passos.push({ passo: 'passar só texto não destaca', ...(await arrastarArquivos(ctx, 'dragover', [], true)) });
  passos.push({ passo: 'soltar só texto não adiciona', ...(await arrastarArquivos(ctx, 'drop', [], true)), itens: await interacao(ctx, 'nomesDosItens') });
  passos.push({ passo: 'soltar sem arquivos não adiciona', ...(await arrastarArquivos(ctx, 'drop', [])), itens: await interacao(ctx, 'nomesDosItens') });
  passos.push({ passo: 'soltar a foto e o tom adiciona os dois', ...(await arrastarArquivos(ctx, 'drop', [FOTO, TOM])), itens: await interacao(ctx, 'nomesDosItens') });
  return passos;
}

async function soltarArquivosComAJanelaMinimizada(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS));
  await clicar(ctx, deps, '[data-act="min"]');
  const passos = [];
  passos.push({ passo: 'minimizada: passar arquivos não destaca', ...(await arrastarArquivos(ctx, 'dragover', [FOTO])) });
  passos.push({ passo: 'minimizada: soltar não adiciona', ...(await arrastarArquivos(ctx, 'drop', [FOTO])), itens: await interacao(ctx, 'nomesDosItens') });
  return passos;
}

function cenasDosEventos(deps) {
  return [
    ['eventos: o clique ignora o desabilitado, o campo de nome e a ação desconhecida', cliqueQueNaoFazNada],
    ['eventos: o clique retoma o áudio e pede para tocar de novo', cliqueQueDestravaOAudio],
    ['eventos: a barra de formato no ar só avisa', formatoNoAr],
    ['eventos: a barra de formato parada muda o formato', formatoForaDoAr],
    ['eventos: escolher outro arquivo para o item', reabrirOArquivo],
    ['eventos: escolher outro arquivo depois de o item sumir', reabrirSemOItem],
    ['eventos: o teclado fora dos modais segue para o app e dentro deles não', tecladoForaDosModais],
    ['eventos: o teclado no campo de nome', tecladoNoCampoDeNome],
    ['eventos: o duplo clique só renomeia pelo nome', duploCliqueNaJanela],
    ['eventos: o botão direito só abre o menu nas linhas', menuDeContextoForaDasLinhas],
    ['eventos: cada entrada do menu do item', entradasDoMenuDoItem],
    ['eventos: o menu do item sem quadro', menuDoItemSemQuadro],
    ['eventos: o item some com o menu aberto', menuDoItemQueSumiu],
    ['eventos: o volume das linhas', volumeDasLinhas],
    ['eventos: soltar arquivos na janela', soltarArquivosNaJanela],
    ['eventos: soltar arquivos com a janela minimizada', soltarArquivosComAJanelaMinimizada],
  ].map(([nome, funcao]) => ({ nome, compactar: true, roteiro: (ctx) => funcao(ctx, deps) }));
}

module.exports = { cenasDosEventos };
