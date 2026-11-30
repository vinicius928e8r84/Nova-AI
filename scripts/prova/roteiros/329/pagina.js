'use strict';

function criarAProva() {
  window.__prova = { capturas: [], escolhas: [], proximo: null, reproducoes: 0 };
  window.__prova.raiz = () => document.getElementById('nova-cam-live-host').shadowRoot.querySelector('.root');
  window.__prova.itens = () => window.camLive.state().P.scenes[0].items;
}

function espiarAsCapturas() {
  const prova = window.__prova;
  const pedirMidia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const tipoDoPedido = (restricoes) => (restricoes.video && restricoes.video.mandatory ? 'tela' : 'camera');
  navigator.mediaDevices.getUserMedia = async (restricoes) => {
    const captura = { tipo: tipoDoPedido(restricoes), fluxo: null, erro: null };
    prova.capturas.push(captura);
    try {
      captura.fluxo = await pedirMidia(restricoes);
      return captura.fluxo;
    } catch (erro) {
      captura.erro = erro.name;
      throw erro;
    }
  };
}

function contarAsReproducoes() {
  const prova = window.__prova;
  const tocar = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    const promessa = tocar.call(this);
    if (this.srcObject) promessa.then(() => { prova.reproducoes += 1; }, () => {});
    return promessa;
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

function prepararOsNomes() {
  const prova = window.__prova;
  const nomeDoId = (id) => { const achado = prova.itens().find((item) => item.id === id); return achado ? achado.name : '(item removido)'; };
  prova.porNome = (mapa) => Object.fromEntries(Object.entries(mapa).map(([id, valor]) => [nomeDoId(id), valor]));
  prova.selecionado = (id) => (id ? nomeDoId(id) : null);
}

function prepararOsTextos() {
  const prova = window.__prova;
  prova.texto = (seletor) => { const elemento = prova.raiz().querySelector(seletor); return elemento ? elemento.textContent.replace(/\s+/g, ' ').trim() : null; };
  prova.semNivelDoAudio = (texto) => texto && texto.replace(/(-?\d+|-∞) dB/g, '… dB');
  prova.semAtraso = (texto) => texto && texto.replace(/Atrasados: \d+/, 'Atrasados: …');
}

function prepararOsResumos() {
  const prova = window.__prova;
  const arredondar = (quadro) => quadro && Object.fromEntries(Object.entries(quadro).map(([chave, valor]) => [chave, Math.round(valor)]));
  prova.trilhas = (fluxo) => (fluxo ? fluxo.getTracks().map((trilha) => `${trilha.kind}:${trilha.readyState}`) : null);
  prova.resumoDoItem = (item) => ({ nome: item.name, tipo: item.kind, visivel: item.visible, travado: !!item.locked, mudo: !!item.muted, volume: item.volume, encaixe: item.fitMode, quadro: arredondar(item.frame), caminho: item.path || null });
}

function prepararOEstado() {
  const prova = window.__prova;
  const resumoDaCaptura = (captura) => ({ tipo: captura.tipo, erro: captura.erro, trilhas: prova.trilhas(captura.fluxo) });
  prova.estado = () => {
    const { R } = window.camLive.state();
    return {
      itens: prova.itens().map(prova.resumoDoItem),
      selecionado: prova.selecionado(R.sel),
      erros: prova.porNome(R.srcErr),
      ausentes: prova.porNome(R.missing),
      aberta: R.open,
      docas: prova.semNivelDoAudio(prova.texto('#docks')),
      formato: prova.texto('#fbar'),
      rodape: prova.semAtraso(prova.texto('.ostatus')),
      aviso: prova.texto('#toast'),
      capturas: prova.capturas.map(resumoDaCaptura),
      escolhas: prova.escolhas,
    };
  };
}

function prepararAsRegioes() {
  const prova = window.__prova;
  const VIVOS = ['camera', 'screen', 'video', 'test'];
  const aoVivo = (item) => item.visible && VIVOS.includes(item.kind);
  const retangulo = (elemento, base) => { const r = elemento.getBoundingClientRect(); return { x: r.x - base.x, y: r.y - base.y, w: r.width, h: r.height }; };
  prova.regioes = () => {
    const painel = prova.raiz().querySelector('.panel').getBoundingClientRect();
    const mascaras = [...prova.raiz().querySelectorAll('[data-meter], [data-mdb], .ostatus')];
    const vivo = prova.itens().some(aoVivo);
    if (vivo) mascaras.push(prova.raiz().querySelector('.oprev'));
    return { larguraDaPagina: window.innerWidth, painel: { x: painel.x, y: painel.y, w: painel.width, h: painel.height }, mascaras: mascaras.map((elemento) => retangulo(elemento, painel)), previaMascarada: vivo };
  };
}

const AUXILIARES_DA_PAGINA = [criarAProva, espiarAsCapturas, contarAsReproducoes, responderAEscolhaDeArquivo, prepararOsCliques, prepararOsNomes, prepararOsTextos, prepararOsResumos, prepararOEstado, prepararAsRegioes];

module.exports = { AUXILIARES_DA_PAGINA };
