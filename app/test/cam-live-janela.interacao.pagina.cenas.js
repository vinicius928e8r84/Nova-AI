'use strict';

function auxiliaresDaInteracao() {
  const CHAVE_DO_ESTUDO = 'nova-camlive-studio';
  const salvos = [];
  const teclas = [];
  const reinicios = [];
  const pausas = [];
  const raiz = () => document.getElementById('nova-cam-live-host').shadowRoot.querySelector('.root');
  const canvas = () => raiz().querySelector('#cv');
  const estado = () => window.camLive.state();
  const itemPorId = (id) => estado().P.scenes[0].items.find((i) => i.id === id);
  const arredondar = (valor) => {
    if (typeof valor === 'number') return Math.round(valor * 1000) / 1000;
    if (Array.isArray(valor)) return valor.map(arredondar);
    if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([chave, interno]) => [chave, arredondar(interno)]));
    return valor;
  };
  const escala = () => canvas().width / canvas().getBoundingClientRect().width;
  const naTela = ({ x, y }) => {
    const r = canvas().getBoundingClientRect(), k = escala();
    return { x: Math.round(r.left + x / k), y: Math.round(r.top + y / k) };
  };
  const centro = (id) => {
    const f = itemPorId(id).frame;
    return { x: f.x + f.w / 2, y: f.y + f.h / 2 };
  };
  const pontoDaPrevia = (x, y) => naTela({ x, y });
  const pontoDeslocadoDoCentro = (id, dx, dy) => naTela({ x: centro(id).x + dx, y: centro(id).y + dy });
  const pontoDaAlca = (id, nome) => {
    const { HANDLES, ROT_OFF, toWorld } = window.CamLiveGeometria;
    const it = itemPorId(id), f = it.frame, alca = HANDLES.find((h) => h.id === nome);
    const local = alca ? { x: (alca.sx * f.w) / 2, y: (alca.sy * f.h) / 2 } : { x: 0, y: -f.h / 2 - ROT_OFF * escala() };
    return naTela(toWorld(f, it.rot || 0, local));
  };
  const pontoNoAngulo = (id, graus, raio) => {
    const c = centro(id), a = ((graus - 90) * Math.PI) / 180;
    return naTela({ x: c.x + raio * Math.cos(a), y: c.y + raio * Math.sin(a) });
  };
  const leitura = () => {
    const { P, R } = estado();
    const itens = P.scenes[0].items.map(({ id, frame, rot, fitMode, rel, locked, visible }) => ({ id, frame, rot, fitMode, rel, locked, visible }));
    return arredondar({ sel: R.sel, cursor: canvas() ? canvas().style.cursor : null, itens });
  };
  const espiarOSalvamento = () => {
    const original = window.electronAPI.invoke;
    window.electronAPI.invoke = (canal, ...argumentos) => {
      if (canal === 'camlive:studio-save') salvos.push(JSON.parse(JSON.stringify(argumentos[0])));
      return original(canal, ...argumentos);
    };
  };
  const salvamentos = () => {
    const ultimo = salvos[salvos.length - 1];
    const guardado = JSON.parse(localStorage.getItem(CHAVE_DO_ESTUDO) || 'null');
    const resumo = (doc) => (doc ? doc.scenes[0].items.map(({ id, frame, rot, fitMode }) => ({ id, frame, rot, fitMode })) : null);
    return arredondar({ vezes: salvos.length, ultimo: resumo(ultimo), localStorage: resumo(guardado) });
  };
  const aviso = () => {
    const t = raiz().querySelector('#toast');
    return { texto: t.textContent, opacidade: t.style.opacity };
  };
  const definir = (caminho, valor) => {
    const partes = caminho.split('.');
    const ultimo = partes.pop();
    partes.reduce((objeto, parte) => objeto[parte], estado())[ultimo] = valor;
    return true;
  };
  const removerItem = (id) => {
    const itens = estado().P.scenes[0].items;
    itens.splice(itens.indexOf(itemPorId(id)), 1);
    return true;
  };
  const observarTeclas = () => {
    document.addEventListener('keydown', (evento) => teclas.push(evento.key));
    return true;
  };
  const teclasQueChegaram = () => teclas.slice();
  const teclarEm = (seletor, tecla) => {
    const alvo = seletor === 'documento' ? raiz().querySelector('#cv') : raiz().querySelector(seletor);
    const evento = new KeyboardEvent('keydown', { key: tecla, bubbles: true, composed: true, cancelable: true });
    alvo.dispatchEvent(evento);
    return { cancelado: evento.defaultPrevented };
  };
  const espiarOAudio = () => {
    const a = window.CamLiveAudio;
    const original = a.resume;
    a.resume = (...argumentos) => { reinicios.push('resume'); return original.apply(a, argumentos); };
    return true;
  };
  const audioQueFalha = () => {
    window.CamLiveAudio.resume = () => { reinicios.push('resume com falha'); throw new Error('sem contexto de áudio'); };
    return true;
  };
  const chamadasDoAudio = () => reinicios.slice();
  const marcarDesabilitado = (seletor) => {
    raiz().querySelector(seletor).classList.add('dis');
    return true;
  };
  const clicarEmElementoNovo = (descricao) => {
    const no = document.createElement('b');
    Object.entries(descricao.atributos).forEach(([nome, valor]) => no.setAttribute(nome, valor));
    raiz().querySelector('.panel').appendChild(no);
    no.click();
    no.remove();
    return true;
  };
  const arquivo = async ([origem, nome, tipo]) => new File([await (await fetch(origem)).blob()], nome, { type: tipo });
  const arrastarArquivos = async (tipoDeEvento, lista, soTexto) => {
    const transferencia = new DataTransfer();
    if (soTexto) transferencia.setData('text/plain', 'texto');
    for (const informacao of lista) transferencia.items.add(await arquivo(informacao));
    const evento = new DragEvent(tipoDeEvento, { bubbles: true, composed: true, cancelable: true, dataTransfer: transferencia });
    raiz().querySelector('.panel').dispatchEvent(evento);
    return { cancelado: evento.defaultPrevented, classe: raiz().querySelector('.panel').className };
  };
  const painel = () => {
    const p = raiz().querySelector('.panel');
    return arredondar({ classe: p.className, estilo: p.getAttribute('style'), exibicao: p.style.display, geometria: estado().G });
  };
  const centroDe = (seletor) => {
    const r = raiz().querySelector(seletor).getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  };
  const criarPhoneControl = ({ id = 'phone-control-falso', modo, x, y, w, h }) => {
    const externa = document.createElement('div');
    externa.id = id;
    Object.assign(externa.style, { position: 'fixed', left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    if (modo === 'atributo') externa.setAttribute('data-phone-control-window', '');
    if (modo === 'arrastavel') {
      externa.className = 'react-draggable';
      const interna = document.createElement('div');
      interna.innerHTML = '<div class="pm-drag"></div>';
      externa.appendChild(interna);
    }
    if (modo === 'cabecalho') externa.innerHTML = '<div class="pm-drag"></div>';
    document.body.appendChild(externa);
    return true;
  };
  const phoneControl = () => document.getElementById('phone-control-falso');
  const mexerNoDocumento = () => {
    document.body.appendChild(document.createElement('div'));
    return true;
  };
  const moverPhoneControl = ({ x, y, w, h }) => {
    Object.assign(phoneControl().style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    return true;
  };
  const esconderPhoneControl = (escondido) => {
    phoneControl().hidden = escondido;
    return true;
  };
  const removerPhoneControl = () => {
    phoneControl().remove();
    return true;
  };
  const lerEstado = (campos) => {
    const { R } = estado();
    return arredondar(Object.fromEntries(campos.map((campo) => [campo, R[campo]])));
  };
  const nomesDosItens = () => estado().P.scenes[0].items.map((i) => `${i.name}:${i.kind}`);
  const contarPausas = () => {
    const original = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause = function () { pausas.push(this.tagName); return original.call(this); };
    return true;
  };
  const pausasFeitas = () => pausas.slice();
  const contextoEm = (seletor) => {
    const evento = new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: 200, clientY: 150 });
    raiz().querySelector(seletor).dispatchEvent(evento);
    return { cancelado: evento.defaultPrevented, menu: !!raiz().querySelector('.ctxm') };
  };
  const duploCliqueEm = (seletor) => {
    const evento = new MouseEvent('dblclick', { bubbles: true, composed: true, cancelable: true });
    raiz().querySelector(seletor).dispatchEvent(evento);
    return { editando: estado().R.editing };
  };
  const fixarGeometria = (geometria) => {
    Object.assign(estado().G, geometria);
    return true;
  };
  const botao = () => {
    const b = document.getElementById('nova-cam-live-btn');
    return b ? { fundo: b.style.background, borda: b.style.borderColor, sombra: b.style.boxShadow, ponto: b.querySelector('[data-cl-dot]').style.display } : null;
  };
  const passarPeloBotao = (tipo) => {
    document.getElementById('nova-cam-live-btn').dispatchEvent(new MouseEvent(tipo, { bubbles: true }));
    return botao();
  };
  window.__interacao = {
    pontoDaPrevia, pontoDeslocadoDoCentro, pontoDaAlca, pontoNoAngulo, leitura, espiarOSalvamento, salvamentos, aviso, definir, removerItem, observarTeclas, teclasQueChegaram, teclarEm,
    espiarOAudio, audioQueFalha, chamadasDoAudio, marcarDesabilitado, clicarEmElementoNovo, arrastarArquivos, painel, centroDe, criarPhoneControl, moverPhoneControl,
    esconderPhoneControl, removerPhoneControl, mexerNoDocumento, botao, passarPeloBotao, fixarGeometria, lerEstado, nomesDosItens, contarPausas, pausasFeitas, contextoEm, duploCliqueEm,
  };
  return true;
}

module.exports = { auxiliaresDaInteracao };
