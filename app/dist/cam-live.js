(function () {
  'use strict';
  if (window.__camLive) return;
  window.__camLive = true;

  const bridge = window.electronAPI;
  const hasIpc = !!(bridge && bridge.invoke && bridge.send && bridge.on && bridge.isMobile !== true);
  const ipcLog = (m) => { try { hasIpc && bridge.send('camlive:log', m); } catch (_) {} };
  const audio = () => window.CamLiveAudio || null;

  const { CSS, IC, KINDS, PRESETS } = window.CamLiveDados;
  const { defaultDoc, idbPut } = window.CamLiveModelo;
  const { centerOf, cursorFor, hitHandle, insideItem, toLocal, toWorld } = window.CamLiveGeometria;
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
    bridge, hasIpc, ipcLog, audio, R, G, rt, scene, findItem, save, ic, esc, updateButton, q,
    get P() { return P; },
    set P(doc) { P = doc; },
    get shadow() { return shadow; },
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
  const { load, fitItem, captureRel, trocarFormato } = contexto;
  const { applyAudio, playAll, pauseAll, unmount, mountFile, reconcile, addFiles, moveItem, removeItem, pickFiles, toggleVisible, toggleLock } = contexto;
  const { ensureLoop, limparMedidores, trocarPrevia } = contexto;
  const { startStreaming, stopStreaming } = contexto;
  const { paint, paintDocks, paintFormat, startEdit, commitEdit, cancelEdit, toast, closeCtx, ctx, addMenu } = contexto;
  const { paintModal, openProps, modalOk } = contexto;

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

  function bindCanvas(c) {
    let d = null; const pt = (e) => { const r = c.getBoundingClientRect(), k = c.width / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, k }; };
    c.addEventListener('pointerdown', (e) => {
      const p = pt(e), items = scene().items; let hit = null, mode = 'move', hh = null;
      const sel = R.sel && findItem(R.sel);
      if (sel && sel.frame && sel.visible && !sel.locked && (hh = hitHandle(sel, p, p.k))) { hit = sel; mode = hh.type; }
      else for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (!it.visible || !it.frame) continue; if (insideItem(it, p)) { hit = it; break; } }
      R.sel = hit ? hit.id : null; paintDocks(); if (!hit || (hit.locked && mode === 'move')) { d = null; return; }
      d = { id: hit.id, mode, h: hh && hh.h, sx: p.x, sy: p.y, o: { ...hit.frame }, rot: hit.rot || 0, moved: false }; c.setPointerCapture(e.pointerId);
      if (mode === 'rot') c.style.cursor = 'grabbing';
    });
    c.addEventListener('pointermove', (e) => {
      const p = pt(e);
      if (!d) {
        const sel = R.sel && findItem(R.sel); let cur = '';
        if (sel && sel.frame && sel.visible && !sel.locked) { const h = hitHandle(sel, p, p.k); cur = h ? cursorFor(h, sel) : (insideItem(sel, p) ? 'move' : ''); }
        c.style.cursor = cur; return;
      }
      const it = findItem(d.id); if (!it || it.locked) return; const o = d.o, dx = p.x - d.sx, dy = p.y - d.sy;
      if (Math.abs(dx) + Math.abs(dy) > 0) d.moved = true;
      if (d.mode === 'move') it.frame = { x: o.x + dx, y: o.y + dy, w: o.w, h: o.h };
      else if (d.mode === 'rot') {
        const cc = centerOf(o); let ang = (Math.atan2(p.y - cc.y, p.x - cc.x) * 180) / Math.PI + 90;
        ang = ((ang + 180) % 360 + 360) % 360 - 180;
        if (e.shiftKey) ang = Math.round(ang / 15) * 15;
        else { const n = Math.round(ang / 90) * 90; if (Math.abs(ang - n) < 3) ang = n; }
        it.rot = ang === -180 ? 180 : ang;
      } else {
        const h = d.h, l = toLocal(o, d.rot, p); let nw = o.w, nh = o.h;
        if (h.sx) nw = Math.max(16, h.sx > 0 ? l.x + o.w / 2 : o.w / 2 - l.x);
        if (h.sy) nh = Math.max(16, h.sy > 0 ? l.y + o.h / 2 : o.h / 2 - l.y);
        if (h.sx && h.sy && !e.shiftKey && o.w > 0 && o.h > 0) {
          let s = Math.max(nw / o.w, nh / o.h); s = Math.max(s, 16 / o.w, 16 / o.h); nw = o.w * s; nh = o.h * s;
        }
        const anchor = toWorld(o, d.rot, { x: (-h.sx * o.w) / 2, y: (-h.sy * o.h) / 2 }), a = (d.rot * Math.PI) / 180, vx = (h.sx * nw) / 2, vy = (h.sy * nh) / 2;
        const cx = anchor.x + vx * Math.cos(a) - vy * Math.sin(a), cy = anchor.y + vx * Math.sin(a) + vy * Math.cos(a);
        it.frame = { x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh };
      }
    });
    c.addEventListener('pointerup', () => { if (d) { const it = findItem(d.id); if (it && d.moved) { it.fitMode = 'free'; captureRel(it); } d = null; c.style.cursor = ''; save(); } });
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

  function itemMenu(e, id) {
    const it = findItem(id); if (!it) return; R.sel = id; paintDocks();
    const vis = !KINDS[it.kind].noFrame;
    ctx(e.clientX, e.clientY, [
      { icon: 'edit', label: 'Renomear', fn: () => startEdit(id) }, { icon: 'sliders', label: 'Propriedades…', fn: () => openProps(id) },
      ...(vis ? ['-', { icon: 'fit', label: 'Ajustar', fn: () => { fitItem(it, 'fit'); save(); } }, { icon: 'fit', label: 'Preencher tela', fn: () => { fitItem(it, 'cover'); save(); } }, { icon: 'fit', label: 'Esticar', fn: () => { fitItem(it, 'stretch'); save(); } }] : []),
      ...(vis ? [{ icon: 'rotate', label: 'Girar 90°', fn: () => { if (it.locked) return toast('Item bloqueado: desbloqueie para girar.'); it.rot = (((Math.round((it.rot || 0) / 90) * 90 + 90 + 180) % 360) - 180); it.fitMode = 'free'; captureRel(it); save(); } }, { icon: 'rotate', label: 'Zerar rotação', fn: () => { it.rot = 0; it.fitMode = 'free'; captureRel(it); save(); } }] : []),
      '-', { icon: it.locked ? 'unlock' : 'lock', label: it.locked ? 'Desbloquear posição' : 'Bloquear posição', fn: () => toggleLock(it) },
      { icon: it.visible ? 'eyeOff' : 'eye', label: it.visible ? 'Ocultar na saída' : 'Mostrar na saída', fn: () => toggleVisible(it) },
      '-', { icon: 'trash', label: 'Remover', danger: true, fn: () => removeItem(id) },
    ]);
  }
  function onClick(e) {
    try { const a = audio(); a && a.resume(); } catch (_) {}
    if (R.needGesture) playAll();
    if (e.target.closest('[data-edit]')) return;
    const act = e.target.closest('[data-act]');
    if (act) { const a = act.dataset.act; if (a === 'close') closeWindow(); if (a === 'min') { R.min = !R.min; if (!R.min) syncPhoneControlPosition(); renderPanel(); } return; }
    const el = e.target.closest('[data-m]'); if (!el || el.classList.contains('dis')) return; const a = el.dataset.m, id = el.dataset.id;
    if (a === 'fmt' || a === 'q' || a === 'orient') {
      if (R.streaming) { toast('Pare a transmissão para mudar o formato.'); return; }
      const v = el.dataset.v; setFormat(a === 'fmt' ? { fmt: v } : a === 'q' ? { q: +v } : { orient: v }); return;
    }
    if (a === 'item' || a === 'name') { const iid = el.closest('[data-m="item"]').dataset.id; if (R.sel !== iid) { R.sel = iid; paintDocks(); } return; }
    if (a === 'eye') { const it = findItem(id); if (it) toggleVisible(it); }
    if (a === 'lock') { const it = findItem(id); if (it) toggleLock(it); }
    if (a === 'mute') { const it = findItem(id); if (it) { it.muted = !it.muted; applyAudio(it); save(); paintDocks(); } }
    if (a === 'monitor') { const it = findItem(id); if (it) { it.monitor = !it.monitor; applyAudio(it); save(); paintDocks(); } }
    if (a === 'add') { const r = el.getBoundingClientRect(); addMenu(r.left, r.bottom + 2); }
    if (a === 'src-del') R.sel && removeItem(R.sel);
    if (a === 'src-up') moveItem(R.sel, true);
    if (a === 'src-down') moveItem(R.sel, false);
    if (a === 'src-rename') R.sel && startEdit(R.sel);
    if (a === 'src-props') openProps(R.sel);
    if (a === 'stream') (R.streaming ? stopStreaming() : startStreaming());
    if (a === 'settings') { R.modal = { type: 'settings' }; paintModal(); }
    if (a === 'modal-close') { R.modal = null; paintModal(); }
    if (a === 'modal-ok') modalOk();
    if (a === 'modal-rot90' || a === 'modal-rot0') { const f = q('#f-rot'); if (f) { const cur = parseFloat(f.value) || 0; f.value = a === 'modal-rot0' ? 0 : ((Math.round(cur / 90) * 90 + 90 + 180) % 360) - 180; } }
    if (a === 'modal-fit' || a === 'modal-cover' || a === 'modal-stretch') { const m = R.modal, it = findItem(m.id); if (it) { fitItem(it, a === 'modal-fit' ? 'fit' : a === 'modal-cover' ? 'cover' : 'stretch'); R.modal = { ...m }; save(); paintModal(); } }
    if (a === 'modal-reopen') {
      const m = R.modal, it = findItem(m.id);
      if (it) pickFiles(it.kind, false, (fs) => { const f = fs[0]; it.path = f.name; delete R.missing[it.id]; idbPut(it.id, f); mountFile(it, f, true); R.modal = { ...m }; save(); paint(); });
    }
  }
  function onDbl(e) {
    if (e.target.closest('.oic') || e.target.closest('[data-edit]')) return;
    const el = e.target.closest('[data-m="item"]'); if (el) startEdit(el.dataset.id);
  }
  function onKey(e) {
    if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-edit')) {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); commitEdit(); } else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
      return;
    }
    if (!R.modal) return; e.stopPropagation();
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') modalOk();
    if (e.key === 'Escape') { R.modal = null; paintModal(); }
  }
  function onCtx(e) {
    const it = e.composedPath().find((n) => n.dataset && n.dataset.m === 'item');
    if (it) { e.preventDefault(); itemMenu(e, it.dataset.id); }
  }
  function onChange(e) {
    if (e.target.id === 'f-target') { const usb = e.target.value === 'iphone'; q('#f-rtmp').style.display = usb ? 'none' : ''; q('#f-usb-note').style.display = usb ? '' : 'none'; }
    if (e.target.id === 'f-preset') { const p = PRESETS.find((x) => x.id === e.target.value); if (p && p.url) { q('#f-url').value = p.url; q('#f-key').value = p.key; } q('#f-rtmp-settings').style.display = e.target.value === 'iphone' ? 'none' : ''; q('#f-usb-info').style.display = e.target.value === 'iphone' ? '' : 'none'; }
    if (e.target.id === 'f-ratio') setFormat({ ratio: e.target.value });
    if (e.target.dataset && e.target.dataset.vol) save();
  }
  function onInput(e) {
    const id = e.target.dataset && e.target.dataset.vol; if (!id) return;
    const it = findItem(id); if (!it) return; it.volume = Math.max(0, Math.min(1, +e.target.value / 100));
    applyAudio(it); const lbl = q(`[data-volv="${id}"]`); if (lbl) lbl.textContent = Math.round(it.volume * 100) + '%'; save();
  }
  function onFocusOut(e) { if (R.painting) return; if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-edit') && R.editing) commitEdit(); }
  const hasFiles = (e) => !!(e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files'));
  let dropT = 0;
  function onDragOver(e) {
    if (R.min || !hasFiles(e)) return; e.preventDefault(); try { e.dataTransfer.dropEffect = 'copy'; } catch (_) {}
    panel.classList.add('dropping'); clearTimeout(dropT); dropT = setTimeout(() => panel.classList.remove('dropping'), 160);
  }
  function onDrop(e) {
    if (R.min || !hasFiles(e)) return; e.preventDefault(); clearTimeout(dropT); panel.classList.remove('dropping');
    const fs = [...e.dataTransfer.files]; if (fs.length) addFiles(fs);
  }

  let pairedPhoneControl = null;
  function syncPhoneControlPosition() {
    const header = document.querySelector('.pm-drag');
    const phone = document.querySelector('[data-phone-control-window]') ||
      header?.closest('.react-draggable') || header?.parentElement;
    if (!phone || phone.hidden) {
      pairedPhoneControl = null;
      return;
    }
    if (pairedPhoneControl === phone) return;
    const rect = phone.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pairedPhoneControl = phone;
    placeBesidePhoneControl(rect);
    applyGeom();
  }
  function placeBesidePhoneControl(rect) {

    const gap = 8;
    const right = innerWidth - rect.right - gap * 2;
    const left = rect.left - gap * 2;
    const onRight = right >= MIN_W || right >= left;
    const available = onRight ? right : left;
    if (available >= 360) {
      G.w = Math.min(G.w, available);
      G.x = onRight ? rect.right + gap : rect.left - gap - G.w;
      G.y = rect.top;
      return;
    }

    const below = innerHeight - rect.bottom - gap * 2;
    const above = rect.top - gap * 2;
    const onBottom = below >= MIN_H || below >= above;
    const height = onBottom ? below : above;
    if (height >= 300) {
      G.h = Math.min(G.h, height);
      G.x = rect.left;
      G.y = onBottom ? rect.bottom + gap : rect.top - gap - G.h;
    }
  }
  async function openWindow() {
    ensureHost(); if (!R.loaded) await load();
    if (!panel) {
      buildPanel(); const root = shadow.querySelector('.root');
      root.addEventListener('click', onClick); root.addEventListener('dblclick', onDbl); root.addEventListener('keydown', onKey); root.addEventListener('contextmenu', onCtx);
      root.addEventListener('change', onChange); root.addEventListener('input', onInput); root.addEventListener('focusout', onFocusOut);
      root.addEventListener('dragover', onDragOver); root.addEventListener('drop', onDrop);
    } else panel.style.display = 'flex';
    R.open = true; R.min = false;
    pairedPhoneControl = null; syncPhoneControlPosition();
    renderPanel(); reconcile(); playAll(); ensureLoop(); updateButton();
  }
  function closeWindow() {
    R.open = false; if (panel) panel.style.display = 'none'; closeCtx();
    if (!R.streaming) { for (const id of [...rt.keys()]) { const it = findItem(id); if (it && (it.kind === 'screen' || it.kind === 'camera')) unmount(id); } pauseAll(); }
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
