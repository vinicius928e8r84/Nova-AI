'use strict';

const { tentar } = require('./global-spoof-pagina-ambiente');

function ajustesDaTrilha(janela, cfg) {
  const original = janela.MediaStreamTrack.prototype.getSettings;
  janela.MediaStreamTrack.prototype.getSettings = function () {
    const ajustes = original.call(this) || {};
    if (this.kind === 'video') {
      Object.assign(ajustes, { deviceId: cfg.trilha.id, groupId: cfg.trilha.grupo, facingMode: 'user', width: cfg.trilha.largura, height: cfg.trilha.altura, frameRate: 30 });
    }
    return ajustes;
  };
}

function capacidadesDaTrilha(janela, cfg) {
  const original = janela.MediaStreamTrack.prototype.getCapabilities;
  if (!original) return;
  janela.MediaStreamTrack.prototype.getCapabilities = function () {
    const capacidades = original.call(this) || {};
    if (this.kind === 'video') {
      const { id, grupo, largura, altura } = cfg.trilha;
      Object.assign(capacidades, { facingMode: ['user'], deviceId: id, groupId: grupo, width: { max: largura, min: 320 }, height: { max: altura, min: 240 }, frameRate: { max: 30, min: 15 } });
    }
    return capacidades;
  };
}

function definirLeitorDaTrilha(proto, nome, doVideo, doAudio) {
  Object.defineProperty(proto, nome, {
    get: function () {
      return this.kind === 'video' ? doVideo : doAudio;
    },
    configurable: true,
  });
}

function trilhasDeMidia(janela, cfg) {
  if (!janela.MediaStreamTrack) return;
  ajustesDaTrilha(janela, cfg);
  capacidadesDaTrilha(janela, cfg);
  definirLeitorDaTrilha(janela.MediaStreamTrack.prototype, 'label', cfg.virtuais.videoinput.rotulo, 'Microphone (High Definition Audio Device)');
  definirLeitorDaTrilha(janela.MediaStreamTrack.prototype, 'id', cfg.trilha.id, 'mock_audio_track_id');
}

function guardarCameraReal(janela, dispositivo, virtual) {
  if (dispositivo.kind !== 'videoinput') return;
  if (dispositivo.deviceId && dispositivo.deviceId !== virtual.id) janela.__nova_native_cam_id = dispositivo.deviceId;
}

function disfarcarDispositivo(dispositivo, virtual) {
  tentar(() => {
    const campos = { label: virtual.rotulo, deviceId: virtual.id, groupId: virtual.id };
    for (const campo in campos) {
      Object.defineProperty(dispositivo, campo, { get: function () { return campos[campo]; }, enumerable: true, configurable: true });
    }
  });
}

function mascararDispositivo(janela, cfg, dispositivo) {
  const virtual = cfg.virtuais[dispositivo.kind];
  if (!virtual) return dispositivo;
  guardarCameraReal(janela, dispositivo, virtual);
  disfarcarDispositivo(dispositivo, virtual);
  return dispositivo;
}

function trocarEnumerateDevices(janela, cfg) {
  if (!janela.MediaDevices || !janela.MediaDevices.prototype.enumerateDevices) return;
  const original = janela.MediaDevices.prototype.enumerateDevices;
  janela.MediaDevices.prototype.enumerateDevices = function enumerateDevices() {
    return original.call(this).then((dispositivos) => dispositivos.map((d) => mascararDispositivo(janela, cfg, d)));
  };
}

function reescreverIdDoVideo(video, cfg, nativo) {
  const id = video.deviceId;
  if (!id) return;
  const pedido = id.exact || id.ideal || id;
  if (pedido !== cfg.virtuais.videoinput.id || !nativo) {
    delete video.deviceId;
  } else if (id.exact) {
    id.exact = nativo;
  } else if (id.ideal) {
    id.ideal = nativo;
  } else {
    video.deviceId = nativo;
  }
}

function reescreverPedidoDeVideo(janela, cfg, pedido) {
  const nativo = janela.__nova_native_cam_id;
  if (typeof pedido.video === 'object') {
    reescreverIdDoVideo(pedido.video, cfg, nativo);
  } else if (nativo) {
    pedido.video = { deviceId: { exact: nativo } };
  }
}

function pedidoDeMidia(janela, cfg, pedido, original) {
  const restricoes = pedido || { video: true };
  console.info('[Nova] getUserMedia intercepted:', JSON.stringify(restricoes));
  if (restricoes.video) reescreverPedidoDeVideo(janela, cfg, restricoes);
  return original(restricoes);
}

function trocarGetUserMedia(janela, cfg) {
  if (janela.MediaDevices && janela.MediaDevices.prototype.getUserMedia) {
    const original = janela.MediaDevices.prototype.getUserMedia;
    janela.MediaDevices.prototype.getUserMedia = function getUserMedia(c) {
      return pedidoDeMidia(janela, cfg, c, original.bind(this));
    };
  }
  const dispositivos = janela.navigator.mediaDevices;
  if (!dispositivos || !dispositivos.getUserMedia) return;
  const original = dispositivos.getUserMedia;
  dispositivos.getUserMedia = function getUserMedia(c) {
    return pedidoDeMidia(janela, cfg, c, original.bind(janela.navigator.mediaDevices));
  };
}

function escurecerFillText(contexto) {
  const original = contexto.fillText;
  contexto.fillText = function () {
    contexto.fillStyle = 'rgba(0,0,0,0.01)';
    original.apply(this, arguments);
  };
}

