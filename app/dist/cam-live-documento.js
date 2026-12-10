window.CamLiveDocumento = (function () {
  'use strict';
  const { KINDS, RATIOS } = window.CamLiveDados;
  const { calcDims, defaultDoc, idbDel, idbGet, idbKeys } = window.CamLiveModelo;

  const CHAVE_DO_ESTUDO = 'nova-camlive-studio';
  const DESTINOS_DO_IPHONE = ['rtmp://127.0.0.1:1935/obs', 'rtmp://127.0.0.1:11935/live'];
  const CAMPOS_DO_ESTUDO = ['scenes', 'video', 'stream'];
  const MODOS_DE_AJUSTE = ['fit', 'cover', 'stretch'];

  const sempre = () => true;
  const numeroOu = (valor, padrao) => (typeof valor === 'number' ? valor : padrao);
  const limitarVolume = (volume) => Math.max(0, Math.min(1, numeroOu(volume, 1)));

  const PADROES_DO_ITEM = [
    { campo: 'kind', quando: (item) => !KINDS[item.kind], valor: () => 'test' },
    { campo: 'visible', quando: (item) => item.visible === undefined, valor: () => true },
    { campo: 'locked', quando: sempre, valor: (item) => !!item.locked },
    { campo: 'rot', quando: sempre, valor: (item) => numeroOu(item.rot, 0) },
    { campo: 'muted', quando: sempre, valor: (item) => !!item.muted },
    { campo: 'monitor', quando: sempre, valor: (item) => !!item.monitor },
    { campo: 'loop', quando: sempre, valor: (item) => item.loop !== false },
    { campo: 'volume', quando: sempre, valor: (item) => limitarVolume(item.volume) },
    { campo: 'frame', quando: (item) => item.kind === 'audio', valor: () => null },
    { campo: 'name', quando: (item) => !item.name, valor: (item) => KINDS[item.kind].label },
  ];

  const semQuadro = (item) => !item.frame || KINDS[item.kind].noFrame;
  const medidaDaMidia = (fonte, largura, altura) => (fonte && fonte[largura] ? [fonte[largura], fonte[altura]] : null);
  const medidaDaImagem = (r) => medidaDaMidia(r && r.img, 'naturalWidth', 'naturalHeight');
  const medidaDoVideo = (r) => medidaDaMidia(r && r.video, 'videoWidth', 'videoHeight');
  const MEDIDAS_DA_MIDIA = new Map([
    ['image', medidaDaImagem], ['video', medidaDoVideo], ['camera', medidaDoVideo], ['screen', medidaDoVideo], ['color', (r, video) => [video.w, video.h]],
  ]);
  const limitarAoQuadro = (posicao, tamanho, total) => (tamanho <= total ? Math.max(0, Math.min(posicao, total - tamanho)) : posicao);
  const formatoAntigo = (video) => ({ fmt: 'pc', orient: 'land', q: video.h >= 1000 || video.w >= 1900 ? 1080 : 720, ratio: '16:9' });
  const proporcaoValida = (video) => RATIOS[video.fmt].some((r) => r[0] === video.ratio);
  const mudouDeTamanho = (de, para) => de.w !== para.w || de.h !== para.h;
  const temTamanho = (dimensoes) => dimensoes.w && dimensoes.h;
  const trocouDeFormato = (patch, anterior) => patch.fmt && patch.fmt !== anterior;
  const estudoComCampos = (doc) => CAMPOS_DO_ESTUDO.every((campo) => doc[campo]);
  const estudoUtil = (doc) => (doc ? estudoComCampos(doc) && Boolean(doc.scenes.length) : false);

  function aplicarPadroesDoItem(item) {
    PADROES_DO_ITEM.forEach(({ campo, quando, valor }) => { if (quando(item)) item[campo] = valor(item); });
  }

  function juntarCenas(doc) {
    const items = [];
    doc.scenes.forEach((cena) => (cena.items || []).forEach((item) => items.push(item)));
    const sid = doc.scenes[0].id;
    doc.scenes = [{ id: sid, name: 'Cena 1', items }];
    doc.active = sid;
    return items;
  }

  function definirDestino(stream) {
    if (stream.target) return;
    stream.target = DESTINOS_DO_IPHONE.includes(stream.url) ? 'iphone' : 'rtmp';
  }

  function corrigirProporcao(video) {
    if (!proporcaoValida(video)) video.ratio = RATIOS[video.fmt][0][0];
  }

  function normalizarVideo(video) {
    if (!video.fmt || !RATIOS[video.fmt]) Object.assign(video, formatoAntigo(video));
    corrigirProporcao(video);
    video.q = video.q === 1080 ? 1080 : 720;
    video.orient = video.orient === 'port' ? 'port' : 'land';
    video.fps = video.fps || 30;
    const [w, h] = calcDims(video);
    video.w = w;
    video.h = h;
  }

  function lerDoLocalStorage() {
    try { return JSON.parse(localStorage.getItem(CHAVE_DO_ESTUDO)); } catch (_) { return null; }
  }

  function criarEnquadramento(contexto) {
    const { rt } = contexto;
    const videoDoEstudo = () => contexto.P.video;

    function nativeOf(item) {
      const video = videoDoEstudo(), medida = MEDIDAS_DA_MIDIA.get(item.kind);
      return (medida && medida(rt.get(item.id), video)) || KINDS[item.kind].nat || [video.w, video.h];
    }

    function quadroDoAjuste(item, mode, W, H) {
      if (mode === 'stretch') return { x: 0, y: 0, w: W, h: H };
      const [nw, nh] = nativeOf(item), s = (mode === 'cover' ? Math.max : Math.min)(W / nw, H / nh), w = nw * s, h = nh * s;
      return { x: (W - w) / 2, y: (H - h) / 2, w, h };
    }

    function fitItem(item, mode) {
      if (KINDS[item.kind].noFrame) return;
      item.fitMode = mode; delete item.rel; item.rot = 0;
      item.frame = quadroDoAjuste(item, mode, videoDoEstudo().w, videoDoEstudo().h);
    }

    function containSize(item, W, H) {
      const [nw, nh] = nativeOf(item), s = Math.min(W / nw, H / nh);
      return [nw * s, nh * s];
    }

    function relativoDe(item, W, H) {
      const [cw, ch] = containSize(item, W, H), f = item.frame;
      return { w: f.w / cw, h: f.h / ch, cx: (f.x + f.w / 2) / W, cy: (f.y + f.h / 2) / H };
    }

    function captureRel(item, largura, altura) {
      if (semQuadro(item)) return;
      item.rel = relativoDe(item, largura || videoDoEstudo().w, altura || videoDoEstudo().h);
    }

    function quadroDaRelacao(item, rel, W, H) {
      const [cw, ch] = containSize(item, W, H), w = cw * rel.w, h = ch * rel.h;
      return { x: limitarAoQuadro(rel.cx * W - w / 2, w, W), y: limitarAoQuadro(rel.cy * H - h / 2, h, H), w, h };
    }

    function applyRel(item, W, H) {
      item.frame = quadroDaRelacao(item, item.rel, W, H);
    }

    function itemNoTamanho(item, W, H) {
      if (semQuadro(item)) return item;
      if (MODOS_DE_AJUSTE.includes(item.fitMode)) return { ...item, rot: 0, frame: quadroDoAjuste(item, item.fitMode, W, H) };
      const rel = item.rel || relativoDe(item, videoDoEstudo().w, videoDoEstudo().h);
      return { ...item, frame: quadroDaRelacao(item, rel, W, H) };
    }

    function rescaleItems(items, { de, para }) {
      items.forEach((item) => {
        if (semQuadro(item)) return;
        if (MODOS_DE_AJUSTE.includes(item.fitMode)) { fitItem(item, item.fitMode); return; }
        if (!item.rel) captureRel(item, de.w, de.h);
        applyRel(item, para.w, para.h);
      });
    }

    return { fitItem, captureRel, rescaleItems, itemNoTamanho };
  }

  return function criar(contexto) {
    const { R, scene } = contexto;
    const { fitItem, captureRel, rescaleItems, itemNoTamanho } = criarEnquadramento(contexto);

    function normalizeDoc(doc) {
      const items = juntarCenas(doc);
      items.forEach(aplicarPadroesDoItem);
      definirDestino(doc.stream);
      const video = doc.video, de = { w: video.w, h: video.h };
      normalizarVideo(video);
      if (temTamanho(de) && mudouDeTamanho(de, video)) rescaleItems(items, { de, para: video });
      return doc;
    }

    async function lerDoIpc() {
      try { return contexto.hasIpc ? await contexto.bridge.invoke('camlive:studio-load') : null; } catch (_) { return null; }
    }

    function normalizarOuPadrao(doc) {
      try { return normalizeDoc(doc); } catch (erro) {
        const padrao = defaultDoc();
        contexto.ipcLog('studio inválido: ' + erro.message);
        return padrao;
      }
    }

    async function restaurarArquivo(item) {
      const blob = await idbGet(item.id);
      if (blob) { delete R.missing[item.id]; contexto.mountFile(item, blob, false); } else R.missing[item.id] = true;
    }

    async function apagarArquivosOrfaos(items) {
      try { const keys = await idbKeys(); (keys || []).forEach((k) => { if (!items.some((i) => i.id === k)) idbDel(k); }); } catch (_) {}
    }

    async function restoreFiles() {
      const items = scene().items;
      await Promise.all(items.filter((i) => KINDS[i.kind].file).map(restaurarArquivo));
      await apagarArquivosOrfaos(items);
    }

    async function load() {
      const doc = (await lerDoIpc()) || lerDoLocalStorage();
      if (estudoUtil(doc)) contexto.P = normalizarOuPadrao(doc);
      R.loaded = true;
      await restoreFiles();
    }

    function trocarFormato(patch) {
      const v = contexto.P.video, de = { w: v.w, h: v.h }, anterior = v.fmt;
      Object.assign(v, patch);
      if (trocouDeFormato(patch, anterior) && !patch.orient) v.orient = v.fmt === 'phone' ? 'port' : 'land';
      corrigirProporcao(v);
      const [w, h] = calcDims(v);
      v.w = w;
      v.h = h;
      if (mudouDeTamanho(de, v)) rescaleItems(scene().items, { de, para: v });
    }

    return { load, fitItem, captureRel, trocarFormato, itemNoTamanho };
  };
})();
