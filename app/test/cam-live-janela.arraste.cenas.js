'use strict';

const { item, estudo, quadro } = require('./cam-live-janela.paineis.cenas');
const {
  interacao, paineis, abrir, passar, apertar, arrastarAte, soltar, clicarNaPrevia, ler, esperarOSalvamento,
} = require('./cam-live-janela.interacao.palco');

const ITENS_SOBREPOSTOS = [
  item('baixo', 'color', 'Baixo', { frame: quadro(100, 100, 300, 300) }),
  item('cima', 'color', 'Cima', { frame: quadro(250, 250, 300, 300), color: '#cc6622' }),
  item('oculto', 'color', 'Oculto', { frame: quadro(400, 700, 200, 200), visible: false }),
  item('travado', 'color', 'Travado', { frame: quadro(50, 800, 200, 200), locked: true }),
  item('som', 'audio', 'Som', { frame: null, path: 'tom.wav' }),
];

const QUADRO_DO_ITEM = quadro(250, 250, 300, 300);
const ALCAS = ['nw', 'ne', 'se', 'sw', 'n', 'e', 's', 'w'];
const DESLOCAMENTO_DO_CANTO = [12, 5];
const DESLOCAMENTOS_DA_BORDA = { n: [3, -8], e: [10, 2], s: [-2, 9], w: [-7, 1] };
const RAIO_DO_GIRO = 220;

const documentoComUmItem = (extras = {}) => estudo([item('cima', 'color', 'Cima', { frame: QUADRO_DO_ITEM, ...extras })]);
const definirDoItem = (ctx, campo, valor) => interacao(ctx, 'definir', `P.scenes.0.items.0.${campo}`, valor);
const pontoDaPrevia = (ctx, x, y) => interacao(ctx, 'pontoDaPrevia', x, y);

async function restaurarOItem(ctx, rot = 0) {
  await definirDoItem(ctx, 'frame', QUADRO_DO_ITEM);
  await definirDoItem(ctx, 'rot', rot);
}

async function selecionarEMostrarAsAlcas(ctx) {
  await clicarNaPrevia(ctx, await interacao(ctx, 'pontoDeslocadoDoCentro', 'cima', 0, 0));
}

async function clicarEEscolher(ctx, passo, x, y) {
  await clicarNaPrevia(ctx, await pontoDaPrevia(ctx, x, y));
  return ler(ctx, passo);
}

async function escolherPeloClique(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_SOBREPOSTOS));
  const passos = [await ler(ctx, 'nada selecionado')];
  passos.push(await clicarEEscolher(ctx, 'só o item de baixo está ali', 120, 120));
  passos.push(await clicarEEscolher(ctx, 'na sobreposição vale o item de cima', 300, 300));
  passos.push(await clicarEEscolher(ctx, 'o vazio desmarca', 650, 50));
  passos.push(await clicarEEscolher(ctx, 'o item oculto não recebe o clique', 500, 800));
  passos.push(await clicarEEscolher(ctx, 'o item bloqueado é escolhido', 100, 900));
  return passos;
}

async function arrastarSemMover(ctx, passo, ponto) {
  await apertar(ctx, ponto);
  await arrastarAte(ctx, { x: ponto.x + 40, y: ponto.y + 30 });
  await soltar(ctx, { x: ponto.x + 40, y: ponto.y + 30 });
  return ler(ctx, passo);
}

async function bloqueadoNaoSeMove(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_SOBREPOSTOS));
  const ponto = await pontoDaPrevia(ctx, 100, 900);
  const passos = [await arrastarSemMover(ctx, 'arrastar o bloqueado só o escolhe', ponto)];
  await interacao(ctx, 'definir', 'P.scenes.0.items.3.locked', false);
  passos.push(await arrastarSemMover(ctx, 'desbloqueado, ele anda', ponto));
  return passos;
}

