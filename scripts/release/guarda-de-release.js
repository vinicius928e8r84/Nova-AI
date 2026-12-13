(function guardaDeRelease() {
  var SECOES_DA_CAMERA = ['section.palco-camera'];
  var TEXTOS_DA_CAMERA = '__TEXTOS_DA_CAMERA__';
  var ELEMENTOS_COM_TEXTO = 'button, a, li, section';
  var EVENTOS_DAS_TELAS = /^nova-open-(live-cam|spoof|virtual-cam|cam)/;
  var addEventListenerOriginal = window.addEventListener;

  window.addEventListener = function adicionarOuvinte(tipo) {
    if (EVENTOS_DAS_TELAS.test(String(tipo))) return undefined;
    return addEventListenerOriginal.apply(this, arguments);
  };

  function temTextoDaCamera(elemento) {
    return TEXTOS_DA_CAMERA.some(function procurar(texto) { return elemento.textContent.indexOf(texto) !== -1; });
  }

  function retirarAsTelas() {
    SECOES_DA_CAMERA.forEach(function retirar(seletor) {
      document.querySelectorAll(seletor).forEach(function remover(elemento) { elemento.remove(); });
    });
    document.querySelectorAll(ELEMENTOS_COM_TEXTO).forEach(function conferir(elemento) {
      if (temTextoDaCamera(elemento) && !elemento.querySelector('#root, main')) elemento.remove();
    });
  }

  var estilo = document.createElement('style');
  estilo.textContent = SECOES_DA_CAMERA.join(',') + '{display:none!important}';
  document.head.appendChild(estilo);
  new MutationObserver(retirarAsTelas).observe(document.documentElement, { childList: true, subtree: true });
  retirarAsTelas();
}());
