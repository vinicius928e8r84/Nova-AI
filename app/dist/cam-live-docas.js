(function () {
  'use strict';
  const { KINDS, RATIOS } = window.CamLiveDados;

  const FPS_MAXIMO_PELO_USB = 30;
  const AVISO_DURA_MS = 4500;
  const MARGEM_DO_MENU = 4;
  const INTERVALO_DAS_ESTATISTICAS_MS = 1000;
  const COR_DO_PERIGO = '#ff7b7b';
  const BOLINHA_NO_AR = '#ff4d4d';
  const BOLINHA_PARADA = '#7c8196';
  const STATUS_NO_AR = 'AO VIVO';
  const SEPARADOR_DA_DOCA = '\n      ';
  const SEPARADOR_DOS_CONTROLES = '\n        ';
  const TEXTO_SEM_ITENS = '<div class="aempty">Nenhum item. Use + para adicionar foto, vídeo, áudio e mais.</div>';
  const AVISO_SEM_MIXER = '<div class="awarn">Módulo de áudio indisponível nesta instalação: a transmissão sai só com vídeo.</div>';
  const AVISO_DO_FORMATO = 'O formato não pode ser mudado durante a transmissão. Pare a transmissão para alterar.';
  const DESTINO_DO_IPHONE = 'Destino: iPhone por USB<br>Rede configurada automaticamente<br>Áudio das cenas → iPhone<br>';
  const DESTINO_AUTOMATICO = 'Destino: iPhone por USB<br>Conexão automática — sem IP ou servidor';

  const kindLabel = (item) => KINDS[item.kind].label;
  const formatarTempo = (segundos) => [(segundos / 3600) | 0, ((segundos / 60) | 0) % 60, segundos % 60].map((numero) => String(numero).padStart(2, '0')).join(':');
  const classeDaLinha = (ligado, classe) => (ligado ? classe : '');
  const dock = (titulo, icone, corpo, ic) => `<div class="dock"><div class="dhead">${ic(icone, 14)}${titulo}</div>${corpo}</div>`;

  function rotuloDoBotaoDeTransmitir(R, stream) {
    if (R.starting) return 'Preparando…';
    if (R.streaming) return 'Parar Transmissão';
    return stream.target === 'rtmp' ? 'Iniciar Transmissão' : 'Transmitir para o iPhone';
  }

  function textoDoDestino(stream, esc) {
    if (stream.target === 'iphone') return DESTINO_DO_IPHONE;
    const linha = stream.target === 'rtmp' ? `Servidor: ${esc(stream.url)}` : DESTINO_AUTOMATICO;
    return `${linha}<br>`;
  }

  const quadrosPorSegundo = (stream, video) => (stream.target === 'iphone' ? Math.min(FPS_MAXIMO_PELO_USB, video.fps) : video.fps);
  const detalhesDoRtmp = (stream) => (stream.target === 'rtmp' ? `, ${stream.bitrate} kbps${stream.dyn ? ', bitrate dinâmico' : ''}` : '');

  window.CamLiveDocas = function (contexto) {
    const { R, scene, findItem, save, ic, esc } = contexto;
    const q = (seletor) => contexto.q(seletor);
    let temporizadorDoAviso;
    let menuAberto = null, fecharAoClicarFora = null;

    function segmento(modo, atual, opcoes) {
      const botoes = opcoes.map(([valor, rotulo, icone]) => `<b data-m="${modo}" data-v="${valor}" class="${String(valor) === String(atual) ? 'on' : ''}">${icone || ''}${rotulo}</b>`);
      return `<span class="seg">${botoes.join('')}</span>`;
    }

    function formatHTML() {
      const video = contexto.P.video, travado = R.streaming;
      const proporcoes = RATIOS[video.fmt].map((r) => `<option value="${r[0]}" ${r[0] === video.ratio ? 'selected' : ''}>${esc(r[2])}</option>`).join('');
      return [
        segmento('fmt', video.fmt, [['pc', 'Computador', ic('monitor', 13)], ['phone', 'Celular', '']]),
        `<select id="f-ratio" title="Proporção" ${travado ? 'disabled' : ''}>${proporcoes}</select>`,
        segmento('q', video.q, [[720, 'HD 720p', ''], [1080, 'Full HD 1080p', '']]),
        segmento('orient', video.orient, [['land', 'Deitado', ic('rectH', 14)], ['port', 'Em pé', ic('rectV', 14)]]),
        `<span class="sp"></span><span class="fres" title="Resolução da transmissão">${video.w}×${video.h}</span>`,
      ].join(SEPARADOR_DA_DOCA);
    }

    function paintFormat() {
      const e = q('#fbar'); if (!e) return;
      e.className = 'fbar' + classeDaLinha(R.streaming, ' lock');
      e.title = R.streaming ? AVISO_DO_FORMATO : '';
      e.innerHTML = formatHTML();
    }

    const subtituloDaLinha = (item) => {
      if (R.srcErr[item.id]) return 'sem sinal';
      return R.missing[item.id] ? 'arquivo ausente' : kindLabel(item);
    };

    const nomeDaLinha = (item) => (R.editing === item.id
      ? `<input data-edit value="${esc(item.name)}" maxlength="80">`
      : `<span class="nm" data-m="name" title="Duplo clique para renomear">${esc(item.name)}</span>`);

    const olhoDaLinha = (item) => {
      const [classe, titulo, icone] = item.visible ? ['', 'Ocultar na saída', 'eye'] : ['off', 'Mostrar na saída', 'eyeOff'];
      return `<span class="oic ${classe}" data-m="eye" data-id="${item.id}" title="${titulo}">${ic(icone, 14)}</span>`;
    };

    const cadeadoDaLinha = (item) => {
      const [classe, titulo, icone] = item.locked ? ['amber', 'Desbloquear (permite mover)', 'lock'] : ['off', 'Bloquear posição', 'unlock'];
      return `<span class="oic ${classe}" data-m="lock" data-id="${item.id}" title="${titulo}">${ic(icone, 13)}</span>`;
    };

    function itemRow(item) {
      const selecionado = item.id === R.sel ? 'osel' : '', oculto = item.visible ? '' : 'hid';
      return [
        `<div class="orow ${selecionado} ${oculto}" data-m="item" data-id="${item.id}">`,
        olhoDaLinha(item),
        cadeadoDaLinha(item),
        ic(KINDS[item.kind].icon, 14),
        nomeDaLinha(item),
        `<small style="opacity:.55;font-size:11px;white-space:nowrap">${subtituloDaLinha(item)}</small></div>`,
      ].join(SEPARADOR_DA_DOCA);
    }

    function audioRow(item) {
      const porcento = Math.round(item.volume * 100);
      const mudo = `<span class="oic ${item.muted ? 'on' : ''}" data-m="mute" data-id="${item.id}" title="${item.muted ? 'Ativar som' : 'Mudo'}">${ic(item.muted ? 'volumeX' : 'volume', 14)}</span>`;
      const monitor = `<span class="oic ${item.monitor ? 'mon' : ''}" data-m="monitor" data-id="${item.id}" title="${item.monitor ? 'Parar de ouvir (fone)' : 'Ouvir no fone (monitorar)'}">${ic('headphones', 14)}</span>`;
      const nome = `<span class="aname">${ic(KINDS[item.kind].icon, 12)}<span style="overflow:hidden;text-overflow:ellipsis">${esc(item.name)}${item.visible ? '' : ' (oculto)'}</span></span>`;
      const primeira = `<div class="ar1">${nome}\n        ${mudo}\n        ${monitor}</div>`;
      const segunda = `<div class="ar2"><div class="mt" data-meter="${item.id}"><i></i></div><input type="range" min="0" max="100" value="${porcento}" data-vol="${item.id}" title="Volume"><small data-volv="${item.id}">${porcento}%</small></div></div>`;
      return [`<div class="arow ${item.visible ? '' : 'ahid'}" data-id="${item.id}">`, primeira, segunda].join(SEPARADOR_DA_DOCA);
    }

    function ferramentasDaDoca(temSelecao) {
      const abaixoDaSelecao = (acao, titulo, conteudo) => `<b data-m="${acao}" class="${temSelecao ? '' : 'dis'}" title="${titulo}">${conteudo}</b>`;
      return [
        `<b data-m="add" title="Adicionar foto, vídeo, áudio, captura...">${ic('plus')}</b>`,
        abaixoDaSelecao('src-del', 'Remover', ic('minus')),
        abaixoDaSelecao('src-up', 'Subir', ic('up')),
        abaixoDaSelecao('src-down', 'Descer', ic('down')),
        abaixoDaSelecao('src-rename', 'Renomear', ic('edit', 13)),
        `<b data-m="src-props" class="${temSelecao ? '' : 'dis'}" style="margin-left:auto">${ic('sliders', 13)} Propriedades</b>`,
      ].join('');
    }

    function docaDeCenas(itens) {
      const lista = itens.length ? itens.map((item) => itemRow(item)).join('') : TEXTO_SEM_ITENS;
      const temSelecao = Boolean(R.sel && findItem(R.sel));
      return dock('Cenas', 'layers', `<div class="dbody">${lista}</div><div class="dtools">${ferramentasDaDoca(temSelecao)}</div>`, ic);
    }

    function docaDeAudio(itens) {
      const mixer = contexto.audio();
      const canais = itens.filter((item) => KINDS[item.kind].av);
      const corpo = mixer && canais.length
        ? canais.map((item) => audioRow(item)).join('')
        : `<div class="aempty">Adicione um vídeo ou áudio em Cenas. O CAM LIVE nunca usa o microfone nem o áudio do computador.${mixer ? '' : AVISO_SEM_MIXER}</div>`;
      return dock('Áudio', 'volume', `<div class="dbody">${corpo}</div><div class="aout"><b>Saída</b><div class="mt" data-meter="master"><i></i></div><small data-mdb>-∞ dB</small></div>`, ic);
    }

    function docaDeControles() {
      const { stream, video } = contexto.P;
      const botao = `<button class="obtn big ${R.streaming ? 'red' : 'blue'}" data-m="stream" ${R.starting ? 'disabled' : ''}>${ic(R.streaming ? 'stop' : 'radio', 14)} ${rotuloDoBotaoDeTransmitir(R, stream)}</button>`;
      const configuracoes = `<button class="obtn big" data-m="settings">${ic('settings', 14)} Configurações</button>`;
      const resumo = `<div style="margin-top:auto;font-size:11px;color:#8b90a6;line-height:1.5;word-break:break-all">${textoDoDestino(stream, esc)}${video.w}×${video.h} @ ${quadrosPorSegundo(stream, video)} fps${detalhesDoRtmp(stream)}</div></div>`;
      const corpo = ['<div class="dbody" style="padding:8px;display:flex;flex-direction:column;gap:6px;overflow:hidden">', botao, configuracoes, resumo].join(SEPARADOR_DOS_CONTROLES);
      return dock('Controles', 'radio', corpo, ic);
    }

    function docksHTML() {
      const itens = [...scene().items].reverse();
      return [docaDeCenas(itens), docaDeAudio(itens), docaDeControles()].join(SEPARADOR_DA_DOCA);
    }

    function guardarOCampoDeEdicao() {
      const campo = R.editing && q('[data-edit]');
      return campo ? { v: campo.value, s: campo.selectionStart, e: campo.selectionEnd } : null;
    }

    function devolverOCampoDeEdicao(guardado) {
      if (!R.editing) return;
      const campo = q('[data-edit]');
      if (!campo || !guardado) return;
      campo.value = guardado.v; campo.focus();
      try { campo.setSelectionRange(guardado.s, guardado.e); } catch (_) {}
    }

    function paintDocks() {
      const e = q('#docks'); if (!e) return;
      const guardado = guardarOCampoDeEdicao();
      R.painting = true; e.innerHTML = docksHTML(); R.painting = false;
      devolverOCampoDeEdicao(guardado);
      contexto.cacheMeters();
    }

    function paint() { paintDocks(); paintFormat(); contexto.paintModal(); updateStatusDom(); }

    function startEdit(id) { R.sel = id; R.editing = id; paintDocks(); const i = q('[data-edit]'); if (i) { i.focus(); i.select(); } }

    const nomeDigitado = (campo) => campo.value.trim();
    const trocaOnome = (item, campo) => Boolean(nomeDigitado(campo)) && nomeDigitado(campo) !== item.name;
    const temItemECampo = (item, campo) => Boolean(item) && Boolean(campo);
    const podeRenomear = (item, campo) => temItemECampo(item, campo) && trocaOnome(item, campo);

    function commitEdit() {
      const id = R.editing; if (!id) return;
      const campo = q('[data-edit]'), item = findItem(id);
      R.editing = null;
      if (podeRenomear(item, campo)) { item.name = nomeDigitado(campo); save(); }
      paintDocks();
    }

    function cancelEdit() { R.editing = null; paintDocks(); }

    const congestaoEmPorcento = (estatisticas) => Math.round(Math.min(100, estatisticas.cong * 100));
    const tempoNoAr = () => (R.status === STATUS_NO_AR && R.liveSince ? formatarTempo(Math.floor((Date.now() - R.liveSince) / 1000)) : '');

    function escreverNaBarra(chave, texto) {
      const e = q(`[data-st="${chave}"]`);
      if (e && e.textContent !== texto) e.textContent = texto;
    }

    function pintarOsNumeros() {
      const s = R.stats;
      escreverNaBarra('fps', s.fps.toFixed(0) + ' fps'); escreverNaBarra('kbps', s.kbps + ' kb/s'); escreverNaBarra('dropped', 'Quadros perdidos: ' + s.dropped);
      escreverNaBarra('cong', 'Congestão: ' + congestaoEmPorcento(s) + '%'); escreverNaBarra('lagged', 'Atrasados: ' + s.lagged);
      escreverNaBarra('bitrate', 'Bitrate: ' + (s.bitrate || contexto.P.stream.bitrate) + ' kbps');
    }

    function pintarABolinha() {
      const bolinha = q('#sdot');
      if (bolinha) bolinha.style.background = R.streaming ? BOLINHA_NO_AR : BOLINHA_PARADA;
    }

    function pintarOSelo() {
      const selo = q('#badge');
      if (!selo) return;
      selo.className = 'badge ' + (R.streaming ? 'live' : 'dim');
      selo.textContent = R.streaming ? R.status : 'DESCONECTADO';
    }

    function updateStatusDom() {
      if (!contexto.shadow) return;
      escreverNaBarra('status', R.status); escreverNaBarra('time', tempoNoAr());
      pintarOsNumeros();
      pintarABolinha();
      pintarOSelo();
    }

    function fecharOSegundo(agora) {
      const codificador = contexto.enc;
      R.lastTick = agora; R.stats.fps = R.streaming && codificador ? codificador.frames - R.lastFrames : 0; R.lastFrames = codificador ? codificador.frames : 0; R.stats.lagged = R.lagged;
      if (!R.streaming) { R.stats.kbps = 0; R.stats.cong = 0; }
    }

    function updateStatsDom(now) {
      if (now - R.lastTick >= INTERVALO_DAS_ESTATISTICAS_MS) fecharOSegundo(now);
      updateStatusDom();
    }

    function toast(msg) {
      const t = q('#toast'); if (!t) return;
      t.textContent = msg; t.style.opacity = 1;
      clearTimeout(temporizadorDoAviso);
      temporizadorDoAviso = setTimeout(() => { t.style.opacity = 0; }, AVISO_DURA_MS);
    }

    function closeCtx() {
      if (menuAberto) { menuAberto.remove(); menuAberto = null; }
      if (fecharAoClicarFora) { removeEventListener('pointerdown', fecharAoClicarFora, true); fecharAoClicarFora = null; }
    }

    function entradaDoMenu(entrada) {
      if (entrada === '-') return document.createElement('hr');
      const linha = document.createElement('div');
      linha.innerHTML = (entrada.icon ? ic(entrada.icon, 13) : '') + '<span>' + entrada.label + '</span>';
      if (entrada.danger) linha.style.color = COR_DO_PERIGO;
      linha.onclick = () => { closeCtx(); entrada.fn(); };
      return linha;
    }

    function posicionarOMenu(menu, x, y) {
      menu.style.left = Math.max(MARGEM_DO_MENU, Math.min(x, innerWidth - menu.offsetWidth - MARGEM_DO_MENU)) + 'px';
      menu.style.top = Math.max(MARGEM_DO_MENU, Math.min(y, innerHeight - menu.offsetHeight - MARGEM_DO_MENU)) + 'px';
    }

    function ctx(x, y, items) {
      closeCtx(); const menu = document.createElement('div'); menu.className = 'ctxm';
      items.forEach((entrada) => menu.appendChild(entradaDoMenu(entrada)));
      contexto.shadow.querySelector('.root').appendChild(menu);
      posicionarOMenu(menu, x, y); menuAberto = menu;
      fecharAoClicarFora = (evento) => { if (!evento.composedPath().includes(menu)) closeCtx(); };
      setTimeout(() => addEventListener('pointerdown', fecharAoClicarFora, true));
    }

    function addMenu(x, y) {
      const pick = (tipo) => () => contexto.pickFiles(tipo, true, (arquivos) => contexto.addFiles(arquivos, tipo));
      ctx(x, y, [
        { icon: 'image', label: 'Foto…', fn: pick('image') }, { icon: 'film', label: 'Vídeo…', fn: pick('video') }, { icon: 'music', label: 'Áudio…', fn: pick('audio') }, '-',
        { icon: 'monitor', label: 'Captura de Tela', fn: () => contexto.addSource('screen') }, { icon: 'camera', label: 'Câmera (só vídeo)', fn: () => contexto.addSource('camera') },
        { icon: 'palette', label: 'Cor', fn: () => contexto.addSource('color') }, { icon: 'test', label: 'Padrão de teste', fn: () => contexto.addSource('test') },
      ]);
    }

    return { paint, paintDocks, paintFormat, startEdit, commitEdit, cancelEdit, updateStatusDom, updateStatsDom, toast, closeCtx, ctx, addMenu };
  };
})();
