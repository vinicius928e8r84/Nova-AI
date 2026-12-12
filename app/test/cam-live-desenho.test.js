'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIST = path.join(__dirname, '..', 'dist');
const MODULOS = ['cam-live-geometria.js', 'cam-live-desenho.js'];
const HORA_DO_RELOGIO = '12:34:56';

const arredondar = (valor) => (typeof valor === 'number' ? Math.round(valor * 100) / 100 : valor);
const comoDados = (registro) => registro.map((chamada) => chamada.map(arredondar));
const chamadasDe = (registro, nome) => comoDados(registro.filter(([chamada]) => chamada === nome));
const atribuicoesDe = (registro, nome) => registro.filter(([chamada]) => chamada === `${nome}=`).map(([, valor]) => valor);

function criarDesenhista() {
  const registro = [];
  const degrade = { addColorStop: (...argumentos) => registro.push(['addColorStop', ...argumentos]) };
  const g = new Proxy({}, {
    get: (_, nome) => (...argumentos) => {
      registro.push([nome, ...argumentos.map((valor) => (valor && valor.nomeDoCaminho) || valor)]);
      return nome === 'createLinearGradient' ? degrade : undefined;
    },
    set: (_, nome, valor) => { registro.push([`${nome}=`, valor === degrade ? 'degradê' : valor]); return true; },
  });
  return { g, registro };
}

function criarCanvas() {
  const { g, registro } = criarDesenhista();
  return { width: 0, height: 0, isConnected: true, style: {}, getContext: () => g, getBoundingClientRect: () => ({ width: 100 }), g, registro };
}

function criarPagina({ mixer, imperfeicao }) {
  const canvases = [];
  const sandbox = {
    console, Math, Boolean, isFinite,
    Path2D: class { constructor(texto) { this.nomeDoCaminho = `caminho ${texto.slice(0, 3)}`; } },
    Date: class { toLocaleTimeString() { return HORA_DO_RELOGIO; } },
    CamLiveAudio: mixer,
    CamLiveImperfeicao: imperfeicao,
    document: { createElement: () => { const canvas = criarCanvas(); canvases.push(canvas); return canvas; } },
    performance: { now: () => sandbox.agora },
    agora: 0,
    agendados: [],
    setTimeout: (funcao, atraso) => { sandbox.agendados.push({ funcao, atraso }); return sandbox.agendados.length; },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const modulo of MODULOS) vm.runInContext(fs.readFileSync(path.join(DIST, modulo), 'utf8'), sandbox, { filename: modulo });
  return { sandbox, canvases };
}

const item = (campos) => ({ id: campos.name, visible: true, locked: false, rot: 0, frame: { x: 0, y: 0, w: 100, h: 100 }, ...campos });

function montarDesenho({ itens = [], video = { w: 1400, h: 700, fps: 30 }, mixer, imperfeicao, aoAtualizarStatus = () => {}, R = {}, stream = { target: 'rtmp' } } = {}) {
  const { sandbox, canvases } = criarPagina({ mixer, imperfeicao });
  const estado = { P: { video, stream }, itens, enc: null, t0: 0, shadow: null };
  const contexto = {
    R: { open: true, min: false, streaming: false, lagged: 0, srcErr: {}, missing: {}, sel: null, ...R },
    rt: new Map(),
    scene: () => ({ items: estado.itens }),
    findItem: (id) => estado.itens.find((outro) => outro.id === id),
    updateStatsDom: aoAtualizarStatus,
    q: (seletor) => (estado.shadow ? estado.shadow.consultas[seletor] : null),
    get P() { return estado.P; },
    get enc() { return estado.enc; },
    get t0() { return estado.t0; },
    get shadow() { return estado.shadow; },
  };
  const desenho = sandbox.window.CamLiveDesenho(contexto);
  return { contexto, desenho, estado, sandbox, saida: canvases[0] };
}

function rodarUmQuadro(montagem, agora) {
  montagem.sandbox.agora = agora;
  const { funcao } = montagem.sandbox.agendados.shift();
  funcao();
}

