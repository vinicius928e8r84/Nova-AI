'use strict';

function criarAProva() {
  window.__prova = { capturas: [], escolhas: [], proximo: null, videos: new Set(), negarACamera: false, quadroEnviado: null, quadrosEnviados: 0 };
  window.__prova.raiz = () => document.getElementById('nova-cam-live-host').shadowRoot.querySelector('.root');
  window.__prova.itens = () => window.camLive.state().P.scenes[0].items;
  window.__prova.previa = () => window.__prova.raiz().querySelector('#cv');
}

function prepararORelogio() {
  const prova = window.__prova;
  const real = performance.now.bind(performance);
  const relogio = { parado: null, deslocamento: 0 };
  performance.now = () => relogio.parado ?? real() + relogio.deslocamento;
  Date.prototype.toLocaleTimeString = () => '12:34:56';
  prova.pararORelogio = (emMs) => { relogio.parado = emMs; };
  prova.soltarORelogio = () => {
    if (relogio.parado === null) return;
    relogio.deslocamento = relogio.parado - real();
    relogio.parado = null;
  };
}

function espiarAsCapturas() {
  const prova = window.__prova;
  const pedirMidia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const tipoDoPedido = (restricoes) => (restricoes.video && restricoes.video.mandatory ? 'tela' : 'camera');
  const recusada = (captura) => captura.tipo === 'camera' && prova.negarACamera;
  navigator.mediaDevices.getUserMedia = async (restricoes) => {
    const captura = { tipo: tipoDoPedido(restricoes), erro: null };
    prova.capturas.push(captura);
    if (recusada(captura)) {
      captura.erro = 'NotAllowedError';
      throw new DOMException('Permissão negada pela prova', 'NotAllowedError');
    }
    const fluxo = await pedirMidia(restricoes);
    captura.fluxo = fluxo;
    return fluxo;
  };
}

function acompanharOsVideos() {
  const prova = window.__prova;
  const tocar = HTMLMediaElement.prototype.play;
  const ehVideoDeArquivo = (elemento) => elemento instanceof HTMLVideoElement && !elemento.srcObject;
  HTMLMediaElement.prototype.play = function () {
    if (ehVideoDeArquivo(this)) prova.videos.add(this);
    return tocar.call(this);
  };
  const jaEsta = (video, segundos) => video.readyState < 1 || Math.abs(video.currentTime - segundos) < 0.001;
  const pararEm = (video, segundos) => new Promise((resolver) => {
    video.pause();
    if (jaEsta(video, segundos)) { resolver(); return; }
    video.addEventListener('seeked', resolver, { once: true });
    setTimeout(resolver, 3000);
    video.currentTime = segundos;
  });
  prova.pararOsVideos = async () => {
    for (const video of prova.videos) await pararEm(video, 0.5);
    return prova.videos.size;
  };
}

function responderAEscolhaDeArquivo() {
  const prova = window.__prova;
  const clicarNaEntrada = HTMLInputElement.prototype.click;
  const escolhaPreparada = (entrada) => entrada.type === 'file' && prova.proximo;
  HTMLInputElement.prototype.click = function () {
    if (!escolhaPreparada(this)) return clicarNaEntrada.call(this);
    prova.escolhas.push({ accept: this.accept, multiple: this.multiple });
    const transferencia = new DataTransfer();
    transferencia.items.add(prova.proximo);
    prova.proximo = null;
    this.files = transferencia.files;
    this.dispatchEvent(new Event('change'));
    return undefined;
  };
  prova.prepararArquivo = (nome, tipo, base64) => {
    const bytes = Uint8Array.from(atob(base64), (letra) => letra.charCodeAt(0));
    prova.proximo = new File([bytes], nome, { type: tipo });
  };
}

function espiarOCodificador() {
  const prova = window.__prova;
  const QUADRO_GUARDADO = 20;
  const Original = window.VideoFrame;
  window.VideoFrame = function (fonte, opcoes) {
    prova.quadrosEnviados += 1;
    if (prova.quadrosEnviados === QUADRO_GUARDADO) prova.quadroEnviado = fonte.toDataURL('image/png');
    return new Original(fonte, opcoes);
  };
  prova.ligarORtmp = (url, chave) => {
    const { stream } = window.camLive.state().P;
    Object.assign(stream, { target: 'rtmp', url, key: chave });
  };
}