async function alcaDaSelecaoVenceOItemDeCima(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_SOBREPOSTOS));
  await clicarNaPrevia(ctx, await pontoDaPrevia(ctx, 120, 120));
  const alca = await interacao(ctx, 'pontoDaAlca', 'baixo', 'se');
  await apertar(ctx, alca);
  const passos = [await ler(ctx, 'apertou a alça que está debaixo do item de cima')];
  await arrastarAte(ctx, { x: alca.x + 30, y: alca.y + 20 });
  passos.push(await ler(ctx, 'o item de baixo cresce, a seleção não muda'));
  await soltar(ctx, { x: alca.x + 30, y: alca.y + 20 });
  passos.push(await ler(ctx, 'soltou'));
  return passos;
}

async function moverPelaPrevia(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_SOBREPOSTOS.map((it) => (it.id === 'cima' ? { ...it, fitMode: 'fit' } : it))));
  const inicio = await interacao(ctx, 'pontoDeslocadoDoCentro', 'cima', 0, 0);
  const passos = [];
  await apertar(ctx, inicio);
  passos.push(await ler(ctx, 'apertou o item'));
  await arrastarAte(ctx, { x: inicio.x + 30, y: inicio.y - 20 });
  passos.push(await ler(ctx, 'arrastando: o quadro anda, o modo ainda não muda'));
  await soltar(ctx, { x: inicio.x + 30, y: inicio.y - 20 });
  passos.push(await ler(ctx, 'soltou: o modo é livre e a posição relativa fica guardada'));
  await esperarOSalvamento(ctx, 1);
  passos.push({ passo: 'o estudo foi guardado depois de soltar', salvamentos: await interacao(ctx, 'salvamentos') });
  return passos;
}

async function cliqueSemMoverSoSalva(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_SOBREPOSTOS.map((it) => (it.id === 'cima' ? { ...it, fitMode: 'fit' } : it))));
  const ponto = await interacao(ctx, 'pontoDeslocadoDoCentro', 'cima', 0, 0);
  await apertar(ctx, ponto);
  await arrastarAte(ctx, ponto);
  await soltar(ctx, ponto);
  const passos = [await ler(ctx, 'o ponteiro não saiu do lugar: o modo continua fit')];
  await esperarOSalvamento(ctx, 1);
  passos.push({ passo: 'mesmo assim o estudo é guardado', salvamentos: await interacao(ctx, 'salvamentos') });
  return passos;
}

async function arrastoQueMudaDeSituacao(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_SOBREPOSTOS));
  const inicio = await interacao(ctx, 'pontoDeslocadoDoCentro', 'cima', 0, 0);
  const passos = [];
  await apertar(ctx, inicio);
  await interacao(ctx, 'definir', 'P.scenes.0.items.1.locked', true);
  await arrastarAte(ctx, { x: inicio.x + 50, y: inicio.y + 50 });
  await soltar(ctx, { x: inicio.x + 50, y: inicio.y + 50 });
  passos.push(await ler(ctx, 'bloqueado no meio do arrasto: o quadro não anda e o modo não muda'));
  await interacao(ctx, 'definir', 'P.scenes.0.items.1.locked', false);
  await apertar(ctx, inicio);
  await interacao(ctx, 'removerItem', 'cima');
  await arrastarAte(ctx, { x: inicio.x + 50, y: inicio.y + 50 });
  await soltar(ctx, { x: inicio.x + 50, y: inicio.y + 50 });
  passos.push(await ler(ctx, 'o item sumiu no meio do arrasto: nada quebra'));
  return passos;
}

async function girarAte(ctx, graus, shift) {
  const alvo = await interacao(ctx, 'pontoNoAngulo', 'cima', graus, RAIO_DO_GIRO);
  await arrastarAte(ctx, alvo, { shift });
  return { alvo, shift };
}

const GIROS_LIVRES = [37, 88.5, 91.9, 94, 180.5, 182, 270, 200, 355, 92.99];
const GIROS_COM_SHIFT = [37, 52, 100, 177, 183, 268];

