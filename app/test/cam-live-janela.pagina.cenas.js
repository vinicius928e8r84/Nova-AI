'use strict';

function auxiliaresDaPagina() {
  const PONTOS_DA_AMOSTRA = [[0.25, 0.25], [0.5, 0.25], [0.75, 0.25], [0.25, 0.5], [0.5, 0.5], [0.75, 0.5], [0.25, 0.75], [0.5, 0.75], [0.75, 0.75]];
  const CAMPOS_DE_TEMPO = ['stats', 'liveSince', 'lastTick', 'lastFrames', 'encFrames', 'lagged', 'painting'];
  const raiz = () => document.getElementById('nova-cam-live-host').shadowRoot.querySelector('.root');
  const arredondar = (valor) => {
    if (typeof valor === 'number') return Math.round(valor * 1000) / 1000;
    if (Array.isArray(valor)) return valor.map(arredondar);
    if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([chave, item]) => [chave, arredondar(item)]));
    return valor;
  };
  const achar = (seletor, texto) => {
    const todos = [...raiz().querySelectorAll(seletor)];
    const achado = texto === undefined ? todos[0] : todos.find((no) => no.textContent.trim() === texto);
    if (!achado) throw new Error(`não achei ${seletor} ${texto === undefined ? '' : texto}`);
    return achado;
  };
  const resumo = (texto) => {
    let h = 5381;
    for (const c of texto) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
    return h.toString(16);
  };
  const resumirIcones = (html) => html.replace(/<svg class="i" width="(\d+)" height="(\d+)"[^>]*>([\s\S]*?)<\/svg>/g, (_, w, h, interno) => `<svg ${w}x${h} ${resumo(interno)}>`);
  const limpar = (no) => {
    if (!no) return null;
    const copia = no.cloneNode(true);
    copia.querySelectorAll('#toast, #cv, .mt i, .ctxm').forEach((e) => e.removeAttribute('style'));
    copia.querySelectorAll('[data-st="time"], [data-mdb], [data-st="fps"], [data-st="kbps"], [data-st="dropped"], [data-st="cong"], [data-st="lagged"], [data-st="bitrate"]').forEach((e) => { e.textContent = ''; });
    return resumirIcones(copia.innerHTML);
  };
  const parte = (seletor) => limpar(raiz().querySelector(seletor));
  const cor = (g, x, y) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3)).map((n) => n.toString(16).padStart(2, '0')).join('');
  const amostrar = () => {
    const c = raiz().querySelector('#cv');
    if (!c) return null;
    const g = c.getContext('2d');
    return PONTOS_DA_AMOSTRA.map(([fx, fy]) => cor(g, Math.floor(c.width * fx), Math.floor(c.height * fy)));
  };
  const painel = () => {
    const p = raiz().querySelector('.panel');
    return p ? { classe: p.className, estilo: p.getAttribute('style'), exibicao: p.style.display } : null;
  };
  const estado = () => {
    const { P, R, G } = window.camLive.state();
    const sem = Object.fromEntries(Object.entries(R).filter(([chave]) => !CAMPOS_DE_TEMPO.includes(chave)));
    return arredondar({ P, R: sem, G });
  };
  const janela = () => ({
    painel: painel(), cabecalho: parte('.phead, .pillbar'), formato: parte('#fbar'), docas: parte('#docks'), status: parte('.ostatus'), modal: parte('#modal'), menu: parte('.ctxm'),
  });
  const clicar = (seletor, texto) => { achar(seletor, texto).click(); };
  const digitar = (seletor, valor) => { achar(seletor).value = valor; };
  const teclar = (seletor, tecla) => {
    achar(seletor).dispatchEvent(new KeyboardEvent('keydown', { key: tecla, bubbles: true, composed: true, cancelable: true }));
  };
  const duploClique = (seletor) => {
    achar(seletor).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true, cancelable: true }));
  };
  const itemPorNome = (nome) => window.camLive.state().P.scenes[0].items.find((i) => i.name === nome);
  const pontoDoItem = (nome) => {
    const c = raiz().querySelector('#cv'), r = c.getBoundingClientRect(), k = c.width / r.width, f = itemPorNome(nome).frame;
    return { x: r.left + (f.x + f.w / 2) / k, y: r.top + (f.y + f.h / 2) / k, k };
  };
  const arquivo = async (caminho, nome, tipo) => {
    const resposta = await fetch(caminho);
    return new File([await resposta.blob()], nome, { type: tipo });
  };
  const adicionar = async (lista) => {
    const arquivos = await Promise.all(lista.map(([caminho, nome, tipo]) => arquivo(caminho, nome, tipo)));
    window.camLive.addFiles(arquivos);
  };
  const trocarEstudo = (documento, falha) => {
    const original = window.electronAPI.invoke;
    const resposta = () => (falha ? Promise.reject(new Error('sem resposta')) : Promise.resolve(documento));
    window.electronAPI.invoke = (canal, ...argumentos) => (canal === 'camlive:studio-load' ? resposta() : original(canal, ...argumentos));
  };
  const registrarLogs = () => {
    window.__logs = [];
    const original = window.electronAPI.send;
    window.electronAPI.send = (canal, carga) => { if (canal === 'camlive:log') window.__logs.push(String(carga).split(':')[0]); return original(canal, carga); };
  };
  window.__aux = {
    amostrar, clicar, digitar, teclar, duploClique, pontoDoItem, adicionar, trocarEstudo, registrarLogs, estado, janela,
  };
  return true;
}

module.exports = { auxiliaresDaPagina };