function espiarOsCodificadoresEscolhidos() {
  const prova = window.__prova;
  const escolhas = { perguntas: [], configuracoes: [], jpeg: [] };
  prova.codificadores = escolhas;
  const perguntar = VideoEncoder.isConfigSupported.bind(VideoEncoder);
  VideoEncoder.isConfigSupported = async (config) => {
    const suporte = await perguntar(config);
    escolhas.perguntas.push({ motor: config.hardwareAcceleration, codec: config.codec, aceita: suporte.supported });
    return suporte;
  };
  const configurar = VideoEncoder.prototype.configure;
  VideoEncoder.prototype.configure = function (config) {
    const { codec, width, height, bitrate, framerate, hardwareAcceleration, latencyMode, bitrateMode, avc } = config;
    escolhas.configuracoes.push({ codec, width, height, bitrate, framerate, hardwareAcceleration, latencyMode, bitrateMode, avc });
    return configurar.call(this, config);
  };
  const paraBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (aoTerminar, tipo, qualidade) {
    const pedido = `${tipo} ${qualidade}`;
    if (!escolhas.jpeg.includes(pedido)) escolhas.jpeg.push(pedido);
    return paraBlob.call(this, aoTerminar, tipo, qualidade);
  };
  prova.ligarOUsb = () => { window.camLive.state().P.stream.target = 'iphone'; };
  prova.painelDaTransmissao = () => {
    const { R } = window.camLive.state();
    const selo = prova.raiz().querySelector('#badge');
    return {
      status: R.status, aoVivo: Boolean(R.liveSince), transmitindo: R.streaming, preparando: R.starting, parando: R.stopping, audio: R.audioCap, erro: R.error,
      selo: `${selo.className}|${selo.textContent}`, botao: prova.texto('[data-m="stream"]'),
    };
  };
}

function prepararOsCliques() {
  const prova = window.__prova;
  prova.isolarAJanela = () => {
    const estilo = document.createElement('style');
    estilo.textContent = 'body > *:not(#nova-cam-live-host) { visibility: hidden !important; } html, body { background: #000 !important; }';
    document.head.appendChild(estilo);
  };
  const comOTexto = (texto) => (elemento) => !texto || elemento.textContent.trim() === texto;
  prova.clicar = (seletor, texto) => {
    const achado = [...prova.raiz().querySelectorAll(seletor)].find(comOTexto(texto));
    if (!achado) throw new Error(`sem ${seletor} ${texto || ''}`);
    achado.click();
  };
  prova.idDoNome = (nome) => prova.itens().find((item) => item.name === nome).id;
}

function prepararOsPontos() {
  const prova = window.__prova;
  const daSaida = (x, y) => {
    const canvas = prova.previa(), caixa = canvas.getBoundingClientRect(), escala = caixa.width / canvas.width;
    return { x: caixa.left + x * escala, y: caixa.top + y * escala };
  };
  const quadroDe = (nome) => prova.itens().find((item) => item.name === nome).frame;
  prova.cantoDe = (nome) => { const quadro = quadroDe(nome); return daSaida(quadro.x, quadro.y); };
  prova.centroDe = (nome) => { const quadro = quadroDe(nome); return daSaida(quadro.x + quadro.w / 2, quadro.y + quadro.h / 2); };
  prova.topoDe = (nome) => { const quadro = quadroDe(nome); return daSaida(quadro.x + quadro.w / 2, quadro.y); };
  prova.bordaDireitaDe = (nome) => { const quadro = quadroDe(nome); return daSaida(quadro.x + quadro.w, quadro.y + quadro.h / 2); };
  prova.quadroDaPrevia = () => prova.previa().toDataURL('image/png');
}

function prepararOsNomes() {
  const prova = window.__prova;
  const nomeDoId = (id) => { const achado = prova.itens().find((item) => item.id === id); return achado ? achado.name : '(item removido)'; };
  prova.porNome = (mapa) => Object.fromEntries(Object.entries(mapa).map(([id, valor]) => [nomeDoId(id), valor]));
  prova.selecionado = (id) => (id ? nomeDoId(id) : null);
}

function prepararOsTextos() {
  const prova = window.__prova;
  prova.texto = (seletor) => { const elemento = prova.raiz().querySelector(seletor); return elemento ? elemento.textContent.replace(/\s+/g, ' ').trim() : null; };
  prova.html = (seletor) => {
    const elemento = prova.raiz().querySelector(seletor);
    if (!elemento) return null;
    const copia = elemento.cloneNode(true);
    copia.querySelectorAll('[data-meter] i').forEach((medidor) => medidor.removeAttribute('style'));
    copia.querySelectorAll('[data-mdb]').forEach((nivel) => { nivel.textContent = ''; });
    return prova.itens().reduce((html, item) => html.split(item.id).join(`<${item.name}>`), copia.innerHTML);
  };
  prova.semNivelDoAudio = (texto) => texto && texto.replace(/(-?\d+|-∞) dB/g, '… dB');
  prova.semAtraso = (texto) => texto && texto.replace(/Atrasados: \d+/, 'Atrasados: …').replace(/\d+ fps/, '… fps');
}

