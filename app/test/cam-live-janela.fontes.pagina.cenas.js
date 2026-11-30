'use strict';

function auxiliaresDasFontes() {
  const capturas = [];
  const seguradas = [];
  const chamadasDoCanal = [];
  const mixer = [];
  const escolhas = [];
  let reproducoesResolvidas = 0;
  const raiz = () => document.getElementById('nova-cam-live-host').shadowRoot.querySelector('.root');

  const fluxoFalso = () => {
    const quadro = document.createElement('canvas');
    quadro.width = 64;
    quadro.height = 36;
    const g = quadro.getContext('2d');
    const pintar = () => { g.fillStyle = '#336699'; g.fillRect(0, 0, 64, 36); };
    pintar();
    setInterval(pintar, 40);
    return quadro.captureStream(25);
  };

  const registrarCaptura = (restricoes) => {
    const captura = { restricoes, fluxo: null };
    capturas.push(captura);
    return captura;
  };

  const MODOS_DA_CAPTURA = {
    falso: (captura) => { captura.fluxo = fluxoFalso(); return Promise.resolve(captura.fluxo); },
    recusar: () => Promise.reject(new Error('recusado')),
    segurar: (captura) => new Promise((ok) => seguradas.push({ captura, ok })),
  };

  const controlarCaptura = (modo) => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (restricoes) => {
      const captura = registrarCaptura(restricoes);
      if (modo === 'real') return original(restricoes).then((fluxo) => { captura.fluxo = fluxo; return fluxo; });
      return MODOS_DA_CAPTURA[modo](captura);
    };
  };

  const liberarCaptura = (indice) => {
    const { captura, ok } = seguradas[indice];
    captura.fluxo = fluxoFalso();
    ok(captura.fluxo);
  };

  const contarReproducoes = () => {
    const original = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const promessa = original.call(this);
      promessa.then(() => { reproducoesResolvidas += 1; }, () => {});
      return promessa;
    };
  };

  const lerCapturas = () => capturas.map(({ restricoes, fluxo }) => ({ restricoes, trilhas: fluxo ? fluxo.getTracks().map((trilha) => trilha.readyState) : null }));

  const responderCanal = (canal, resposta) => {
    const original = window.electronAPI.invoke;
    window.electronAPI.invoke = (nome, ...argumentos) => {
      if (nome !== canal) return original(nome, ...argumentos);
      chamadasDoCanal.push(nome);
      return Promise.resolve(resposta);
    };
  };

  const espiarMixer = () => {
    const a = window.CamLiveAudio;
    ['attach', 'detach', 'setParams'].forEach((nome) => {
      const original = a[nome];
      a[nome] = (id, ...resto) => {
        mixer.push([nome, id, ...resto.map((valor) => (valor instanceof Element ? valor.tagName : valor))]);
        return original(id, ...resto);
      };
    });
  };

  const bytesDe = async (origem) => (origem ? new Uint8Array(await (await fetch(origem)).arrayBuffer()) : new Uint8Array([0, 1, 2, 3]));
  const arquivo = async ([origem, nome, tipo]) => new File([await bytesDe(origem)], nome, { type: tipo });
  const arquivos = (lista) => Promise.all(lista.map(arquivo));

  const adicionar = async (lista, dica) => window.camLive.addFiles(await arquivos(lista), dica).map((item) => [item.name, item.kind]);

  const gravarVideo = async (nome) => {
    const quadro = document.createElement('canvas');
    quadro.width = 160;
    quadro.height = 90;
    const g = quadro.getContext('2d');
    const gravador = new MediaRecorder(quadro.captureStream(25), { mimeType: 'video/webm' });
    const partes = [];
    gravador.ondataavailable = (evento) => partes.push(evento.data);
    const parou = new Promise((ok) => { gravador.onstop = ok; });
    const pintar = setInterval(() => { g.fillStyle = '#aa3366'; g.fillRect(0, 0, 160, 90); }, 30);
    gravador.start();
    await new Promise((ok) => setTimeout(ok, 400));
    gravador.stop();
    await parou;
    clearInterval(pintar);
    return new File(partes, nome, { type: 'video/webm' });
  };

  const adicionarVideoGravado = (nome) => gravarVideo(nome).then((video) => window.camLive.addFiles([video]).map((item) => [item.name, item.kind]));

  const interceptarEscolha = () => {
    HTMLInputElement.prototype.click = function () { if (this.type === 'file') escolhas.push(this); };
  };

  const pedidosDeEscolha = () => escolhas.map((entrada) => ({ tipo: entrada.type, aceita: entrada.accept, varios: entrada.multiple }));

  const escolher = async (indice, lista) => {
    const transferencia = new DataTransfer();
    (await arquivos(lista)).forEach((item) => transferencia.items.add(item));
    escolhas[indice].files = transferencia.files;
    escolhas[indice].onchange();
  };

  const aviso = () => raiz().querySelector('#toast').textContent;
  const esquecerEstudo = (id) => window.CamLiveModelo.idbDel(id);
  const guardados = async () => window.CamLiveModelo.idbKeys();

  window.__fontes = {
    controlarCaptura, contarReproducoes, liberarCaptura, lerCapturas, responderCanal, espiarMixer, adicionar, adicionarVideoGravado, interceptarEscolha, pedidosDeEscolha, escolher, aviso, esquecerEstudo, guardados,
    chamadasDoCanal: () => chamadasDoCanal.slice(),
    reproducoes: () => reproducoesResolvidas,
    mixer: () => mixer.map((chamada) => JSON.parse(JSON.stringify(chamada))),
  };
  return true;
}

module.exports = { auxiliaresDasFontes };