test('o quadro de saída ganha o tamanho do formato, fundo preto e só os itens visíveis com quadro, de baixo para cima', () => {
  const { desenho, saida } = montarDesenho({
    itens: [
      item({ name: 'fundo', kind: 'color', color: '#112233', frame: { x: 10, y: 20, w: 300, h: 200 } }),
      item({ name: 'oculta', kind: 'color', color: '#aa0000', visible: false }),
      item({ name: 'sem quadro', kind: 'color', color: '#00aa00', frame: null }),
      item({ name: 'frente', kind: 'color', color: '#445566', frame: { x: 50, y: 60, w: 70, h: 80 } }),
    ],
  });
  desenho.renderFrame();
  assert.deepStrictEqual([saida.width, saida.height], [1400, 700]);
  assert.deepStrictEqual(atribuicoesDe(saida.registro, 'fillStyle'), ['#000', '#112233', '#445566']);
  assert.deepStrictEqual(chamadasDe(saida.registro, 'fillRect'), [['fillRect', 0, 0, 1400, 700], ['fillRect', 10, 20, 300, 200], ['fillRect', 50, 60, 70, 80]]);
});

test('o item sai recortado no quadro, e só o item girado é rodado em torno do centro', () => {
  const { desenho, saida } = montarDesenho({ itens: [item({ name: 'reta', kind: 'color', color: '#111111' }), item({ name: 'torta', kind: 'color', color: '#222222', rot: 90, frame: { x: 100, y: 200, w: 40, h: 20 } })] });
  desenho.renderFrame();
  const nomes = ['save', 'beginPath', 'rect', 'clip', 'restore', 'translate', 'rotate'];
  assert.deepStrictEqual(comoDados(saida.registro.filter(([chamada]) => nomes.includes(chamada))), [
    ['save'], ['beginPath'], ['rect', 0, 0, 100, 100], ['clip'], ['restore'],
    ['save'], ['translate', 120, 210], ['rotate', 1.57], ['translate', -120, -210], ['beginPath'], ['rect', 100, 200, 40, 20], ['clip'], ['restore'],
  ]);
});

