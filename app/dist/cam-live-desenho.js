window.CamLiveDesenho = (function () {
  'use strict';
  const { HANDLES, ROT_ARC, ROT_HEAD, ROT_OFF, rad } = window.CamLiveGeometria;

  const LARGURA_DE_REFERENCIA = 1280;
  const CORES_DAS_BARRAS = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
  const FPS_MAXIMO_PELO_USB = 30;
  const SEM_SINAL_EM_DB = -100;
  const SILENCIO_EM_DB = -99;

  const PROPORCAO_IGUAL = 0.005;
  const par = (valor) => Math.max(2, Math.round(valor / 2) * 2);

  const mixerDeAudio = () => window.CamLiveAudio || null;
  const criarImperfeicao = () => (window.CamLiveImperfeicao ? window.CamLiveImperfeicao.criar(() => document.createElement('canvas')) : null);
  const larguraDaUnidade = (quadro) => quadro.w / LARGURA_DE_REFERENCIA;

  function preencherQuadro(g, midia, quadro) {
    const largura = midia.videoWidth || midia.naturalWidth, altura = midia.videoHeight || midia.naturalHeight;
    if (!largura) return false;
    const escala = Math.max(quadro.w / largura, quadro.h / altura);
    g.drawImage(midia, quadro.x + (quadro.w - largura * escala) / 2, quadro.y + (quadro.h - altura * escala) / 2, largura * escala, altura * escala);
    return true;
  }

  function pintarAviso(g, quadro, texto) {
    const { x, y, w, h } = quadro;
    g.fillStyle = '#1b1d27'; g.fillRect(x, y, w, h); g.fillStyle = '#8b90a6'; g.textAlign = 'center';
    g.font = `${Math.max(12, Math.min(w, h) / 24)}px system-ui,sans-serif`; g.fillText(texto, x + w / 2, y + h / 2); g.textAlign = 'start';
  }

  function pintarBarras(g, quadro) {
    const { x, y, w, h } = quadro, largura = w / CORES_DAS_BARRAS.length;
    CORES_DAS_BARRAS.forEach((cor, indice) => { g.fillStyle = cor; g.fillRect(x + indice * largura, y, largura + 1, h * 0.68); });
  }

  function pintarDegrade(g, quadro) {
    const { x, y, w, h } = quadro, degrade = g.createLinearGradient(x, 0, x + w, 0);
    degrade.addColorStop(0, '#000'); degrade.addColorStop(1, '#fff');
    g.fillStyle = degrade; g.fillRect(x, y + h * 0.68, w, h * 0.17);
  }

  function pintarRodape(g, quadro, segundos) {
    const { x, y, w, h } = quadro, unidade = larguraDaUnidade(quadro);
    g.fillStyle = '#111'; g.fillRect(x, y + h * 0.85, w, h * 0.15);
    g.fillStyle = '#fff'; g.fillRect(x + ((segundos * 120 * unidade) % Math.max(1, w - 40 * unidade)), y + h * 0.88, 40 * unidade, h * 0.09);
  }

  function escreverAHora(g, quadro) {
    const { x, y } = quadro, unidade = larguraDaUnidade(quadro);
    g.fillStyle = '#fff'; g.font = `${28 * unidade}px system-ui`; g.fillText(new Date().toLocaleTimeString(), x + 20 * unidade, y + 50 * unidade);
  }

  function pintarPadraoDeTeste(g, item, segundos) {
    pintarBarras(g, item.frame);
    pintarDegrade(g, item.frame);
    pintarRodape(g, item.frame, segundos);
    escreverAHora(g, item.frame);
  }

  function pintarCor(g, item) {
    const { x, y, w, h } = item.frame;
    g.fillStyle = item.color; g.fillRect(x, y, w, h);
  }

  function girarEmTornoDoCentro(g, item) {
    if (!item.rot) return;
    const { x, y, w, h } = item.frame;
    g.translate(x + w / 2, y + h / 2); g.rotate((item.rot * Math.PI) / 180); g.translate(-(x + w / 2), -(y + h / 2));
  }

  function recortarNoQuadro(g, quadro) {
    g.beginPath(); g.rect(quadro.x, quadro.y, quadro.w, quadro.h); g.clip();
  }

  function desenharAlcas(g, quadro, cor, k) {
    g.fillStyle = cor; g.strokeStyle = '#fff'; g.lineWidth = 1.5 * k;
    HANDLES.forEach((alca) => {
      const x = (alca.sx * quadro.w) / 2, y = (alca.sy * quadro.h) / 2;
      g.fillRect(x - 5 * k, y - 5 * k, 10 * k, 10 * k); g.strokeRect(x - 5 * k, y - 5 * k, 10 * k, 10 * k);
    });
  }

  function desenharSetaDeGiro(g, y, k) {
    g.strokeStyle = '#fff'; g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
    g.save(); g.translate(0, y); g.scale((14 * k) / 24, (14 * k) / 24); g.translate(-12, -12); g.stroke(ROT_ARC); g.stroke(ROT_HEAD); g.restore();
  }

  function desenharAlcaDeGiro(g, quadro, cor, k) {
    const y = -quadro.h / 2 - ROT_OFF * k;
    g.strokeStyle = cor; g.lineWidth = 1.5 * k; g.beginPath(); g.moveTo(0, -quadro.h / 2); g.lineTo(0, y + 11 * k); g.stroke();
    g.fillStyle = cor; g.beginPath(); g.arc(0, y, 11 * k, 0, Math.PI * 2); g.fill();
    desenharSetaDeGiro(g, y, k);
  }

  function desenharMoldura(g, item, k) {
    const quadro = item.frame, cor = item.locked ? '#ffb020' : '#ff3b3b';
    g.save(); g.translate(quadro.x + quadro.w / 2, quadro.y + quadro.h / 2); g.rotate(rad(item));
    g.strokeStyle = cor; g.lineWidth = 2 * k; g.strokeRect(-quadro.w / 2, -quadro.h / 2, quadro.w, quadro.h);
    if (!item.locked) { desenharAlcas(g, quadro, cor, k); desenharAlcaDeGiro(g, quadro, cor, k); }
    g.restore();
  }

  const podeMarcar = (item) => Boolean(item && item.frame) && item.visible;
  const larguraDoMedidor = (decibeis) => {
    const nivel = typeof decibeis === 'number' && isFinite(decibeis) ? decibeis : SEM_SINAL_EM_DB, proporcao = Math.max(0, Math.min(1, (nivel + 60) / 60));
    return (100 - proporcao * 100).toFixed(1) + '%';
  };

  function moverMedidor(elemento, decibeis) {
    if (!elemento) return;
    const largura = larguraDoMedidor(decibeis);
    if (elemento._w !== largura) { elemento.firstElementChild.style.width = largura; elemento._w = largura; }
  }

  function escreverDecibeis(elemento, mestre) {
    if (!elemento) return;
    const texto = mestre > SILENCIO_EM_DB ? Math.round(mestre) + ' dB' : '-∞ dB';
    if (elemento.textContent !== texto) elemento.textContent = texto;
  }

  function lerNiveis(mixer) {
    try { return mixer.levels(); } catch (_) { return null; }
  }

  function elementoComImagem(fonte) {
    if (fonte?.img?.naturalWidth) return fonte.img;
    return fonte?.video?.videoWidth ? fonte.video : null;
  }

  const novosMedidores = () => ({ mestre: null, decibeis: null, canais: {} });

  function criar(contexto) {
    const { R, rt } = contexto;
    const SAIDA = document.createElement('canvas');
    const SAIDA_DO_USB = document.createElement('canvas');
    const imperfeicao = criarImperfeicao();
    let temporizador = 0, proximoQuadro = 0, previa = null, ultimaCaixa = '', medidores = novosMedidores();

    function textoDaCaptura(item) {
      return R.srcErr[item.id] ? `Sem sinal: ${R.srcErr[item.id]}` : 'Abrindo fonte…';
    }

    function textoDoArquivo(item) {
      return R.missing[item.id] ? `Arquivo ausente: ${item.path || item.name} (reabra em Propriedades)` : item.name;
    }

    function pintarCaptura(g, item) {
      const fonte = rt.get(item.id), video = fonte && fonte.video, pronto = video && video.readyState >= 2;
      if (pronto && preencherQuadro(g, video, item.frame)) return;
      pintarAviso(g, item.frame, textoDaCaptura(item));
    }

    function pintarArquivo(g, item) {
      const { x, y, w, h } = item.frame, elemento = elementoComImagem(rt.get(item.id));
      if (elemento) g.drawImage(elemento, x, y, w, h); else pintarAviso(g, item.frame, textoDoArquivo(item));
    }

    const pintoresPorTipo = new Map([['color', pintarCor], ['test', pintarPadraoDeTeste], ['screen', pintarCaptura], ['camera', pintarCaptura]]);

    function desenharItem(g, item, segundos) {
      const pintar = pintoresPorTipo.get(item.kind) || pintarArquivo;
      g.save(); girarEmTornoDoCentro(g, item); recortarNoQuadro(g, item.frame);
      pintar(g, item, segundos);
      g.restore();
    }

    function desenharCena(canvas, w, h, itemNoTamanho) {
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const g = canvas.getContext('2d'), segundos = performance.now() / 1000;
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      contexto.scene().items.forEach((item) => { if (item.visible && item.frame) desenharItem(g, itemNoTamanho(item), segundos); });
    }

    function renderFrame() {
      const { w, h } = contexto.P.video;
      desenharCena(SAIDA, w, h, (item) => item);
    }

    function tamanhoNaProporcaoPedida() {
      const pedida = contexto.proporcaoPedida, { w, h } = contexto.P.video;
      if (!pedida || !transmitindoPeloUsb()) return null;
      if (Math.abs(pedida.w / pedida.h - w / h) < PROPORCAO_IGUAL) return null;
      const largura = par(Math.sqrt(w * h * pedida.w / pedida.h));
      return { w: largura, h: par(largura * pedida.h / pedida.w) };
    }

    function renderFrameParaOUsb() {
      const tamanho = tamanhoNaProporcaoPedida();
      if (!tamanho) return SAIDA;
      desenharCena(SAIDA_DO_USB, tamanho.w, tamanho.h, (item) => contexto.itemNoTamanho(item, tamanho.w, tamanho.h));
      return SAIDA_DO_USB;
    }

    const sessaoComImperfeicao = () => Boolean(imperfeicao && contexto.imperfeicaoDoUsb);

    function comImperfeicao(canvas) {
      if (!sessaoComImperfeicao() || !transmitindoPeloUsb()) return canvas;
      return imperfeicao.aplicar(canvas, contexto.imperfeicaoDoUsb);
    }

    function encaixarNaCaixa(canvas) {
      const caixa = canvas.parentElement, largura = caixa.clientWidth, altura = caixa.clientHeight;
      if (!largura || !altura) return;
      const chave = `${largura}x${altura}/${canvas.width}x${canvas.height}`;
      if (chave === ultimaCaixa && canvas.style.width) return;
      ultimaCaixa = chave;
      const escala = Math.min(largura / canvas.width, altura / canvas.height);
      canvas.style.width = Math.max(1, Math.floor(canvas.width * escala)) + 'px'; canvas.style.height = Math.max(1, Math.floor(canvas.height * escala)) + 'px';
    }

    function acompanharOTamanhoDaSaida(canvas) {
      if (canvas.width !== SAIDA.width || canvas.height !== SAIDA.height) { canvas.width = SAIDA.width; canvas.height = SAIDA.height; }
    }

    function desenharSelecao(g, canvas) {
      const item = R.sel && contexto.findItem(R.sel);
      if (!podeMarcar(item)) return;
      desenharMoldura(g, item, canvas.width / Math.max(1, canvas.getBoundingClientRect().width));
    }

    function desenharPrevia() {
      const canvas = previa;
      if (!canvas || !canvas.isConnected) return;
      acompanharOTamanhoDaSaida(canvas);
      encaixarNaCaixa(canvas);
      const g = canvas.getContext('2d');
      g.drawImage(SAIDA, 0, 0);
      desenharSelecao(g, canvas);
    }

    function trocarPrevia(canvas) {
      previa = canvas;
      ultimaCaixa = '';
    }

    function limparMedidores() {
      medidores = novosMedidores();
    }

    function cacheMeters() {
      limparMedidores();
      if (!contexto.shadow) return;
      medidores.mestre = contexto.q('[data-meter="master"]'); medidores.decibeis = contexto.q('[data-mdb]');
      contexto.shadow.querySelectorAll('[data-meter]').forEach((elemento) => { if (elemento.dataset.meter !== 'master') medidores.canais[elemento.dataset.meter] = elemento; });
    }

    function painelComMedidores() {
      return R.open && !R.min ? Boolean(medidores.mestre) : false;
    }

    function atualizarMedidores() {
      const mixer = mixerDeAudio();
      if (!mixer || !painelComMedidores()) return;
      const niveis = lerNiveis(mixer);
      if (!niveis) return;
      moverMedidor(medidores.mestre, niveis.master);
      escreverDecibeis(medidores.decibeis, niveis.master);
      const canais = niveis.channels || {};
      for (const id in medidores.canais) moverMedidor(medidores.canais[id], canais[id]);
    }

    function precisaDoLaco() {
      return R.open || R.streaming;
    }

    function transmitindoPeloUsb() {
      return contexto.P.stream.target === 'iphone' && R.streaming;
    }

    function intervaloDoQuadro() {
      const { fps } = contexto.P.video;
      return 1000 / (transmitindoPeloUsb() ? Math.min(FPS_MAXIMO_PELO_USB, fps) : fps);
    }

    function marcarRitmo(agora, intervalo) {
      if (!proximoQuadro) proximoQuadro = agora;
      if (agora > proximoQuadro + intervalo) { R.lagged += Math.floor((agora - proximoQuadro) / intervalo); proximoQuadro = agora; }
      proximoQuadro += intervalo;
    }

    function enviarAoCodificador(agora) {
      const codificador = contexto.enc;
      if (R.streaming && codificador) codificador.push(comImperfeicao(renderFrameParaOUsb()), Math.round((agora - contexto.t0) * 1000));
    }

    function laco() {
      temporizador = 0;
      if (!precisaDoLaco()) return;
      const intervalo = intervaloDoQuadro(), agora = performance.now();
      marcarRitmo(agora, intervalo);
      renderFrame();
      if (R.open && !R.min) { desenharPrevia(); atualizarMedidores(); }
      enviarAoCodificador(agora);
      contexto.updateStatsDom(agora);
      temporizador = setTimeout(laco, Math.max(0, proximoQuadro - performance.now()));
    }

    function ensureLoop() {
      if (!temporizador && precisaDoLaco()) { proximoQuadro = 0; temporizador = setTimeout(laco, 0); }
    }

    function reiniciarRitmo() {
      proximoQuadro = 0;
    }

    return { renderFrame, ensureLoop, cacheMeters, limparMedidores, reiniciarRitmo, trocarPrevia };
  }

  return criar;
})();