async function girarPelaAlca(ctx, deps) {
  await abrir(ctx, deps, documentoComUmItem());
  await selecionarEMostrarAsAlcas(ctx);
  const alca = await interacao(ctx, 'pontoDaAlca', 'cima', 'rot');
  await apertar(ctx, alca);
  const passos = [await ler(ctx, 'apertou a alça de girar: o cursor vira mão fechada')];
  for (const graus of GIROS_LIVRES) {
    await girarAte(ctx, graus, false);
    passos.push(await ler(ctx, `girou até ${graus} graus, sem Shift`));
  }
  for (const graus of GIROS_COM_SHIFT) {
    await girarAte(ctx, graus, true);
    passos.push(await ler(ctx, `girou até ${graus} graus, com Shift`));
  }
  await soltar(ctx, alca);
  passos.push(await ler(ctx, 'soltou: o cursor volta e o modo é livre'));
  return passos;
}

async function girarOItemJaGirado(ctx, deps) {
  await abrir(ctx, deps, documentoComUmItem({ rot: 40 }));
  await selecionarEMostrarAsAlcas(ctx);
  const alca = await interacao(ctx, 'pontoDaAlca', 'cima', 'rot');
  await apertar(ctx, alca);
  await girarAte(ctx, 130, false);
  const passos = [await ler(ctx, 'o item já girado em 40 gira até 130')];
  await soltar(ctx, alca);
  return passos;
}

async function redimensionarPelaAlca(ctx, nome, [dx, dy], shift) {
  const alca = await interacao(ctx, 'pontoDaAlca', 'cima', nome);
  await apertar(ctx, alca, { shift });
  await arrastarAte(ctx, { x: alca.x + dx, y: alca.y + dy }, { shift });
  const meio = await ler(ctx, `${nome}: arrastando`, { shift });
  await soltar(ctx, { x: alca.x + dx, y: alca.y + dy }, { shift });
  return meio;
}

async function redimensionarCadaAlca(ctx, deps) {
  await abrir(ctx, deps, documentoComUmItem());
  await selecionarEMostrarAsAlcas(ctx);
  const passos = [];
  for (const nome of ALCAS) {
    await restaurarOItem(ctx);
    const deslocamento = DESLOCAMENTOS_DA_BORDA[nome] || DESLOCAMENTO_DO_CANTO;
    passos.push(await redimensionarPelaAlca(ctx, nome, deslocamento, false));
    passos.push(await ler(ctx, `${nome}: soltou`));
  }
  return passos;
}

async function redimensionarOsCantosComShift(ctx, deps) {
  await abrir(ctx, deps, documentoComUmItem());
  await selecionarEMostrarAsAlcas(ctx);
  const passos = [];
  for (const nome of ['nw', 'ne', 'se', 'sw']) {
    await restaurarOItem(ctx);
    passos.push(await redimensionarPelaAlca(ctx, nome, DESLOCAMENTO_DO_CANTO, true));
  }
  return passos;
}

async function redimensionarEncolhendo(ctx, deps) {
  await abrir(ctx, deps, documentoComUmItem());
  await selecionarEMostrarAsAlcas(ctx);
  const passos = [];
  for (const [nome, deslocamento, shift] of [['se', [-400, -400], false], ['se', [-400, -400], true], ['e', [-600, 0], false], ['n', [0, 600], false], ['nw', [500, 500], false]]) {
    await restaurarOItem(ctx);
    passos.push(await redimensionarPelaAlca(ctx, nome, deslocamento, shift));
  }
  return passos;
}

async function redimensionarComOItemGirado(ctx, deps) {
  await abrir(ctx, deps, documentoComUmItem());
  await selecionarEMostrarAsAlcas(ctx);
  const passos = [];
  for (const [graus, nome, shift] of [[30, 'se', false], [30, 'e', false], [90, 'n', false], [-120, 'nw', true], [200, 's', false]]) {
    await restaurarOItem(ctx, graus);
    passos.push(await redimensionarPelaAlca(ctx, nome, DESLOCAMENTO_DO_CANTO, shift));
  }
  return passos;
}