test('o Padrão de teste tem sete barras de cor, o degradê, o rodapé com a barra que anda e a hora, tudo na escala da largura', () => {
  const { desenho, saida, sandbox } = montarDesenho({ itens: [item({ name: 'teste', kind: 'test', frame: { x: 0, y: 0, w: 1400, h: 700 } })] });
  sandbox.agora = 5000;
  desenho.renderFrame();
  const retangulos = chamadasDe(saida.registro, 'fillRect');
  assert.deepStrictEqual(retangulos.slice(1, 8), [0, 200, 400, 600, 800, 1000, 1200].map((x) => ['fillRect', x, 0, 201, 476]));
  assert.deepStrictEqual(retangulos.slice(8), [['fillRect', 0, 476, 1400, 119], ['fillRect', 0, 595, 1400, 105], ['fillRect', 656.25, 616, 43.75, 63]]);
  assert.deepStrictEqual(atribuicoesDe(saida.registro, 'fillStyle').slice(1, 8), ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0']);
  assert.deepStrictEqual(chamadasDe(saida.registro, 'fillText'), [['fillText', HORA_DO_RELOGIO, 21.88, 54.69]]);
  assert.deepStrictEqual(atribuicoesDe(saida.registro, 'font').slice(-1), ['30.625px system-ui']);
});

test('a captura sem fonte pronta mostra o aviso: abrindo, com o erro, e o quadro da fonte pronta cobre o item sem sobrar', () => {
  const { desenho, saida, contexto } = montarDesenho({ itens: [item({ name: 'camera', kind: 'camera', frame: { x: 0, y: 0, w: 200, h: 100 } })] });
  desenho.renderFrame();
  assert.deepStrictEqual(chamadasDe(saida.registro, 'fillText'), [['fillText', 'Abrindo fonte…', 100, 50]]);
  contexto.R.srcErr.camera = 'recusado';
  saida.registro.length = 0;
  desenho.renderFrame();
  assert.deepStrictEqual(chamadasDe(saida.registro, 'fillText'), [['fillText', 'Sem sinal: recusado', 100, 50]]);
  const video = { readyState: 2, videoWidth: 100, videoHeight: 100 };
  contexto.rt.set('camera', { video });
  saida.registro.length = 0;
  desenho.renderFrame();
  assert.deepStrictEqual(comoDados(saida.registro.filter(([chamada]) => chamada === 'drawImage')).map(([, , ...medidas]) => medidas), [[0, -50, 200, 200]]);
});

test('a captura que ainda não tem quadro (estado menor que 2) ou não tem imagem continua no aviso', () => {
  const { desenho, saida, contexto } = montarDesenho({ itens: [item({ name: 'tela', kind: 'screen' })] });
  contexto.rt.set('tela', { video: { readyState: 1, videoWidth: 640, videoHeight: 360 } });
  desenho.renderFrame();
  contexto.rt.set('tela', { video: { readyState: 4, videoWidth: 0, videoHeight: 0 } });
  desenho.renderFrame();
  assert.deepStrictEqual(chamadasDe(saida.registro, 'fillText'), [['fillText', 'Abrindo fonte…', 50, 50], ['fillText', 'Abrindo fonte…', 50, 50]]);
  assert.deepStrictEqual(chamadasDe(saida.registro, 'drawImage'), []);
});

test('a foto e o vídeo do arquivo são esticados no quadro, e sem imagem o aviso mostra o nome ou o arquivo ausente', () => {
  const foto = { naturalWidth: 640 };
  const video = { videoWidth: 320 };
  const { desenho, saida, contexto } = montarDesenho({ itens: [item({ name: 'foto', kind: 'image', path: 'foto.png', frame: { x: 5, y: 6, w: 70, h: 80 } })] });
  contexto.rt.set('foto', { img: foto });
  desenho.renderFrame();
  contexto.rt.set('foto', { img: { naturalWidth: 0 }, video });
  desenho.renderFrame();
  assert.deepStrictEqual(saida.registro.filter(([chamada]) => chamada === 'drawImage'), [['drawImage', foto, 5, 6, 70, 80], ['drawImage', video, 5, 6, 70, 80]]);
  contexto.rt.set('foto', { img: { naturalWidth: 0 }, video: { videoWidth: 0 } });
  saida.registro.length = 0;
  desenho.renderFrame();
  contexto.R.missing.foto = true;
  desenho.renderFrame();
  assert.deepStrictEqual(chamadasDe(saida.registro, 'fillText').map(([, texto]) => texto), ['foto', 'Arquivo ausente: foto.png (reabra em Propriedades)']);
  contexto.rt.delete('foto');
  assert.doesNotThrow(() => desenho.renderFrame());
});

test('o aviso escreve centrado no fundo escuro, com o tamanho da letra pela menor medida, e volta ao alinhamento normal', () => {
  const { desenho, saida } = montarDesenho({ itens: [item({ name: 'a', kind: 'image', frame: { x: 0, y: 0, w: 960, h: 480 } }), item({ name: 'b', kind: 'image', frame: { x: 0, y: 0, w: 100, h: 100 } })] });
  desenho.renderFrame();
  assert.deepStrictEqual(atribuicoesDe(saida.registro, 'font'), ['20px system-ui,sans-serif', '12px system-ui,sans-serif']);
  assert.deepStrictEqual(atribuicoesDe(saida.registro, 'textAlign'), ['center', 'start', 'center', 'start']);
  assert.deepStrictEqual(atribuicoesDe(saida.registro, 'fillStyle').filter((cor) => cor.length === 7), ['#1b1d27', '#8b90a6', '#1b1d27', '#8b90a6']);
  assert.deepStrictEqual(chamadasDe(saida.registro, 'fillText'), [['fillText', 'a', 480, 240], ['fillText', 'b', 50, 50]]);
});

test('o laço só começa com a janela aberta ou transmitindo, e pedir de novo não cria outro laço', () => {
  const fechado = montarDesenho({ R: { open: false } });
  fechado.desenho.ensureLoop();
  assert.deepStrictEqual(fechado.sandbox.agendados, []);
  const aberto = montarDesenho();
  aberto.desenho.ensureLoop();
  aberto.desenho.ensureLoop();
  assert.deepStrictEqual(aberto.sandbox.agendados.map(({ atraso }) => atraso), [0]);
  const transmitindo = montarDesenho({ R: { open: false, streaming: true } });
  transmitindo.desenho.ensureLoop();
  assert.deepStrictEqual(transmitindo.sandbox.agendados.map(({ atraso }) => atraso), [0]);
});

test('cada quadro agenda o próximo no ritmo do formato e, ao fechar a janela, o laço para e pode recomeçar', () => {
  const montagem = montarDesenho({ video: { w: 100, h: 50, fps: 40 } });
  montagem.desenho.ensureLoop();
  rodarUmQuadro(montagem, 1000);
  assert.deepStrictEqual(montagem.sandbox.agendados.map(({ atraso }) => atraso), [25]);
  rodarUmQuadro(montagem, 1030);
  assert.deepStrictEqual(montagem.sandbox.agendados.map(({ atraso }) => atraso), [20]);
  montagem.contexto.R.open = false;
  rodarUmQuadro(montagem, 1050);
  assert.deepStrictEqual(montagem.sandbox.agendados, []);
  montagem.contexto.R.open = true;
  montagem.desenho.ensureLoop();
  assert.deepStrictEqual(montagem.sandbox.agendados.map(({ atraso }) => atraso), [0]);
});

test('transmitindo para o iPhone o ritmo passa de 30 quadros por segundo, e para o RTMP segue o formato', () => {
  const iphone = montarDesenho({ video: { w: 100, h: 50, fps: 60 }, stream: { target: 'iphone' }, R: { streaming: true } });
  iphone.desenho.ensureLoop();
  rodarUmQuadro(iphone, 500);
  assert.strictEqual(Math.round(iphone.sandbox.agendados[0].atraso * 100) / 100, 33.33);
  const rtmp = montarDesenho({ video: { w: 100, h: 50, fps: 50 }, stream: { target: 'rtmp' }, R: { streaming: true } });
  rtmp.desenho.ensureLoop();
  rodarUmQuadro(rtmp, 500);
  assert.strictEqual(rtmp.sandbox.agendados[0].atraso, 20);
  const aberto = montarDesenho({ video: { w: 100, h: 50, fps: 60 }, stream: { target: 'iphone' } });
  aberto.desenho.ensureLoop();
  rodarUmQuadro(aberto, 500);
  assert.strictEqual(Math.round(aberto.sandbox.agendados[0].atraso * 100) / 100, 16.67);
});

test('o quadro atrasado é contado pelos quadros que passaram e o ritmo recomeça dali', () => {
  const montagem = montarDesenho({ video: { w: 100, h: 50, fps: 20 } });
  montagem.desenho.ensureLoop();
  rodarUmQuadro(montagem, 1000);
  rodarUmQuadro(montagem, 1050 + 160);
  assert.strictEqual(montagem.contexto.R.lagged, 3);
  assert.strictEqual(montagem.sandbox.agendados[0].atraso, 50);
  montagem.desenho.reiniciarRitmo();
  rodarUmQuadro(montagem, 1300);
  assert.strictEqual(montagem.contexto.R.lagged, 3);
  assert.strictEqual(montagem.sandbox.agendados[0].atraso, 50);
});

test('o laço manda o quadro de saída ao codificador com o tempo em microssegundos desde o início, e o status é atualizado a cada quadro', () => {
  const enviados = [];
  const atualizacoes = [];
  const montagem = montarDesenho({ R: { streaming: true }, aoAtualizarStatus: (agora) => atualizacoes.push(agora) });
  montagem.estado.enc = { push: (canvas, microssegundos) => enviados.push([canvas === montagem.saida, microssegundos]) };
  montagem.estado.t0 = 400.5;
  montagem.desenho.ensureLoop();
  rodarUmQuadro(montagem, 1000);
  assert.deepStrictEqual(enviados, [[true, 599500]]);
  assert.deepStrictEqual(atualizacoes, [1000]);
  montagem.estado.enc = null;
  rodarUmQuadro(montagem, 1040);
  montagem.contexto.R.streaming = false;
  montagem.estado.enc = { push: () => enviados.push('fora de hora') };
  rodarUmQuadro(montagem, 1080);
  assert.deepStrictEqual([enviados.length, atualizacoes], [1, [1000, 1040, 1080]]);
});

function montarUsb({ pedida, video, stream = { target: 'iphone' }, streaming = true, imperfeicao, imperfeicaoDoUsb = null }) {
  const enviados = [];
  const montagem = montarDesenho({ video, stream, imperfeicao, itens: [item({ name: 'fundo', kind: 'color', color: '#112233', frame: { x: 0, y: 0, w: 100, h: 50 } })], R: { streaming } });
  montagem.contexto.itemNoTamanho = (itemDoEstudo, largura, altura) => ({ ...itemDoEstudo, frame: { x: 0, y: 0, w: largura, h: altura } });
  montagem.contexto.proporcaoPedida = pedida;
  montagem.contexto.imperfeicaoDoUsb = imperfeicaoDoUsb;
  montagem.estado.enc = { push: (canvas) => enviados.push(canvas) };
  montagem.desenho.ensureLoop();
  rodarUmQuadro(montagem, 1000);
  return { ...montagem, enviados };
}

test('pelo USB com a proporção pedida diferente, o codificador recebe outro quadro, na proporção e na mesma área, e a prévia segue no formato do estudo', () => {
  const { enviados, saida } = montarUsb({ pedida: { w: 1080, h: 1920 }, video: { w: 1400, h: 700, fps: 30 } });
  assert.strictEqual(enviados.length, 1);
  assert.notStrictEqual(enviados[0], saida);
  assert.deepStrictEqual([enviados[0].width, enviados[0].height], [742, 1320]);
  assert.deepStrictEqual([saida.width, saida.height], [1400, 700]);
  assert.deepStrictEqual(chamadasDe(enviados[0].registro, 'fillRect'), [['fillRect', 0, 0, 742, 1320], ['fillRect', 0, 0, 742, 1320]]);
});

test('a proporção pedida igual à do estudo, ausente, ou fora do USB, deixa o quadro de saída como está', () => {
  for (const caso of [
    { pedida: { w: 700, h: 350 }, video: { w: 1400, h: 700, fps: 30 } },
    { pedida: null, video: { w: 1400, h: 700, fps: 30 } },
    { pedida: { w: 1080, h: 1920 }, video: { w: 1400, h: 700, fps: 30 }, stream: { target: 'rtmp' } },
    { pedida: { w: 1080, h: 1920 }, video: { w: 1400, h: 700, fps: 30 }, streaming: false },
  ]) {
    const { enviados, saida } = montarUsb(caso);
    assert.deepStrictEqual(enviados.length ? enviados[0] === saida : true, true, JSON.stringify(caso));
  }
});

function imperfeicaoDeMentira() {
  const pedidos = [];
  const imperfeita = { nome: 'quadro imperfeito' };
  return { pedidos, imperfeita, criar: () => ({ aplicar: (canvas, parametros) => { pedidos.push({ canvas, parametros }); return imperfeita; } }) };
}

test('pelo USB com a imperfeição da sessão, o codificador recebe o quadro já no tamanho pedido passado pela imperfeição', () => {
  const imperfeicao = imperfeicaoDeMentira(), parametros = { semente: 7, camera: 'traseira', apoio: 'suporte' };
  const { enviados } = montarUsb({ pedida: { w: 1080, h: 1920 }, video: { w: 1400, h: 700, fps: 30 }, imperfeicao, imperfeicaoDoUsb: parametros });
  assert.deepStrictEqual(enviados, [imperfeicao.imperfeita]);
  assert.strictEqual(imperfeicao.pedidos.length, 1);
  assert.deepStrictEqual([imperfeicao.pedidos[0].canvas.width, imperfeicao.pedidos[0].canvas.height], [742, 1320]);
  assert.strictEqual(imperfeicao.pedidos[0].parametros, parametros);
});

test('sem parâmetros da sessão, fora do USB ou sem o módulo, o quadro vai ao codificador sem imperfeição', () => {
  const parametros = { semente: 7, camera: 'traseira', apoio: 'suporte' };
  for (const caso of [
    { imperfeicaoDoUsb: null },
    { imperfeicaoDoUsb: parametros, stream: { target: 'rtmp' } },
  ]) {
    const imperfeicao = imperfeicaoDeMentira();
    const { enviados, saida } = montarUsb({ pedida: null, video: { w: 1400, h: 700, fps: 30 }, imperfeicao, ...caso });
    assert.deepStrictEqual([enviados.every((canvas) => canvas === saida), imperfeicao.pedidos.length], [true, 0], JSON.stringify(caso));
  }
  const { enviados, saida } = montarUsb({ pedida: null, video: { w: 1400, h: 700, fps: 30 }, imperfeicaoDoUsb: parametros });
  assert.deepStrictEqual(enviados, [saida]);
});

function criarPrevia({ largura = 1920, altura = 1080, caixa = { clientWidth: 480, clientHeight: 400 } } = {}) {
  const canvas = criarCanvas();
  Object.assign(canvas, { width: largura, height: altura, parentElement: caixa });
  return canvas;
}

test('a prévia copia o tamanho da saída, cabe na caixa mantendo a proporção e só recalcula quando a caixa ou o tamanho mudam', () => {
  const montagem = montarDesenho({ video: { w: 1000, h: 500, fps: 30 } });
  const previa = criarPrevia();
  montagem.desenho.trocarPrevia(previa);
  montagem.desenho.ensureLoop();
  rodarUmQuadro(montagem, 100);
  assert.deepStrictEqual([previa.width, previa.height, previa.style.width, previa.style.height], [1000, 500, '480px', '240px']);
  previa.style.width = '1px';
  rodarUmQuadro(montagem, 140);
  assert.strictEqual(previa.style.width, '1px');
  previa.parentElement = { clientWidth: 300, clientHeight: 100 };
  rodarUmQuadro(montagem, 180);
  assert.deepStrictEqual([previa.style.width, previa.style.height], ['200px', '100px']);
  previa.style.width = '';
  previa.parentElement = { clientWidth: 300, clientHeight: 100 };
  rodarUmQuadro(montagem, 220);
  assert.strictEqual(previa.style.width, '200px');
  const outra = criarPrevia({ caixa: { clientWidth: 300, clientHeight: 100 } });
  outra.style.width = '1px';
  montagem.desenho.trocarPrevia(outra);
  rodarUmQuadro(montagem, 260);
  assert.deepStrictEqual([outra.style.width, outra.style.height], ['200px', '100px']);
});

test('a prévia sem caixa medida, desconectada, ou com a janela minimizada não é desenhada, e uma prévia nova esquece a caixa antiga', () => {
  const montagem = montarDesenho({ video: { w: 1000, h: 500, fps: 30 } });
  const semCaixa = criarPrevia({ caixa: { clientWidth: 0, clientHeight: 300 } });
  const solta = criarPrevia();
  solta.isConnected = false;
  montagem.desenho.ensureLoop();
  montagem.desenho.trocarPrevia(semCaixa);
  rodarUmQuadro(montagem, 100);
  assert.deepStrictEqual([semCaixa.style.width, chamadasDe(semCaixa.registro, 'drawImage').length], [undefined, 1]);
  montagem.desenho.trocarPrevia(solta);
  rodarUmQuadro(montagem, 140);
  assert.deepStrictEqual([chamadasDe(solta.registro, 'drawImage'), solta.width], [[], 1920]);
  const minimizada = criarPrevia();
  montagem.desenho.trocarPrevia(minimizada);
  montagem.contexto.R.min = true;
  rodarUmQuadro(montagem, 180);
  assert.deepStrictEqual(minimizada.registro, []);
  montagem.desenho.trocarPrevia(null);
  montagem.contexto.R.min = false;
  assert.doesNotThrow(() => rodarUmQuadro(montagem, 220));
});

test('o item selecionado e visível ganha a moldura vermelha com as oito alças e a de girar; bloqueado, só a moldura em âmbar', () => {
  const livre = item({ name: 'a', kind: 'color', color: '#112233', rot: 90, frame: { x: 100, y: 200, w: 400, h: 300 } });
  const montagem = montarDesenho({ video: { w: 1000, h: 500, fps: 30 }, itens: [livre], R: { sel: 'a' } });
  const previa = criarPrevia({ largura: 1000, altura: 500, caixa: { clientWidth: 500, clientHeight: 250 } });
  previa.getBoundingClientRect = () => ({ width: 500 });
  montagem.desenho.trocarPrevia(previa);
  montagem.desenho.ensureLoop();
  rodarUmQuadro(montagem, 100);
  assert.deepStrictEqual(chamadasDe(previa.registro, 'strokeRect')[0], ['strokeRect', -200, -150, 400, 300]);
  assert.deepStrictEqual(atribuicoesDe(previa.registro, 'strokeStyle').slice(0, 2), ['#ff3b3b', '#fff']);
  assert.deepStrictEqual(chamadasDe(previa.registro, 'translate')[0], ['translate', 300, 350]);
  assert.deepStrictEqual(chamadasDe(previa.registro, 'rotate'), [['rotate', 1.57]]);
  assert.deepStrictEqual(chamadasDe(previa.registro, 'fillRect').slice(0, 3), [['fillRect', -210, -160, 20, 20], ['fillRect', 190, -160, 20, 20], ['fillRect', 190, 140, 20, 20]]);
  assert.strictEqual(chamadasDe(previa.registro, 'fillRect').length, 8);
  assert.deepStrictEqual(chamadasDe(previa.registro, 'arc'), [['arc', 0, -210, 22, 0, 6.28]]);
  assert.strictEqual(chamadasDe(previa.registro, 'stroke').length, 3);
  livre.locked = true;
  previa.registro.length = 0;
  rodarUmQuadro(montagem, 140);
  assert.deepStrictEqual(atribuicoesDe(previa.registro, 'strokeStyle'), ['#ffb020']);
  assert.deepStrictEqual([chamadasDe(previa.registro, 'fillRect').length, chamadasDe(previa.registro, 'arc').length], [0, 0]);
  livre.visible = false;
  previa.registro.length = 0;
  rodarUmQuadro(montagem, 180);
  assert.deepStrictEqual(chamadasDe(previa.registro, 'strokeRect'), []);
  livre.visible = true;
  montagem.contexto.R.sel = 'inexistente';
  rodarUmQuadro(montagem, 220);
  assert.deepStrictEqual(chamadasDe(previa.registro, 'strokeRect'), []);
});

function criarDoca() {
  const elemento = (largura = '') => ({ firstElementChild: { style: { width: largura } }, dataset: {}, textContent: '' });
  const mestre = elemento();
  const canal = elemento();
  canal.dataset.meter = 'faixa-1';
  const mestreNoDom = elemento();
  mestreNoDom.dataset.meter = 'master';
  const decibeis = { textContent: '-∞ dB' };
  return {
    mestre, canal, decibeis,
    shadow: { consultas: { '[data-meter="master"]': mestre, '[data-mdb]': decibeis }, querySelectorAll: () => [mestreNoDom, canal] },
  };
}

function criarMixerDeNiveis(niveis) {
  return { levels: () => { if (niveis instanceof Error) throw niveis; return niveis; } };
}

test('os medidores seguem o nível do mixer: a largura é o que falta para o topo em 60 dB, e o texto mostra os decibéis ou -∞', () => {
  const doca = criarDoca();
  const mixer = criarMixerDeNiveis({ master: -21.07, channels: { 'faixa-1': -45 } });
  const montagem = montarDesenho({ mixer });
  montagem.estado.shadow = doca.shadow;
  montagem.desenho.cacheMeters();
  montagem.desenho.ensureLoop();
  rodarUmQuadro(montagem, 100);
  assert.deepStrictEqual([doca.mestre.firstElementChild.style.width, doca.decibeis.textContent, doca.canal.firstElementChild.style.width], ['35.1%', '-21 dB', '75.0%']);
  mixer.levels = () => ({ master: -95, channels: {} });
  rodarUmQuadro(montagem, 120);
  assert.strictEqual(doca.decibeis.textContent, '-95 dB');
  mixer.levels = () => ({ master: -99, channels: {} });
  rodarUmQuadro(montagem, 140);
  assert.deepStrictEqual([doca.mestre.firstElementChild.style.width, doca.decibeis.textContent, doca.canal.firstElementChild.style.width], ['100.0%', '-∞ dB', '100.0%']);
  mixer.levels = () => ({ master: -3, channels: { 'faixa-1': 12 } });
  rodarUmQuadro(montagem, 180);
  assert.deepStrictEqual([doca.mestre.firstElementChild.style.width, doca.decibeis.textContent, doca.canal.firstElementChild.style.width], ['5.0%', '-3 dB', '0.0%']);
  mixer.levels = () => ({ master: Infinity, channels: { 'faixa-1': NaN } });
  rodarUmQuadro(montagem, 220);
  assert.deepStrictEqual([doca.mestre.firstElementChild.style.width, doca.canal.firstElementChild.style.width], ['100.0%', '100.0%']);
});

test('os medidores ficam quietos sem mixer, com o mixer quebrado, sem nível, minimizados, depois de limpar ou antes de achar a doca', () => {
  const doca = criarDoca();
  const mixer = criarMixerDeNiveis({ master: -30, channels: {} });
  const montagem = montarDesenho({ mixer });
  montagem.estado.shadow = doca.shadow;
  montagem.desenho.cacheMeters();
  montagem.desenho.ensureLoop();
  mixer.levels = () => { throw new Error('quebrado'); };
  rodarUmQuadro(montagem, 100);
  mixer.levels = () => null;
  rodarUmQuadro(montagem, 140);
  montagem.contexto.R.min = true;
  mixer.levels = () => ({ master: -30, channels: {} });
  rodarUmQuadro(montagem, 180);
  montagem.contexto.R.min = false;
  montagem.desenho.limparMedidores();
  rodarUmQuadro(montagem, 220);
  montagem.estado.shadow = null;
  montagem.desenho.cacheMeters();
  rodarUmQuadro(montagem, 260);
  assert.deepStrictEqual([doca.mestre.firstElementChild.style.width, doca.decibeis.textContent], ['', '-∞ dB']);
  const semMixer = montarDesenho({});
  semMixer.estado.shadow = doca.shadow;
  semMixer.desenho.cacheMeters();
  semMixer.desenho.ensureLoop();
  assert.doesNotThrow(() => rodarUmQuadro(semMixer, 100));
});

test('o medidor só escreve de novo quando o valor muda', () => {
  const doca = criarDoca();
  const mixer = criarMixerDeNiveis({ master: -30, channels: {} });
  const montagem = montarDesenho({ mixer });
  montagem.estado.shadow = doca.shadow;
  montagem.desenho.cacheMeters();
  montagem.desenho.ensureLoop();
  rodarUmQuadro(montagem, 100);
  const escritas = [];
  Object.defineProperty(doca.mestre.firstElementChild.style, 'width', { get: () => '50.0%', set: (valor) => escritas.push(valor) });
  rodarUmQuadro(montagem, 140);
  assert.deepStrictEqual(escritas, []);
  mixer.levels = () => ({ master: -36, channels: {} });
  rodarUmQuadro(montagem, 180);
  assert.deepStrictEqual(escritas, ['60.0%']);
});