function prepararOsCampos() {
  const prova = window.__prova;
  const emitir = (elemento, evento) => elemento.dispatchEvent(evento);
  const campo = (seletor) => {
    const achado = prova.raiz().querySelector(seletor);
    if (!achado) throw new Error(`sem ${seletor}`);
    return achado;
  };
  prova.digitar = (seletor, valor) => { campo(seletor).value = valor; };
  prova.mudar = (seletor, valor) => {
    const elemento = campo(seletor);
    elemento.value = valor;
    emitir(elemento, new Event('change', { bubbles: true, composed: true }));
  };
  prova.teclar = (seletor, tecla) => emitir(campo(seletor), new KeyboardEvent('keydown', { key: tecla, bubbles: true, composed: true, cancelable: true }));
  prova.duploClique = (seletor) => emitir(campo(seletor), new MouseEvent('dblclick', { bubbles: true, composed: true, cancelable: true }));
  prova.arrastarOVolume = (seletor, valor) => {
    const elemento = campo(seletor);
    elemento.value = valor;
    emitir(elemento, new Event('input', { bubbles: true, composed: true }));
  };
  prova.menuDe = (seletor) => {
    const caixa = campo(seletor).getBoundingClientRect();
    const centro = { clientX: Math.round(caixa.x + caixa.width / 2), clientY: Math.round(caixa.y + caixa.height / 2) };
    emitir(campo(seletor), new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, ...centro }));
  };
  prova.camposDoModal = () => {
    const modal = prova.raiz().querySelector('#modal');
    if (!modal) return null;
    return Object.fromEntries([...modal.querySelectorAll('input[id], select[id]')].map((elemento) => [elemento.id, elemento.type === 'checkbox' ? elemento.checked : elemento.value]));
  };
}

function prepararOEstado() {
  const prova = window.__prova;
  const arredondar = (quadro) => quadro && Object.fromEntries(Object.entries(quadro).map(([chave, valor]) => [chave, Math.round(valor)]));
  const resumoDoItem = (item) => ({ nome: item.name, tipo: item.kind, visivel: item.visible, travado: !!item.locked, giro: Math.round((item.rot || 0) * 100) / 100, cor: item.color || null, quadro: arredondar(item.frame) });
  prova.estado = () => {
    const { R, P } = window.camLive.state();
    return {
      itens: prova.itens().map(resumoDoItem),
      selecionado: prova.selecionado(R.sel),
      erros: prova.porNome(R.srcErr),
      video: { w: P.video.w, h: P.video.h, fps: P.video.fps },
      transmitindo: R.streaming,
      docas: prova.semNivelDoAudio(prova.texto('#docks')),
      formato: prova.texto('#fbar'),
      rodape: prova.semAtraso(prova.texto('.ostatus')),
      aviso: prova.texto('#toast'),
      modal: prova.texto('#modal'),
      menu: prova.texto('.ctxm'),
      html: { docas: prova.html('#docks'), formato: prova.html('#fbar'), modal: prova.html('#modal'), menu: prova.html('.ctxm') },
      camposDoModal: prova.camposDoModal(),
      geometria: window.camLive.state().G,
      capturas: prova.capturas.map(({ tipo, erro, fluxo }) => ({ tipo, erro, trilhas: fluxo ? fluxo.getTracks().map((trilha) => trilha.readyState) : null })),
      escolhas: prova.escolhas,
    };
  };
}

function prepararAsRegioes() {
  const prova = window.__prova;
  const retangulo = (elemento, base) => { const r = elemento.getBoundingClientRect(); return { x: r.x - base.x, y: r.y - base.y, w: r.width, h: r.height }; };
  prova.regioes = () => {
    const painel = prova.raiz().querySelector('.panel').getBoundingClientRect();
    const mascaras = [...prova.raiz().querySelectorAll('[data-meter], [data-mdb], .ostatus, #toast')];
    return { larguraDaPagina: window.innerWidth, painel: { x: painel.x, y: painel.y, w: painel.width, h: painel.height }, mascaras: mascaras.map((elemento) => retangulo(elemento, painel)) };
  };
}

function prepararAInteracao() {
  const prova = window.__prova;
  prova.soltarArquivo = (nome, tipo, base64) => {
    const bytes = Uint8Array.from(atob(base64), (letra) => letra.charCodeAt(0));
    const transferencia = new DataTransfer();
    transferencia.items.add(new File([bytes], nome, { type: tipo }));
    const painel = prova.raiz().querySelector('.panel');
    const opcoes = { bubbles: true, composed: true, cancelable: true, dataTransfer: transferencia };
    painel.dispatchEvent(new DragEvent('dragover', opcoes));
    painel.dispatchEvent(new DragEvent('drop', opcoes));
  };
  prova.criarPhoneControl = ({ x, y, w, h }) => {
    const janela = document.createElement('div');
    janela.id = 'phone-control-de-prova';
    janela.setAttribute('data-phone-control-window', '');
    Object.assign(janela.style, { position: 'fixed', left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    document.body.appendChild(janela);
  };
  const phoneControl = () => document.getElementById('phone-control-de-prova');
  prova.moverPhoneControl = ({ x, y, w, h }) => Object.assign(phoneControl().style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  prova.esconderPhoneControl = (escondido) => { phoneControl().hidden = escondido; };
  prova.tamanhoDaTela = () => ({ w: window.innerWidth, h: window.innerHeight });
}

const AUXILIARES_DA_PAGINA = [criarAProva, prepararORelogio, espiarAsCapturas, acompanharOsVideos, responderAEscolhaDeArquivo, espiarOCodificador, espiarOsCodificadoresEscolhidos, prepararOsCliques, prepararOsPontos, prepararOsCampos, prepararOsNomes, prepararOsTextos, prepararOEstado, prepararAsRegioes, prepararAInteracao];

module.exports = { AUXILIARES_DA_PAGINA };
