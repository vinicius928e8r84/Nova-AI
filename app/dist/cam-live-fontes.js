window.CamLiveFontes = (function () {
  'use strict';
  const { KINDS } = window.CamLiveDados;
  const { idbDel, idbPut, mkItem } = window.CamLiveModelo;

  const TIPOS_PELO_MIME = ['image', 'video', 'audio'];
  const EXTENSOES_POR_TIPO = [
    ['image', /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/],
    ['video', /\.(mp4|m4v|mov|webm|mkv|ogv)$/],
    ['audio', /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac)$/],
  ];

  const mixerDeAudio = () => window.CamLiveAudio || null;
  const tipoPeloMime = (mime) => TIPOS_PELO_MIME.find((tipo) => mime.startsWith(`${tipo}/`));
  const tipoPelaExtensao = (nome) => { const achado = EXTENSOES_POR_TIPO.find(([, padrao]) => padrao.test(nome)); return achado && achado[0]; };
  const tipoDoArquivo = (arquivo, dica) => tipoPeloMime((arquivo.type || '').toLowerCase()) || tipoPelaExtensao((arquivo.name || '').toLowerCase()) || dica || null;
  const nomeSemExtensao = (arquivo) => arquivo.name.replace(/\.[^.]+$/, '') || arquivo.name;
  const eDeCaptura = (item) => item.kind === 'screen' || item.kind === 'camera';
  const precisaDeCaptura = (item) => item.visible && eDeCaptura(item);
  const sobrouCaptura = (item, precisam) => eDeCaptura(item) && !precisam.has(item.id);
  const deveSoltar = (item, precisam) => !item || sobrouCaptura(item, precisam);
  const eTela = (fonte) => /^screen:/.test(fonte.id);
  const telaPreferida = (fontes) => { const lista = fontes || []; return lista.find(eTela) || lista[0]; };
  const dentroDaLista = (lista, indice) => indice >= 0 && indice < lista.length;
  const pararTrilhas = (fluxo) => fluxo.getTracks().forEach((trilha) => trilha.stop());
  const parametrosDoMixer = (item) => ({ volume: item.volume, muted: item.muted, visible: item.visible, monitor: item.monitor });

  function soltarMidia(fonte) {
    if (!fonte.media) return;
    try { fonte.media.pause(); fonte.media.removeAttribute('src'); fonte.media.load(); } catch (_) {}
  }

  function soltarVideo(fonte) {
    if (!fonte.video || fonte.video === fonte.media) return;
    try { fonte.video.pause(); fonte.video.srcObject = null; } catch (_) {}
  }

  function soltarEndereco(fonte) {
    if (!fonte.url) return;
    try { URL.revokeObjectURL(fonte.url); } catch (_) {}
  }

  function soltarDoMixer(id, fonte) {
    try {
      const mixer = mixerDeAudio();
      if (mixer && fonte.media) mixer.detach(id);
    } catch (_) {}
  }

  function criar(contexto) {
    const { R, rt } = contexto;
    const escolhaAberta = { entrada: null };

    const deveTocar = () => R.open || R.streaming;
    const itensDaCena = () => contexto.scene().items;
    const quadroInicial = (tipo) => (KINDS[tipo].noFrame ? null : { x: 0, y: 0, w: contexto.P.video.w, h: contexto.P.video.h });
    const faltaIniciar = (item) => !rt.has(item.id) && !R.srcErr[item.id];
    const devePedir = (item) => faltaIniciar(item) && deveTocar();

    function tocarMidia(fonte) {
      const elemento = fonte && fonte.media;
      if (!elemento) return;
      const promessa = elemento.play();
      if (promessa && promessa.catch) promessa.catch(() => { R.needGesture = true; });
    }

    function applyAudio(item) {
      const mixer = mixerDeAudio();
      if (!mixer || !KINDS[item.kind].av) return;
      try { mixer.setParams(item.id, parametrosDoMixer(item)); } catch (_) {}
    }

    function playAll() {
      R.needGesture = false;
      rt.forEach((fonte) => { if (fonte.media) tocarMidia(fonte); });
    }

    function pauseAll() {
      rt.forEach((fonte) => { if (fonte.media) try { fonte.media.pause(); } catch (_) {} });
    }

    function unmount(id) {
      const fonte = rt.get(id);
      if (!fonte) return;
      soltarDoMixer(id, fonte);
      if (fonte.stream) pararTrilhas(fonte.stream);
      soltarMidia(fonte);
      soltarVideo(fonte);
      soltarEndereco(fonte);
      rt.delete(id);
    }

    function ligarAoMixer(item, elemento) {
      const mixer = mixerDeAudio();
      if (!mixer) return;
      try { mixer.attach(item.id, elemento); } catch (erro) { contexto.ipcLog('audio.attach: ' + erro.message); }
      applyAudio(item);
    }

    function montarImagem(item, endereco, ajustar) {
      const imagem = new Image();
      imagem.onload = () => { if (ajustar) contexto.fitItem(item, 'fit'); contexto.paintDocks(); };
      imagem.src = endereco;
      rt.set(item.id, { img: imagem, url: endereco });
    }

    function montarMidia(item, endereco, ajustar) {
      const elemento = document.createElement(item.kind === 'audio' ? 'audio' : 'video');
      elemento.loop = item.loop !== false;
      elemento.preload = 'auto';
      if (item.kind === 'video') elemento.playsInline = true;
      const fonte = { media: elemento, video: item.kind === 'video' ? elemento : null, url: endereco };
      rt.set(item.id, fonte);
      elemento.onloadedmetadata = () => { if (ajustar && item.kind === 'video') contexto.fitItem(item, 'fit'); contexto.paintDocks(); };
      elemento.src = endereco;
      ligarAoMixer(item, elemento);
      if (deveTocar()) tocarMidia(fonte);
    }

    function mountFile(item, arquivo, ajustar) {
      unmount(item.id);
      const endereco = URL.createObjectURL(arquivo);
      if (item.kind === 'image') montarImagem(item, endereco, ajustar);
      else montarMidia(item, endereco, ajustar);
    }

    function pedirCamera(item) {
      const video = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: contexto.P.video.fps } };
      if (item.deviceId) video.deviceId = { exact: item.deviceId };
      return navigator.mediaDevices.getUserMedia({ video, audio: false });
    }

    async function idDaTelaPeloApp() {
      if (!contexto.hasIpc) return undefined;
      const tela = telaPreferida(await contexto.bridge.invoke('screen-recorder:get-sources'));
      return tela && tela.id;
    }

    async function pedirTela(item) {
      const idDaTela = item.deviceId || await idDaTelaPeloApp();
      if (!idDaTela) throw new Error('nenhuma tela encontrada');
      const video = { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: idDaTela, maxFrameRate: contexto.P.video.fps } };
      return navigator.mediaDevices.getUserMedia({ audio: false, video });
    }

    const pedirFluxo = (item) => (item.kind === 'camera' ? pedirCamera(item) : pedirTela(item));

    function abrirEspacoDeCaptura(item) {
      const espaco = { video: document.createElement('video'), stream: null, starting: true };
      espaco.video.muted = true;
      espaco.video.playsInline = true;
      rt.set(item.id, espaco);
      return espaco;
    }

    async function ligarCaptura(item, espaco) {
      const fluxo = await pedirFluxo(item);
      if (rt.get(item.id) !== espaco) { pararTrilhas(fluxo); return false; }
      espaco.stream = fluxo;
      espaco.video.srcObject = fluxo;
      await espaco.video.play();
      delete R.srcErr[item.id];
      if (!item.frame) contexto.fitItem(item, 'fit');
      contexto.paintDocks();
      return true;
    }

    function registrarFalhaDaCaptura(item, erro) {
      R.srcErr[item.id] = (erro && erro.message) || String(erro);
      contexto.ipcLog(`fonte '${item.name}': ${R.srcErr[item.id]}`);
      rt.delete(item.id);
      contexto.toast(`Não foi possível abrir "${item.name}": ${R.srcErr[item.id]}`);
    }

    async function iniciarCaptura(item) {
      if (rt.has(item.id)) return;
      const espaco = abrirEspacoDeCaptura(item);
      try {
        if (!(await ligarCaptura(item, espaco))) return;
      } catch (erro) { registrarFalhaDaCaptura(item, erro); }
      espaco.starting = false;
    }

    function reconcile() {
      const precisam = new Set(itensDaCena().filter(precisaDeCaptura).map((item) => item.id));
      for (const [id] of [...rt]) { if (deveSoltar(contexto.findItem(id), precisam)) unmount(id); }
      itensDaCena().forEach((item) => { if (precisam.has(item.id) && devePedir(item)) iniciarCaptura(item); });
    }

    function nomeUnico(base) {
      const nomes = new Set(itensDaCena().map((item) => item.name));
      if (!nomes.has(base)) return base;
      let numero = 2;
      while (nomes.has(`${base} ${numero}`)) numero++;
      return `${base} ${numero}`;
    }

    function selecionarEAtualizar(item) {
      R.sel = item.id;
      contexto.save();
      reconcile();
      contexto.paint();
      contexto.ensureLoop();
    }

    function addFile(tipo, arquivo) {
      const item = mkItem(tipo, nomeUnico(nomeSemExtensao(arquivo)), quadroInicial(tipo), { path: arquivo.name });
      itensDaCena().push(item);
      delete R.missing[item.id];
      idbPut(item.id, arquivo);
      mountFile(item, arquivo, true);
      selecionarEAtualizar(item);
      return item;
    }

    function retomarMixer() {
      try { const mixer = mixerDeAudio(); if (mixer) mixer.resume(); } catch (_) {}
    }

    function addFiles(arquivos, dica) {
      const adicionados = [];
      let ignorados = 0;
      [...arquivos].forEach((arquivo) => {
        const tipo = tipoDoArquivo(arquivo, dica);
        if (tipo) adicionados.push(addFile(tipo, arquivo)); else ignorados++;
      });
      if (ignorados) contexto.toast(`${ignorados} arquivo(s) ignorado(s): use foto, vídeo ou áudio.`);
      retomarMixer();
      return adicionados;
    }

    function addSource(tipo) {
      const item = mkItem(tipo, nomeUnico(KINDS[tipo].label), null);
      contexto.fitItem(item, tipo === 'color' ? 'stretch' : 'fit');
      itensDaCena().push(item);
      selecionarEAtualizar(item);
    }

    function moveItem(id, subir) {
      const itens = itensDaCena();
      const de = itens.findIndex((item) => item.id === id);
      const para = de + (subir ? 1 : -1);
      if (de < 0 || !dentroDaLista(itens, para)) return;
      [itens[de], itens[para]] = [itens[para], itens[de]];
      contexto.save();
      contexto.paint();
    }

    function removeItem(id) {
      const cena = contexto.scene();
      cena.items = cena.items.filter((item) => item.id !== id);
      unmount(id);
      delete R.srcErr[id];
      delete R.missing[id];
      idbDel(id);
      if (R.sel === id) R.sel = null;
      if (R.editing === id) R.editing = null;
      contexto.save();
      contexto.paint();
    }

    function pickFiles(tipo, varios, aoEscolher) {
      const entrada = document.createElement('input');
      entrada.type = 'file';
      entrada.accept = KINDS[tipo].accept;
      entrada.multiple = !!varios;
      escolhaAberta.entrada = entrada;
      entrada.onchange = () => {
        if (entrada.files && entrada.files.length) aoEscolher([...entrada.files]);
        escolhaAberta.entrada = null;
      };
      entrada.click();
    }

    function toggleVisible(item) {
      item.visible = !item.visible;
      applyAudio(item);
      contexto.save();
      reconcile();
      contexto.paintDocks();
    }

    function toggleLock(item) {
      item.locked = !item.locked;
      contexto.save();
      contexto.paintDocks();
    }

    return { applyAudio, playAll, pauseAll, unmount, mountFile, reconcile, addFiles, addSource, moveItem, removeItem, pickFiles, toggleVisible, toggleLock };
  }

  return criar;
})();
