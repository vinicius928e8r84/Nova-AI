(function () {
  'use strict';
  const { centerOf, cursorFor, hitHandle, insideItem, toLocal, toWorld } = window.CamLiveGeometria;

  const TAMANHO_MINIMO = 16;
  const PASSO_DO_GIRO_COM_SHIFT = 15;
  const PASSO_DO_IMA = 90;
  const FOLGA_DO_IMA = 3;
  const GRAUS_DA_ALCA_DE_GIRO = 90;
  const MEIA_VOLTA = 180;
  const VOLTA_INTEIRA = 360;

  const visivelComQuadro = (item) => item.visible && Boolean(item.frame);
  const comAlcas = (item) => visivelComQuadro(item) && !item.locked;
  const temTamanho = (quadro) => quadro.w > 0 && quadro.h > 0;
  const eCanto = (alca) => alca.sx !== 0 && alca.sy !== 0;

  function pontoDoPonteiro(canvas, evento) {
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
    return { x: (evento.clientX - r.left) * k, y: (evento.clientY - r.top) * k, k };
  }

  const normalizarAngulo = (graus) => ((graus + MEIA_VOLTA) % VOLTA_INTEIRA + VOLTA_INTEIRA) % VOLTA_INTEIRA - MEIA_VOLTA;

  function atrairParaOsNoventa(graus) {
    const alvo = Math.round(graus / PASSO_DO_IMA) * PASSO_DO_IMA;
    return Math.abs(graus - alvo) < FOLGA_DO_IMA ? alvo : graus;
  }

  function anguloDoGiro(origem, ponto, comShift) {
    const centro = centerOf(origem);
    const bruto = (Math.atan2(ponto.y - centro.y, ponto.x - centro.x) * MEIA_VOLTA) / Math.PI + GRAUS_DA_ALCA_DE_GIRO;
    const angulo = normalizarAngulo(bruto);
    const ajustado = comShift ? Math.round(angulo / PASSO_DO_GIRO_COM_SHIFT) * PASSO_DO_GIRO_COM_SHIFT : atrairParaOsNoventa(angulo);
    return ajustado === -MEIA_VOLTA ? MEIA_VOLTA : ajustado;
  }

  const tamanhoNoEixo = (sentido, local, lado) => (sentido > 0 ? local + lado / 2 : lado / 2 - local);

  function tamanhoLivre(origem, alca, local) {
    return {
      w: alca.sx ? Math.max(TAMANHO_MINIMO, tamanhoNoEixo(alca.sx, local.x, origem.w)) : origem.w,
      h: alca.sy ? Math.max(TAMANHO_MINIMO, tamanhoNoEixo(alca.sy, local.y, origem.h)) : origem.h,
    };
  }

  function mantemAProporcao(origem, alca, comShift) {
    if (comShift) return false;
    return eCanto(alca) && temTamanho(origem);
  }

  function tamanhoProporcional(origem, livre) {
    const escala = Math.max(livre.w / origem.w, livre.h / origem.h, TAMANHO_MINIMO / origem.w, TAMANHO_MINIMO / origem.h);
    return { w: origem.w * escala, h: origem.h * escala };
  }

  function quadroAncorado(arrasto, tamanho) {
    const { o: origem, rot: rotacao, h: alca } = arrasto;
    const ancora = toWorld(origem, rotacao, { x: (-alca.sx * origem.w) / 2, y: (-alca.sy * origem.h) / 2 });
    const angulo = (rotacao * Math.PI) / 180, vx = (alca.sx * tamanho.w) / 2, vy = (alca.sy * tamanho.h) / 2;
    const cx = ancora.x + vx * Math.cos(angulo) - vy * Math.sin(angulo), cy = ancora.y + vx * Math.sin(angulo) + vy * Math.cos(angulo);
    return { x: cx - tamanho.w / 2, y: cy - tamanho.h / 2, w: tamanho.w, h: tamanho.h };
  }

  function quadroRedimensionado(arrasto, ponto, comShift) {
    const { o: origem, rot: rotacao, h: alca } = arrasto;
    const livre = tamanhoLivre(origem, alca, toLocal(origem, rotacao, ponto));
    const tamanho = mantemAProporcao(origem, alca, comShift) ? tamanhoProporcional(origem, livre) : livre;
    return quadroAncorado(arrasto, tamanho);
  }

  const ACOES_DO_ARRASTO = {
    move: (item, arrasto, ponto) => {
      const origem = arrasto.o;
      item.frame = { x: origem.x + (ponto.x - arrasto.sx), y: origem.y + (ponto.y - arrasto.sy), w: origem.w, h: origem.h };
    },
    rot: (item, arrasto, ponto, comShift) => { item.rot = anguloDoGiro(arrasto.o, ponto, comShift); },
    resize: (item, arrasto, ponto, comShift) => { item.frame = quadroRedimensionado(arrasto, ponto, comShift); },
  };

  window.CamLiveArraste = function (contexto) {
    const { R, scene, findItem, save } = contexto;

    function itemSelecionadoComAlcas() {
      const selecionado = R.sel && findItem(R.sel);
      return selecionado && comAlcas(selecionado) ? selecionado : null;
    }

    const itemDeCimaEm = (ponto) => [...scene().items].reverse().find((item) => visivelComQuadro(item) && insideItem(item, ponto)) || null;

    function alvoDoClique(ponto) {
      const selecionado = itemSelecionadoComAlcas();
      const alca = selecionado && hitHandle(selecionado, ponto, ponto.k);
      if (alca) return { item: selecionado, modo: alca.type, alca };
      return { item: itemDeCimaEm(ponto), modo: 'move', alca: null };
    }

    function podeArrastar({ item, modo }) {
      if (!item) return false;
      return !(item.locked && modo === 'move');
    }

    const novoArrasto = ({ item, modo, alca }, ponto) => ({
      id: item.id, mode: modo, h: alca && alca.h, sx: ponto.x, sy: ponto.y, o: { ...item.frame }, rot: item.rot || 0, moved: false,
    });

    function apertar(canvas, estado, evento) {
      const ponto = pontoDoPonteiro(canvas, evento);
      const alvo = alvoDoClique(ponto);
      R.sel = alvo.item ? alvo.item.id : null;
      contexto.paintDocks();
      if (!podeArrastar(alvo)) { estado.arrasto = null; return; }
      estado.arrasto = novoArrasto(alvo, ponto);
      canvas.setPointerCapture(evento.pointerId);
      if (alvo.modo === 'rot') canvas.style.cursor = 'grabbing';
    }

    function cursorSobre(ponto) {
      const item = itemSelecionadoComAlcas();
      if (!item) return '';
      const alca = hitHandle(item, ponto, ponto.k);
      if (alca) return cursorFor(alca, item);
      return insideItem(item, ponto) ? 'move' : '';
    }

    function arrastar(arrasto, ponto, comShift) {
      const item = findItem(arrasto.id);
      if (!item || item.locked) return;
      if (Math.abs(ponto.x - arrasto.sx) + Math.abs(ponto.y - arrasto.sy) > 0) arrasto.moved = true;
      ACOES_DO_ARRASTO[arrasto.mode](item, arrasto, ponto, comShift);
    }

    function mover(canvas, estado, evento) {
      const ponto = pontoDoPonteiro(canvas, evento);
      if (!estado.arrasto) { canvas.style.cursor = cursorSobre(ponto); return; }
      arrastar(estado.arrasto, ponto, evento.shiftKey);
    }

    function soltar(canvas, estado) {
      const { arrasto } = estado;
      if (!arrasto) return;
      const item = findItem(arrasto.id);
      if (item && arrasto.moved) { item.fitMode = 'free'; contexto.captureRel(item); }
      estado.arrasto = null;
      canvas.style.cursor = '';
      save();
    }

    function bindCanvas(canvas) {
      const estado = { arrasto: null };
      canvas.addEventListener('pointerdown', (evento) => apertar(canvas, estado, evento));
      canvas.addEventListener('pointermove', (evento) => mover(canvas, estado, evento));
      canvas.addEventListener('pointerup', () => soltar(canvas, estado));
    }

    return { bindCanvas };
  };
})();
