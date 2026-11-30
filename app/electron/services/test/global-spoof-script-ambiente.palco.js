'use strict';

function definirJanela() {
  globalThis.window = globalThis;
  globalThis.pedidosRecebidos = [];
  Math.random = () => 0.25;
}

function definirNavigator() {
  class Navigator {}
  const lidos = {
    userAgent: 'Mozilla/5.0 (Prova)', platform: 'Linux x86_64', hardwareConcurrency: 4, deviceMemory: 2, webdriver: true,
    language: 'en-GB', languages: ['en-GB'], maxTouchPoints: 0, doNotTrack: null,
  };
  for (const chave of Object.keys(lidos)) {
    Object.defineProperty(Navigator.prototype, chave, { get() { return lidos[chave]; }, enumerable: true, configurable: true });
  }
  window.Navigator = Navigator;
  window.navigator = new Navigator();
  navigator.geolocation = { getCurrentPosition() {}, watchPosition() {} };
}

function definirTrilhas() {
  class MediaStreamTrack {
    constructor(tipo) {
      this.kind = tipo;
    }

    getSettings() {
      return { deviceId: 'real', width: 640, height: 480 };
    }

    getCapabilities() {
      return { deviceId: 'real' };
    }

    stop() {}
  }
  for (const [chave, valor] of [['label', 'rotulo real'], ['id', 'id real']]) {
    Object.defineProperty(MediaStreamTrack.prototype, chave, { get() { return valor; }, enumerable: true, configurable: true });
  }
  window.MediaStreamTrack = MediaStreamTrack;
}

function definirDispositivos() {
  class MediaDevices {
    enumerateDevices() {
      const lista = [['videoinput', 'nativo-cam'], ['audioinput', 'nativo-mic'], ['audiooutput', 'nativo-alto-falante']];
      return Promise.resolve(lista.map(([kind, deviceId]) => ({ kind, deviceId, groupId: 'grupo-real', label: `${kind} real` })));
    }

    getUserMedia(pedido) {
      globalThis.pedidosRecebidos.push(JSON.parse(JSON.stringify(pedido === undefined ? null : pedido)));
      const tipos = ['video', 'audio'].filter((tipo) => pedido && pedido[tipo]);
      return Promise.resolve({ getTracks: () => tipos.map((tipo) => new MediaStreamTrack(tipo)) });
    }
  }
  window.MediaDevices = MediaDevices;
  navigator.mediaDevices = new MediaDevices();
}

function definirContextosGraficos() {
  class WebGLRenderingContext {
    getParameter(parametro) {
      return `nativo-${parametro}`;
    }

    readPixels() {}
  }
  Object.assign(WebGLRenderingContext.prototype, { RGBA: 6408, UNSIGNED_BYTE: 5121 });
  class CanvasRenderingContext2D {
    fillText() {}

    getImageData(x, y, largura, altura) {
      return { data: new Uint8ClampedArray(largura * altura * 4) };
    }
  }
  window.WebGLRenderingContext = WebGLRenderingContext;
  window.WebGL2RenderingContext = class WebGL2RenderingContext extends WebGLRenderingContext {};
  window.CanvasRenderingContext2D = CanvasRenderingContext2D;
}

function definirElementos() {
  class Element {
    getBoundingClientRect() {
      return { width: 10, height: 20 };
    }

    remove() {}
  }
  class HTMLCanvasElement extends Element {
    getContext(tipo) {
      if (tipo === 'webgl') return new WebGLRenderingContext();
      return tipo === '2d' ? (this.contexto2d = this.contexto2d || new CanvasRenderingContext2D()) : null;
    }

    toDataURL() {
      return 'data:image/png;base64,AAAA';
    }
  }
  class HTMLIFrameElement extends Element {
    get contentWindow() {
      return window.janelaDoQuadro;
    }
  }
  Object.assign(window, { Element, HTMLCanvasElement, HTMLIFrameElement });
}

function definirDocumento() {
  const classes = { canvas: HTMLCanvasElement, iframe: HTMLIFrameElement };
  window.document = {
    documentElement: {},
    body: { appendChild(elemento) { window[0] = elemento.contentWindow; } },
    createElement: (tag) => new (classes[tag] || Element)(),
  };
  window.MutationObserver = class MutationObserver { observe() {} };
}

function definirAudioEVozes() {
  class BaseAudioContext {
    createOscillator() {
      return { frequency: { value: 440 } };
    }

    createBuffer(canais, tamanho) {
      return new AudioBuffer(new Float32Array(tamanho));
    }
  }
  class AudioBuffer {
    constructor(dados) {
      this.dados = dados;
    }

    getChannelData() {
      return this.dados;
    }
  }
  class SpeechSynthesis {
    getVoices() {
      return [1, 2, 3, 4];
    }
  }
  window.BaseAudioContext = BaseAudioContext;
  window.OfflineAudioContext = class OfflineAudioContext extends BaseAudioContext {};
  window.AudioBuffer = AudioBuffer;
  window.SpeechSynthesis = SpeechSynthesis;
  window.speechSynthesis = new SpeechSynthesis();
}

function definirRede() {
  window.Response = class Response {};
  window.fetch = async function fetch() { return new Response(); };
  window.XMLHttpRequest = class XMLHttpRequest { open() {} };
}

const DEFINICOES = [
  definirJanela, definirNavigator, definirTrilhas, definirDispositivos, definirContextosGraficos, definirElementos, definirDocumento, definirAudioEVozes, definirRede,
];

function textoDoAmbiente() {
  const funcoes = DEFINICOES.map(String).join('\n');
  return `(function () {\n${funcoes}\n${DEFINICOES.map((definicao) => `${definicao.name}();`).join('\n')}\n})();`;
}

module.exports = { textoDoAmbiente };
