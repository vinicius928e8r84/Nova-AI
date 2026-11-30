'use strict';

function auxiliaresDoDesenho() {
  const FUNDO_DO_QUADRO = '#000000';
  const BARRAS_DO_PADRAO = 7;
  const SINAIS_DOS_CANTOS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const textos = [];
  const quadros = { saida: 0, previa: 0, ultimoInstante: 0 };
  const fila = [];
  const relogio = { agora: 0, proximo: 1 };
  const raiz = () => document.getElementById('nova-cam-live-host').shadowRoot.querySelector('.root');
  const previa = () => raiz().querySelector('#cv');
  const estado = () => window.camLive.state();
  const itemPorNome = (nome) => estado().P.scenes[0].items.find((item) => item.name === nome);
  const hex = (numero) => numero.toString(16).padStart(2, '0');
  const arredondar = (numero) => Math.round(numero * 100) / 100;

  const cobreOCanvas = (canvas, medidas) => medidas.join() === [0, 0, canvas.width, canvas.height].join();
  const eFundoDoQuadro = (contexto, medidas) => (cobreOCanvas(contexto.canvas, medidas) ? !contexto.canvas.isConnected && contexto.fillStyle === FUNDO_DO_QUADRO : false);

  const espiarOFundo = (proto) => {
    const { fillRect } = proto;
    proto.fillRect = function (x, y, largura, altura) {
      if (eFundoDoQuadro(this, [x, y, largura, altura])) {
        quadros.saida += 1;
        quadros.ultimoInstante = performance.now();
        textos.length = 0;
      }
      return fillRect.call(this, x, y, largura, altura);
    };
  };

  const espiarOTexto = (proto) => {
    const { fillText } = proto;
    proto.fillText = function (texto, x, y) {
      textos.push({ texto, x: arredondar(x), y: arredondar(y), fonte: this.font, alinhamento: this.textAlign });
      return fillText.call(this, texto, x, y);
    };
  };

  const espiarAPrevia = (proto) => {
    const { drawImage } = proto;
    proto.drawImage = function (origem, ...resto) {
      if (this.canvas.isConnected && origem instanceof HTMLCanvasElement) quadros.previa += 1;
      return drawImage.call(this, origem, ...resto);
    };
  };

  const espiarOContexto = () => {
    espiarOFundo(CanvasRenderingContext2D.prototype);
    espiarOTexto(CanvasRenderingContext2D.prototype);
    espiarAPrevia(CanvasRenderingContext2D.prototype);
  };

  const congelarOTexto = (hora) => {
    Date.prototype.toLocaleTimeString = () => hora;
  };

  const instalarORelogio = (inicioEmMs) => {
    relogio.agora = inicioEmMs;
    performance.now = () => relogio.agora;
    window.setTimeout = (funcao, atraso) => {
      const id = relogio.proximo;
      relogio.proximo += 1;
      fila.push({ id, quando: relogio.agora + Math.max(0, Number(atraso) || 0), funcao });
      return id;
    };
    window.clearTimeout = (id) => {
      const posicao = fila.findIndex((timer) => timer.id === id);
      if (posicao >= 0) fila.splice(posicao, 1);
    };
  };

  const proximoVencido = (limite) => {
    fila.sort((a, b) => a.quando - b.quando || a.id - b.id);
    return fila.length && fila[0].quando <= limite ? fila.shift() : null;
  };

  const avancar = (milissegundos) => {
    const limite = relogio.agora + milissegundos;
    for (let timer = proximoVencido(limite); timer; timer = proximoVencido(limite)) {
      relogio.agora = Math.max(relogio.agora, timer.quando);
      timer.funcao();
    }
    relogio.agora = limite;
  };

  const saltar = (milissegundos) => {
    relogio.agora += milissegundos;
  };

  const zerarContagens = () => {
    quadros.saida = 0;
    quadros.previa = 0;
  };

  const cor = (contexto, x, y) => {
    const [vermelho, verde, azul] = contexto.getImageData(Math.round(x), Math.round(y), 1, 1).data;
    return hex(vermelho) + hex(verde) + hex(azul);
  };

  const amostrar = (pontos) => {
    const contexto = previa().getContext('2d');
    return Object.fromEntries(pontos.map(([nome, x, y]) => [nome, cor(contexto, x, y)]));
  };

  const escalaDaPrevia = () => {
    const canvas = previa();
    return canvas.width / Math.max(1, canvas.getBoundingClientRect().width);
  };

  const posicaoDaBarra = () => {
    const { w } = estado().P.video;
    const unidade = w / 1280;
    return arredondar(((quadros.ultimoInstante / 1000) * 120 * unidade) % Math.max(1, w - 40 * unidade));
  };

  const pontosDoPadrao = () => {
    const { w, h } = estado().P.video;
    const unidade = w / 1280;
    const barraQueAnda = posicaoDaBarra();
    const barras = Array.from({ length: BARRAS_DO_PADRAO }, (_, indice) => [`barra ${indice + 1}`, ((indice + 0.5) * w) / BARRAS_DO_PADRAO, h * 0.34]);
    const degrade = [0.1, 0.5, 0.9].map((fracao) => [`degradê ${fracao}`, w * fracao, h * 0.765]);
    return [...barras, ...degrade, ['rodapé', w * 0.02, h * 0.93], ['barra que anda', barraQueAnda + 20 * unidade, h * 0.925], ['antes da barra que anda', barraQueAnda - 20 * unidade, h * 0.925]];
  };

  const noMundo = (item, x, y) => {
    const { frame, rot } = item;
    const angulo = ((rot || 0) * Math.PI) / 180;
    const cx = frame.x + frame.w / 2;
    const cy = frame.y + frame.h / 2;
    return [cx + x * Math.cos(angulo) - y * Math.sin(angulo), cy + x * Math.sin(angulo) + y * Math.cos(angulo)];
  };

  const pontosDoItem = (nome) => {
    const item = itemPorNome(nome);
    const { frame } = item;
    const dentro = SINAIS_DOS_CANTOS.map(([sx, sy]) => [`dentro ${sx},${sy}`, ...noMundo(item, sx * (frame.w / 2 - 14), sy * (frame.h / 2 - 14))]);
    const fora = SINAIS_DOS_CANTOS.map(([sx, sy]) => [`fora ${sx},${sy}`, ...noMundo(item, sx * (frame.w / 2 + 10), sy * (frame.h / 2 + 10))]);
    const cantosDeAntes = SINAIS_DOS_CANTOS.map(([sx, sy]) => [`canto de antes ${sx},${sy}`, frame.x + (sx > 0 ? frame.w : 0), frame.y + (sy > 0 ? frame.h : 0)]);
    return [['centro', ...noMundo(item, 0, 0)], ...dentro, ...fora, ...cantosDeAntes];
  };

  const pontosDasAlcas = (nome) => {
    const item = itemPorNome(nome);
    const { frame } = item;
    const { HANDLES, ROT_OFF } = window.CamLiveGeometria;
    const k = escalaDaPrevia();
    const alcas = HANDLES.flatMap((alca) => {
      const x = (alca.sx * frame.w) / 2;
      const y = (alca.sy * frame.h) / 2;
      return [
        [`alça ${alca.id}`, ...noMundo(item, x, y)],
        [`${alca.id} por fora`, ...noMundo(item, x + alca.sx * 6.4 * k, y + alca.sy * 6.4 * k)],
        [`${alca.id} por dentro`, ...noMundo(item, x - alca.sx * 3 * k, y - alca.sy * 3 * k)],
      ];
    });
    const girar = -frame.h / 2 - ROT_OFF * k;
    return [
      ...alcas, ['moldura em cima', ...noMundo(item, -frame.w / 4, -frame.h / 2)], ['moldura em baixo', ...noMundo(item, frame.w / 4, frame.h / 2)],
      ['alça de girar', ...noMundo(item, 0, girar)], ['alça de girar por fora', ...noMundo(item, 0, girar - 12.5 * k)], ['alça de girar à esquerda', ...noMundo(item, -9.5 * k, girar)],
      ['haste de girar', ...noMundo(item, 0, (girar + 11 * k - frame.h / 2) / 2)],
    ];
  };

  const pontosDoRetangulo = (nome, deslocamento) => {
    const { frame } = itemPorNome(nome);
    return [
      ['canto de dentro', frame.x + deslocamento, frame.y + deslocamento], ['um quarto', frame.x + frame.w / 4, frame.y + frame.h / 4], ['centro', frame.x + frame.w / 2, frame.y + frame.h / 2],
      ['três quartos', frame.x + (frame.w * 3) / 4, frame.y + (frame.h * 3) / 4], ['fora, à esquerda', frame.x - deslocamento, frame.y + frame.h / 2], ['fora, à direita', frame.x + frame.w + deslocamento, frame.y + frame.h / 2],
    ];
  };

  const amostrarOPadrao = () => amostrar(pontosDoPadrao());
  const amostrarOItem = (nome) => amostrar(pontosDoItem(nome));
  const amostrarAsAlcas = (nome) => amostrar(pontosDasAlcas(nome));
  const amostrarORetangulo = (nome, deslocamento) => amostrar(pontosDoRetangulo(nome, deslocamento));

  const enquadrar = (nome, frame, rot) => {
    const item = itemPorNome(nome);
    item.frame = frame;
    item.rot = rot;
  };

  const pintarItem = (nome, campos) => {
    Object.assign(itemPorNome(nome), campos);
  };

  const soltarASelecao = () => {
    estado().R.sel = null;
  };

  const marcarArquivoAusente = (nome) => {
    estado().R.missing[itemPorNome(nome).id] = true;
  };

  const previaPorFora = () => {
    const canvas = previa();
    const caixa = canvas.parentElement;
    const largura = parseFloat(canvas.style.width);
    const altura = parseFloat(canvas.style.height);
    return {
      canvas: [canvas.width, canvas.height],
      proporcao: arredondar(largura / altura),
      cabeNaCaixa: largura <= caixa.clientWidth && altura <= caixa.clientHeight,
      encostaNaCaixa: caixa.clientWidth - largura < 2 || caixa.clientHeight - altura < 2,
      area: largura * altura,
    };
  };

  const medidores = () => {
    const mestre = raiz().querySelector('[data-meter="master"] i');
    const canais = [...raiz().querySelectorAll('[data-meter]:not([data-meter="master"]) i')];
    const largura = (elemento) => Math.round(parseFloat(elemento.style.width));
    return { mestre: largura(mestre), decibeis: raiz().querySelector('[data-mdb]').textContent, canais: canais.map(largura) };
  };

  const nivelDoMixer = () => window.CamLiveAudio.levels().master;

  const gravados = [];

  const prepararVideo = async (nome) => {
    const quadro = document.createElement('canvas');
    quadro.width = 160;
    quadro.height = 90;
    const g = quadro.getContext('2d');
    const gravador = new MediaRecorder(quadro.captureStream(25), { mimeType: 'video/webm' });
    const partes = [];
    gravador.ondataavailable = (evento) => partes.push(evento.data);
    const parou = new Promise((ok) => { gravador.onstop = ok; });
    const pintar = setInterval(() => { g.fillStyle = '#aa3366'; g.fillRect(0, 0, 160, 90); }, 30);
    gravador.start();
    await new Promise((ok) => setTimeout(ok, 400));
    gravador.stop();
    await parou;
    clearInterval(pintar);
    gravados.push(new File(partes, nome, { type: 'video/webm' }));
    return true;
  };

  const adicionarOVideo = () => window.camLive.addFiles(gravados.splice(0)).map((item) => [item.name, item.kind]);

  const lerDesenho = () => ({ textos: textos.map((registro) => ({ ...registro })), quadros: { saida: quadros.saida, previa: quadros.previa }, atraso: estado().R.lagged });

  window.__desenho = {
    espiarOContexto, congelarOTexto, instalarORelogio, avancar, saltar, zerarContagens, amostrarOPadrao, amostrarOItem, amostrarAsAlcas, amostrarORetangulo,
    posicaoDaBarra, enquadrar, pintarItem, soltarASelecao, marcarArquivoAusente, previaPorFora, medidores, nivelDoMixer, lerDesenho, prepararVideo, adicionarOVideo,
  };
  return true;
}

module.exports = { auxiliaresDoDesenho };
