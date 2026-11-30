(function () {
  'use strict';
  if (window.__camLive) return;
  window.__camLive = true;

  const bridge = window.electronAPI;
  const hasIpc = !!(bridge && bridge.invoke && bridge.send && bridge.on && bridge.isMobile !== true);
  const ipcLog = (m) => { try { hasIpc && bridge.send('camlive:log', m); } catch (_) {} };
  const audio = () => window.CamLiveAudio || null;

  const { CSS, IC } = window.CamLiveDados;
  const { defaultDoc } = window.CamLiveModelo;
  const ic = (n, s = 14) => `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${IC[n]}</svg>`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let P = defaultDoc();
  const R = {
    sel: null, modal: null, streaming: false, starting: false, stopping: false, status: 'Pronto', error: '', liveSince: 0,
    stats: { fps: 0, kbps: 0, dropped: 0, cong: 0, lagged: 0, bitrate: 0 }, lagged: 0, encFrames: 0, lastFrames: 0, lastTick: 0,
    open: false, min: false, loaded: false, srcErr: {}, missing: {}, editing: null, needGesture: false, audioCap: false,
  };
  const G = { x: 120, y: 60, w: 900, h: 620 };
  const MIN_W = 800, MIN_H = 540, PILL_W = 380, PILL_H = 50;
  const GAP_DA_JANELA = 8, LARGURA_MINIMA_AO_LADO = 360, ALTURA_MINIMA_EMPILHADA = 300;

  const scene = () => P.scenes[0];
  const findItem = (id) => scene().items.find((i) => i.id === id);

  let saveT = 0;
  const serialize = () => JSON.parse(JSON.stringify(P));
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      const doc = serialize();
      if (hasIpc) bridge.invoke('camlive:studio-save', doc).catch(() => {});
      try { localStorage.setItem('nova-camlive-studio', JSON.stringify(doc)); } catch (_) {}
    }, 400);
  }

  let host = null, shadow = null, panel = null;
  const q = (s) => shadow && shadow.querySelector(s);

  let enc = null, t0 = 0;
  const rt = new Map();
  const contexto = {
    bridge, hasIpc, ipcLog, audio, R, G, rt, scene, findItem, save, ic, esc, updateButton, q, renderPanel, closeWindow, syncPhoneControlPosition, setFormat,
    get P() { return P; },
    set P(doc) { P = doc; },
    get shadow() { return shadow; },
    get panel() { return panel; },
    get enc() { return enc; },
    set enc(codificador) { enc = codificador; },
    get t0() { return t0; },
    set t0(instante) { t0 = instante; },
  };
  Object.assign(contexto, window.CamLiveDocumento(contexto));
  Object.assign(contexto, window.CamLiveFontes(contexto));
  Object.assign(contexto, window.CamLiveDesenho(contexto));
  Object.assign(contexto, window.CamLiveDocas(contexto));
  Object.assign(contexto, window.CamLiveModais(contexto));
  Object.assign(contexto, window.CamLiveCodificadores(contexto));
  Object.assign(contexto, window.CamLiveTransmissao(contexto));
  Object.assign(contexto, window.CamLiveArraste(contexto));
  Object.assign(contexto, window.CamLiveEventos(contexto));
  const { load, trocarFormato } = contexto;
  const { playAll, pauseAll, unmount, reconcile, addFiles } = contexto;
  const { ensureLoop, limparMedidores, trocarPrevia } = contexto;
  const { startStreaming, stopStreaming } = contexto;
  const { paint, paintDocks, paintFormat, toast, closeCtx } = contexto;
  const { paintModal } = contexto;
  const { bindCanvas, ligarEventos } = contexto;

  function setFormat(patch) {
    if (R.streaming) { toast('Pare a transmissão para mudar o formato.'); return false; }
    trocarFormato(patch);
    save(); paintFormat(); paintDocks(); if (R.modal) paintModal();
    return true;
  }

  function ensureHost() {
    if (host) return;
    host = document.createElement('div'); host.id = 'nova-cam-live-host';
    document.body.appendChild(host);
    shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${CSS}</style><div class="root"></div>`;
  }

  function buildPanel() {
    const root = shadow.querySelector('.root');
    panel = document.createElement('div'); panel.className = 'panel'; root.appendChild(panel);
    renderPanel();
  }
  function renderPanel() {
    if (!panel) return;
    panel.className = 'panel' + (R.min ? ' pill' : '');
    limparMedidores();
    if (R.min) {
      panel.innerHTML = `<div class="pillbar"><b>${ic('video', 14)} CAM LIVE ${R.streaming ? '<span style="color:#ff6b6b;font-size:10px">● AO VIVO</span>' : ''}</b><div style="display:flex;gap:6px"><button class="xb" data-act="min" title="Restaurar">${ic('square', 12)}</button><button class="xb close" data-act="close" title="Fechar">${ic('x', 14)}</button></div></div>`;
      trocarPrevia(null);
    } else {
      panel.innerHTML = `<div class="phead"><h2>${ic('video', 18)} CAM LIVE</h2><span id="badge" class="badge dim">DESCONECTADO</span><span class="sp"></span>
        <button class="xb" data-act="min" title="Minimizar">${ic('minus', 14)}</button><button class="xb close" data-act="close" title="Fechar">${ic('x', 14)}</button></div>
        <div id="fbar" class="fbar"></div>
        <div class="body"><div class="oprev"><canvas id="cv" width="${P.video.w}" height="${P.video.h}"></canvas><div id="toast" class="otoast"></div></div><div id="docks" class="docks"></div></div>
        <div class="ostatus"><span style="display:inline-flex;align-items:center;gap:7px"><i id="sdot" class="sdot"></i><b data-st="status">Pronto</b><span data-st="time"></span></span><span class="sp"></span>
          <span data-st="fps">0 fps</span><span data-st="kbps">0 kb/s</span><span data-st="dropped">Quadros perdidos: 0</span><span data-st="cong">Congestão: 0%</span><span data-st="lagged">Atrasados: 0</span><span data-st="bitrate">Bitrate: 0 kbps</span></div>
        <div id="modal"></div><div class="dropov">Solte fotos, vídeos ou áudios para adicionar</div>
        ${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => `<div class="rz" data-rz="${d}"></div>`).join('')}`;
      const canvas = q('#cv'); trocarPrevia(canvas); bindCanvas(canvas); paint();
    }
    applyGeom(); bindWindow();
  }
  function applyGeom() {
    const w = R.min ? PILL_W : G.w, h = R.min ? PILL_H : G.h;
    const x = Math.max(0, Math.min(G.x, innerWidth - w)), y = Math.max(0, Math.min(G.y, innerHeight - h));
    panel.classList.toggle('compact', !R.min && w < 640);
    Object.assign(panel.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  }
  function bindWindow() {
    const handle = panel.querySelector('.phead,.pillbar');
    handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const sx = e.clientX, sy = e.clientY, ox = G.x, oy = G.y, pw = R.min ? PILL_W : G.w, ph = R.min ? PILL_H : G.h; panel.classList.add('dragging'); handle.setPointerCapture(e.pointerId);
      const mv = (ev) => { G.x = Math.max(0, Math.min(ox + ev.clientX - sx, innerWidth - pw)); G.y = Math.max(0, Math.min(oy + ev.clientY - sy, innerHeight - ph)); applyGeom(); };
      const up = () => { panel.classList.remove('dragging'); handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); };
      handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up);
    });
    panel.querySelectorAll('.rz').forEach((rz) => rz.addEventListener('pointerdown', (e) => {
      const d = rz.dataset.rz, sx = e.clientX, sy = e.clientY, o = { ...G };
      const minW = Math.min(MIN_W, o.w), minH = Math.min(MIN_H, o.h); rz.setPointerCapture(e.pointerId); e.stopPropagation();
      const mv = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (d.includes('e')) G.w = Math.max(minW, Math.min(o.w + dx, innerWidth - o.x));
        if (d.includes('s')) G.h = Math.max(minH, Math.min(o.h + dy, innerHeight - o.y));
        if (d.includes('w')) { const nw = Math.max(minW, Math.min(o.w - dx, o.x + o.w)); G.x = o.x + o.w - nw; G.w = nw; }
        if (d.includes('n')) { const nh = Math.max(minH, Math.min(o.h - dy, o.y + o.h)); G.y = o.y + o.h - nh; G.h = nh; }
        applyGeom();
      };
      const up = () => { rz.removeEventListener('pointermove', mv); rz.removeEventListener('pointerup', up); };
      rz.addEventListener('pointermove', mv); rz.addEventListener('pointerup', up);
    }));
  }

  let pairedPhoneControl = null;
  const preferirOFim = (depois, antes, minimo) => depois >= minimo || depois >= antes;
  const semTamanho = (rect) => !rect.width || !rect.height;
  function janelaDoPhoneControl() {
    const header = document.querySelector('.pm-drag');
    return document.querySelector('[data-phone-control-window]') || header?.closest('.react-draggable') || header?.parentElement;
  }
  function syncPhoneControlPosition() {
    const phone = janelaDoPhoneControl();
    if (!phone || phone.hidden) {
      pairedPhoneControl = null;
      return;
    }
    if (pairedPhoneControl === phone) return;
    const rect = phone.getBoundingClientRect();
    if (semTamanho(rect)) return;
    pairedPhoneControl = phone;
    placeBesidePhoneControl(rect);
    applyGeom();
  }
  function posicionarAoLado(rect) {
    const direita = innerWidth - rect.right - GAP_DA_JANELA * 2;
    const esquerda = rect.left - GAP_DA_JANELA * 2;
    const aDireita = preferirOFim(direita, esquerda, MIN_W);
    const disponivel = aDireita ? direita : esquerda;
    if (disponivel >= LARGURA_MINIMA_AO_LADO) {
      G.w = Math.min(G.w, disponivel);
      G.x = aDireita ? rect.right + GAP_DA_JANELA : rect.left - GAP_DA_JANELA - G.w;
      G.y = rect.top;
      return true;
    }
    return false;
  }
  function posicionarEmpilhada(rect) {
    const abaixo = innerHeight - rect.bottom - GAP_DA_JANELA * 2;
    const acima = rect.top - GAP_DA_JANELA * 2;
    const embaixo = preferirOFim(abaixo, acima, MIN_H);
    const altura = embaixo ? abaixo : acima;
    if (altura >= ALTURA_MINIMA_EMPILHADA) {
      G.h = Math.min(G.h, altura);
      G.x = rect.left;
      G.y = embaixo ? rect.bottom + GAP_DA_JANELA : rect.top - GAP_DA_JANELA - G.h;
    }
  }
  function placeBesidePhoneControl(rect) {
    if (!posicionarAoLado(rect)) posicionarEmpilhada(rect);
  }
  async function openWindow() {
    ensureHost(); if (!R.loaded) await load();
    if (!panel) {
      buildPanel(); ligarEventos(shadow.querySelector('.root'));
    } else panel.style.display = 'flex';
    R.open = true; R.min = false;
    pairedPhoneControl = null; syncPhoneControlPosition();
    renderPanel(); reconcile(); playAll(); ensureLoop(); updateButton();
  }
  const eCaptura = (item) => item.kind === 'screen' || item.kind === 'camera';
  function soltarAsCapturas() {
    for (const id of [...rt.keys()]) { const it = findItem(id); if (it && eCaptura(it)) unmount(id); }
  }
  function closeWindow() {
    R.open = false; if (panel) panel.style.display = 'none'; closeCtx();
    if (!R.streaming) { soltarAsCapturas(); pauseAll(); }
    updateButton();
  }
  function toggleWindow() { (R.open ? closeWindow : openWindow)(); }

  let btn = null;
  function updateButton() {
    if (!btn) return; const on = R.open, live = R.streaming;
    btn.style.background = on ? 'rgba(255,176,32,.2)' : 'rgba(255,176,32,.07)'; btn.style.borderColor = on ? 'rgba(255,176,32,.85)' : 'rgba(255,176,32,.35)';
    btn.style.boxShadow = on ? '0 0 15px rgba(255,176,32,.55)' : 'none';
    const dot = btn.querySelector('[data-cl-dot]'); if (dot) dot.style.display = live ? 'inline-block' : 'none';
  }
  function injectButton() {
    if (document.getElementById('nova-cam-live-btn')) return;
    const ref = [...document.querySelectorAll('button')].find((b) => /^\s*(?:AI Upload|Envio com IA)\s*$/i.test(b.textContent || ''));
    if (!ref) return;
    btn = ref.cloneNode(true); btn.id = 'nova-cam-live-btn'; btn.removeAttribute('title');
    btn.className = ref.className.split(/\s+/).filter((c) => !/red-|text-red|bg-red|border-red/.test(c)).join(' ');
    btn.innerHTML = `<span data-cl-dot style="display:none;width:7px;height:7px;border-radius:50%;background:#ff3b3b;box-shadow:0 0 8px #ff3b3b"></span>${ic('video', 13)}<span>CAM LIVE</span>`;
    Object.assign(btn.style, { color: '#ffb020', border: '1px solid rgba(255,176,32,.35)', background: 'rgba(255,176,32,.07)', fontFamily: "'Righteous', cursive" });
    btn.addEventListener('mouseenter', () => { if (!R.open) btn.style.background = 'rgba(255,176,32,.18)'; });
    btn.addEventListener('mouseleave', updateButton);
    btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggleWindow(); });
    ref.insertAdjacentElement('afterend', btn); updateButton();
  }
  let mo = null, moT = 0;
  function watch() {
    injectButton();
    mo = new MutationObserver(() => {
      if (R.open && !R.min) syncPhoneControlPosition();
      if (moT || document.getElementById('nova-cam-live-btn')) return;
      moT = setTimeout(() => { moT = 0; injectButton(); }, 150);
    });
    mo.observe(document.body, { childList: true, subtree: true, attributeFilter: ['hidden'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();

  window.camLive = { open: openWindow, close: closeWindow, toggle: toggleWindow, state: () => ({ P, R, G }), startStreaming, stopStreaming, addFiles, setFormat, _enc: () => enc };
  ipcLog('módulo CAM LIVE carregado; WebCodecs=' + (typeof VideoEncoder !== 'undefined') + '; CamLiveAudio=' + !!audio());
  if (typeof VideoEncoder !== 'undefined') {
    VideoEncoder.isConfigSupported({ codec: 'avc1.4d001f', width: 1280, height: 720, bitrate: 2500000, framerate: 30, latencyMode: 'realtime', avc: { format: 'avc' }, hardwareAcceleration: 'prefer-hardware' }).then((s) => ipcLog('H.264 hardware suportado=' + s.supported)).catch((e) => ipcLog('H.264 hw erro ' + e.message));
    VideoEncoder.isConfigSupported({ codec: 'avc1.4d001f', width: 1280, height: 720, bitrate: 2500000, framerate: 30, latencyMode: 'realtime', avc: { format: 'avc' }, hardwareAcceleration: 'prefer-software' }).then((s) => ipcLog('H.264 software suportado=' + s.supported)).catch((e) => ipcLog('H.264 sw erro ' + e.message));
  }
})();
