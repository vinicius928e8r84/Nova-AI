'use strict';

function auxiliaresDosPaineis() {
  const DISPOSITIVOS = [
    { kind: 'videoinput', deviceId: 'camera-a', label: 'Câmera A' },
    { kind: 'videoinput', deviceId: 'camera-b', label: '' },
    { kind: 'audioinput', deviceId: 'microfone', label: 'Microfone' },
    { kind: 'videoinput', deviceId: 'camera-c', label: 'Câmera <C> & "D"' },
  ];
  const TELAS = [
    { id: 'screen:1:0', name: 'Tela 1' },
    { id: 'window:42:0', name: 'Janela <de> teste' },
  ];
  const AGORA_FIXA_MS = 1000000000000;
  const raiz = () => document.getElementById('nova-cam-live-host').shadowRoot.querySelector('.root');
  const achar = (seletor, texto) => {
    const todos = [...raiz().querySelectorAll(seletor)];
    const achado = texto === undefined ? todos[0] : todos.find((no) => no.textContent.trim() === texto);
    if (!achado) throw new Error(`não achei ${seletor} ${texto === undefined ? '' : texto}`);
    return achado;
  };
  const emitir = (no, evento) => { no.dispatchEvent(evento); return true; };
  const definir = (caminho, valor) => {
    const partes = caminho.split('.');
    const ultimo = partes.pop();
    partes.reduce((objeto, parte) => objeto[parte], window.camLive.state())[ultimo] = valor;
    return true;
  };
  const itemPorNome = (nome) => window.camLive.state().P.scenes[0].items.find((item) => item.name === nome);
  const remover = (nome) => {
    const itens = window.camLive.state().P.scenes[0].items;
    itens.splice(itens.indexOf(itemPorNome(nome)), 1);
    return true;
  };
  const repintar = () => {
    achar('[data-act="min"]').click();
    achar('[data-act="min"]').click();
    return true;
  };
  const mudar = (seletor, valor) => {
    const no = achar(seletor);
    no.value = valor;
    return emitir(no, new Event('change', { bubbles: true, composed: true }));
  };
  const marcar = (seletor, marcado) => { achar(seletor).checked = marcado; return true; };
  const entrada = (seletor, valor) => {
    const no = achar(seletor);
    no.value = valor;
    return emitir(no, new Event('input', { bubbles: true, composed: true }));
  };
  const sairDoCampo = (seletor) => emitir(achar(seletor), new FocusEvent('focusout', { bubbles: true, composed: true }));
  const clicarComOBotaoDireito = (seletor, texto) => emitir(achar(seletor, texto), new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: 200, clientY: 150 }));
  const apertarFora = () => emitir(document.body, new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  const campos = () => {
    const modal = raiz().querySelector('#modal');
    if (!modal) return null;
    return Object.fromEntries([...modal.querySelectorAll('input[id], select[id]')].map((no) => [no.id, no.type === 'checkbox' ? no.checked : no.value]));
  };
  const edicao = () => {
    const ativo = raiz().querySelector('[data-edit]');
    if (!ativo) return null;
    return { valor: ativo.value, inicio: ativo.selectionStart, fim: ativo.selectionEnd, focado: ativo.getRootNode().activeElement === ativo };
  };
  const barraDeStatus = () => {
    const nos = [...raiz().querySelectorAll('[data-st]')].filter((no) => no.dataset.st !== 'lagged');
    const bolinha = raiz().querySelector('#sdot');
    const selo = raiz().querySelector('#badge');
    return {
      rotulos: Object.fromEntries(nos.map((no) => [no.dataset.st, no.textContent])), bolinha: bolinha && bolinha.style.background, selo: selo && `${selo.className}|${selo.textContent}`,
    };
  };
  const falsificar = ({ semTelas = false, telasFalham = false, semDispositivos = false, dispositivosFalham = false, aceitarCapturas = false } = {}) => {
    if (!aceitarCapturas) navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('recusado'));
    navigator.mediaDevices.enumerateDevices = () => (dispositivosFalham ? Promise.reject(new Error('sem lista')) : Promise.resolve(semDispositivos ? [] : DISPOSITIVOS));
    const original = window.electronAPI.invoke;
    const telas = () => {
      if (telasFalham) return Promise.reject(new Error('sem telas'));
      return Promise.resolve(semTelas ? [] : TELAS);
    };
    window.electronAPI.invoke = (canal, ...argumentos) => (canal === 'screen-recorder:get-sources' ? telas() : original(canal, ...argumentos));
    return true;
  };
  const fixarORelogio = () => { Date.now = () => AGORA_FIXA_MS; return AGORA_FIXA_MS; };
  window.__paineis = {
    definir, remover, repintar, mudar, marcar, entrada, sairDoCampo, clicarComOBotaoDireito, apertarFora, campos, edicao, barraDeStatus, falsificar, fixarORelogio,
  };
  return true;
}

module.exports = { auxiliaresDosPaineis };