function trocarToDataUrl(proto) {
  const original = proto.toDataURL;
  proto.toDataURL = function () {
    const contexto = this.getContext('2d');
    if (contexto) escurecerFillText(contexto);
    return original.apply(this, arguments);
  };
}

function trocarGetImageData(janela, cfg) {
  if (!janela.CanvasRenderingContext2D) return;
  const original = janela.CanvasRenderingContext2D.prototype.getImageData;
  janela.CanvasRenderingContext2D.prototype.getImageData = function (x, y, w, h) {
    const resultado = original.apply(this, arguments);
    if (resultado && resultado.data) {
      const semente = cfg.sementes.canvas || 42;
      for (let i = 0; i < resultado.data.length; i += 4) resultado.data[i] = (resultado.data[i] + ((i + semente) % 3)) % 256;
    }
    return resultado;
  };
}

function ruidoDoCanvas(janela, cfg) {
  if (!cfg.ruidos.canvas) return;
  trocarToDataUrl(janela.HTMLCanvasElement.prototype);
  trocarGetImageData(janela, cfg);
}

function comAridade(funcao, aridade) {
  Object.defineProperty(funcao, 'length', { value: aridade });
  return funcao;
}

function trocarReadPixels(proto, cfg) {
  const original = proto.readPixels;
  proto.readPixels = comAridade(function () {
    original.apply(this, arguments);
    const pixels = arguments[6];
    if (!(pixels && pixels.length > 0)) return;
    const semente = cfg.sementes.webgl || 88;
    for (let i = 0; i < Math.min(pixels.length, 100); i++) pixels[i] = (pixels[i] + ((i + semente) % 3)) % 256;
  }, 7);
}

function ruidoDoWebgl(janela, cfg) {
  if (!cfg.ruidos.webglImagem) return;
  if (janela.WebGLRenderingContext) trocarReadPixels(janela.WebGLRenderingContext.prototype, cfg);
  if (janela.WebGL2RenderingContext) trocarReadPixels(janela.WebGL2RenderingContext.prototype, cfg);
}

function ruidoDosRetangulos(janela, cfg) {
  if (!cfg.ruidos.retangulos) return;
  const proto = janela.Element.prototype;
  if (!proto.getBoundingClientRect) return;
  const original = proto.getBoundingClientRect;
  proto.getBoundingClientRect = function () {
    const resultado = original.apply(this, arguments);
    if (resultado && typeof resultado.width === 'number') {
      const fator = 0.0001 * (Math.random() - 0.5);
      Object.defineProperty(resultado, 'width', { get: function () { return resultado.width + fator; }, configurable: true });
      Object.defineProperty(resultado, 'height', { get: function () { return resultado.height + fator; }, configurable: true });
    }
    return resultado;
  };
}

function ruidoDosOsciladores(janela, cfg) {
  if (!janela.BaseAudioContext || !janela.BaseAudioContext.prototype.createOscillator) return;
  const original = janela.BaseAudioContext.prototype.createOscillator;
  janela.BaseAudioContext.prototype.createOscillator = function () {
    const oscilador = original.apply(this, arguments);
    let frequencia = oscilador.frequency.value;
    const deslocamento = (cfg.sementes.audio || 0.0000001) * 1000;
    Object.defineProperty(oscilador.frequency, 'value', {
      get: function () { return frequencia + deslocamento; },
      set: function (valor) { frequencia = valor; },
      configurable: true,
    });
    return oscilador;
  };
}

function ruidoDosCanais(janela, cfg) {
  if (!janela.AudioBuffer) return;
  const original = janela.AudioBuffer.prototype.getChannelData;
  const semente = cfg.sementes.audio || 0.0000001;
  janela.AudioBuffer.prototype.getChannelData = function (canal) {
    const dados = original.apply(this, arguments);
    if (dados && dados.length > 0) {
      for (let i = 0; i < Math.min(dados.length, 50); i++) dados[i] += semente * ((i % 3) - 1);
    }
    return dados;
  };
}

function ruidoDoAudio(janela, cfg) {
  if (!cfg.ruidos.audio) return;
  ruidoDosOsciladores(janela, cfg);
  ruidoDosCanais(janela, cfg);
}

function ruidoDasVozes(janela, cfg) {
  if (!cfg.ruidos.vozes || !janela.speechSynthesis) return;
  const original = janela.SpeechSynthesis.prototype.getVoices;
  janela.SpeechSynthesis.prototype.getVoices = function () {
    const lista = original.apply(this, arguments) || [];
    return lista.slice(0, lista.length > 2 ? lista.length - 1 : lista.length);
  };
}

module.exports = {
  ajustesDaTrilha,
  capacidadesDaTrilha,
  definirLeitorDaTrilha,
  trilhasDeMidia,
  guardarCameraReal,
  disfarcarDispositivo,
  mascararDispositivo,
  trocarEnumerateDevices,
  reescreverIdDoVideo,
  reescreverPedidoDeVideo,
  pedidoDeMidia,
  trocarGetUserMedia,
  escurecerFillText,
  trocarToDataUrl,
  trocarGetImageData,
  ruidoDoCanvas,
  comAridade,
  trocarReadPixels,
  ruidoDoWebgl,
  ruidoDosRetangulos,
  ruidoDosOsciladores,
  ruidoDosCanais,
  ruidoDoAudio,
  ruidoDasVozes,
};