async function redimensionarQuadroSemTamanho(ctx, deps) {
  await abrir(ctx, deps, documentoComUmItem());
  await selecionarEMostrarAsAlcas(ctx);
  await definirDoItem(ctx, 'frame', quadro(300, 300, 0, 0));
  const alca = await interacao(ctx, 'pontoDaAlca', 'cima', 'se');
  await apertar(ctx, alca);
  await arrastarAte(ctx, { x: alca.x + 40, y: alca.y + 30 });
  const passos = [await ler(ctx, 'o quadro sem largura nem altura cresce sem manter a proporção')];
  await soltar(ctx, alca);
  return passos;
}

async function cursorSobreAsAlcas(ctx, deps) {
  await abrir(ctx, deps, documentoComUmItem());
  await selecionarEMostrarAsAlcas(ctx);
  const passos = [];
  for (const rotacao of [0, 30, 100]) {
    await restaurarOItem(ctx, rotacao);
    for (const nome of ['rot', ...ALCAS]) {
      await passar(ctx, await interacao(ctx, 'pontoDaAlca', 'cima', nome));
      passos.push(await ler(ctx, `girado ${rotacao}: o cursor sobre ${nome}`));
    }
  }
  return passos;
}

async function cursorDentroEFora(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_SOBREPOSTOS));
  await clicarNaPrevia(ctx, await pontoDaPrevia(ctx, 300, 300));
  const passos = [];
  for (const [passo, x, y] of [['dentro do item escolhido', 400, 400], ['fora de tudo', 650, 50], ['dentro de outro item', 150, 150]]) {
    await passar(ctx, await pontoDaPrevia(ctx, x, y));
    passos.push(await ler(ctx, passo));
  }
  return passos;
}

async function cursorSemAlcas(ctx, deps) {
  await abrir(ctx, deps, documentoComUmItem());
  await selecionarEMostrarAsAlcas(ctx);
  const passos = [];
  for (const [campo, valor] of [['locked', true], ['visible', false]]) {
    await definirDoItem(ctx, campo, valor);
    await passar(ctx, await interacao(ctx, 'pontoDeslocadoDoCentro', 'cima', 0, 0));
    passos.push(await ler(ctx, `com ${campo} igual a ${valor} o cursor fica sem forma`));
    await definirDoItem(ctx, campo, !valor);
  }
  await paineis(ctx, 'definir', 'R.sel', null);
  await passar(ctx, await interacao(ctx, 'pontoDeslocadoDoCentro', 'cima', 0, 0));
  passos.push(await ler(ctx, 'sem seleção o cursor fica sem forma'));
  return passos;
}

function cenasDoArraste(deps) {
  return [
    ['arraste: o clique escolhe o item de cima, o vazio desmarca e o oculto não conta', escolherPeloClique],
    ['arraste: o item bloqueado só é escolhido', bloqueadoNaoSeMove],
    ['arraste: a alça da seleção vence o item que está por cima', alcaDaSelecaoVenceOItemDeCima],
    ['arraste: mover pela prévia', moverPelaPrevia],
    ['arraste: o clique sem mover só guarda o estudo', cliqueSemMoverSoSalva],
    ['arraste: bloquear ou remover o item no meio do arrasto', arrastoQueMudaDeSituacao],
    ['arraste: girar pela alça, com o ímã dos 90 graus e com Shift', girarPelaAlca],
    ['arraste: girar o item que já está girado', girarOItemJaGirado],
    ['arraste: redimensionar por cada alça', redimensionarCadaAlca],
    ['arraste: redimensionar os cantos com Shift', redimensionarOsCantosComShift],
    ['arraste: redimensionar até o tamanho mínimo', redimensionarEncolhendo],
    ['arraste: redimensionar com o item girado', redimensionarComOItemGirado],
    ['arraste: redimensionar um quadro sem tamanho', redimensionarQuadroSemTamanho],
    ['arraste: o cursor sobre cada alça', cursorSobreAsAlcas],
    ['arraste: o cursor dentro e fora dos itens', cursorDentroEFora],
    ['arraste: o cursor sem alças', cursorSemAlcas],
  ].map(([nome, funcao]) => ({ nome, compactar: true, roteiro: (ctx) => funcao(ctx, deps) }));
}

module.exports = { cenasDoArraste };
