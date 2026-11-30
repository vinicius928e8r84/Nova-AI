'use strict';

const { completarEspecificacoes } = require('./farm-perfil');

const PLATAFORMA_PADRAO = 'android';
const APARELHO_PADRAO = { textoDaPlataforma: 'Win32', fornecedorWebgl: 'Google Inc. (NVIDIA)', renderizadorWebgl: 'NVIDIA GeForce RTX 3060' };
const APARELHO_POR_PLATAFORMA = {
  mac: { textoDaPlataforma: 'MacIntel', fornecedorWebgl: 'Apple Inc.', renderizadorWebgl: 'Apple M1' },
  linux: {
    textoDaPlataforma: 'Linux x86_64',
    fornecedorWebgl: 'Intel Open Source Technology Center',
    renderizadorWebgl: 'Mesa DRI Intel(R) HD Graphics 520 (Skylake GT2)',
  },
  android: { textoDaPlataforma: 'Linux aarch64', fornecedorWebgl: 'Google Inc. (Qualcomm)', renderizadorWebgl: 'Adreno (TM) 640' },
  ios: { textoDaPlataforma: 'iPhone', fornecedorWebgl: 'Apple Inc.', renderizadorWebgl: 'Apple GPU' },
};

const CAMPO_DE_CADA_RUIDO = {
  ruidoDoCanvas: 'canvasNoise',
  ruidoDoWebgl: 'webglNoise',
  ruidoDoAudio: 'audioNoise',
  ruidoDaImagemWebgl: 'webglImageNoise',
  ruidoDosDispositivos: 'mediaDeviceNoise',
  ruidoDosRetangulos: 'clientRectsNoise',
  ruidoDasVozes: 'speechVoicesNoise',
};

const DISPOSITIVOS_VIRTUAIS = {
  camera: { campo: 'virtualCam', id: 'mock_cam_id', grupo: 'mock_cam_group', rotulo: 'HD Camera' },
  microfone: { campo: 'virtualMic', id: 'mock_mic_id', grupo: 'mock_mic_group', rotulo: 'Microphone' },
  altoFalante: { campo: 'virtualSpeaker', id: 'mock_speaker_id', grupo: 'mock_speaker_group', rotulo: 'Speakers' },
};

const SEMENTE_PADRAO_DO_CANVAS = 42;
const SEMENTE_PADRAO_DO_WEBGL = 88;
const SEMENTE_PADRAO_DO_AUDIO = 0.0000001;

const aparelhoDaPlataforma = plataforma => (
  typeof plataforma === 'string' && Object.hasOwn(APARELHO_POR_PLATAFORMA, plataforma) ? APARELHO_POR_PLATAFORMA[plataforma] : APARELHO_PADRAO
);

const numeroOuNulo = valor => (valor && valor !== 'Auto' ? parseInt(valor) : null);

function aparelhoDoPerfil(perfil) {
  const padrao = aparelhoDaPlataforma(perfil.platform || PLATAFORMA_PADRAO);
  return {
    textoDaPlataforma: perfil.platformStr || padrao.textoDaPlataforma,
    fornecedorWebgl: perfil.webglVendor || padrao.fornecedorWebgl,
    renderizadorWebgl: perfil.webglRenderer || padrao.renderizadorWebgl,
  };
}

function ruidosDoPerfil(perfil) {
  return Object.fromEntries(Object.entries(CAMPO_DE_CADA_RUIDO).map(([ruido, campo]) => [ruido, perfil[campo] !== false]));
}

function ajustesDoPerfil(perfil) {
  return {
    modoWebgpu: perfil.webgpuMode || 'real',
    nucleos: numeroOuNulo(perfil.cpuCores),
    memoria: numeroOuNulo(perfil.ramSize),
    naoRastrear: perfil.doNotTrack || 'default',
    protecaoDePortas: perfil.portScanProtection || 'enable',
  };
}

function dispositivoVirtual(perfil, { campo, id, grupo, rotulo }) {
  const idDoPerfil = perfil[`${campo}Id`];
  return { id: idDoPerfil || id, grupo: idDoPerfil || grupo, rotulo: perfil[`${campo}Label`] || rotulo };
}

function sementesEDispositivosDoPerfil(perfil) {
  return {
    sementeDoCanvas: perfil.canvasNoiseSeed || SEMENTE_PADRAO_DO_CANVAS,
    sementeDoWebgl: perfil.webglNoiseSeed || SEMENTE_PADRAO_DO_WEBGL,
    sementeDoAudio: perfil.audioNoiseSeed || SEMENTE_PADRAO_DO_AUDIO,
    camera: dispositivoVirtual(perfil, DISPOSITIVOS_VIRTUAIS.camera),
    microfone: dispositivoVirtual(perfil, DISPOSITIVOS_VIRTUAIS.microfone),
    altoFalante: dispositivoVirtual(perfil, DISPOSITIVOS_VIRTUAIS.altoFalante),
  };
}

const ABERTURA = `
      (function() {
        try {`;

const FECHAMENTO = `        } catch(e) {}
      })();
    `;

function secaoDaPlataforma({ textoDaPlataforma }) {
  return `
          // 1. Spoof Navigator Platform
          Object.defineProperty(navigator, 'platform', { get: () => ${JSON.stringify(textoDaPlataforma)} });
          `;
}

function secaoDoCanvas({ ruidoDoCanvas, sementeDoCanvas }) {
  return `
          // 2. Spoof Canvas Fingerprinting with dynamic, seed-based noise
          if (${ruidoDoCanvas}) {
            const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
            CanvasRenderingContext2D.prototype.getImageData = function(x, y, w, h) {
              const res = originalGetImageData.apply(this, arguments);
              if (res.data) {
                const seed = ${sementeDoCanvas};
                for (let i = 0; i < res.data.length; i += 4) {
                  // Coordinate-dependent pseudo-random noise consistent for this profile seed
                  res.data[i] = (res.data[i] + ((i + seed) % 3)) % 256;
                }
              }
              return res;
            };

            const originalToDataURL = HTMLCanvasElement.prototype.toDataURL;
            HTMLCanvasElement.prototype.toDataURL = function() {
              const ctx = this.getContext('2d');
              if (ctx) {
                try {
                  const oldFillStyle = ctx.fillStyle;
                  ctx.fillStyle = 'rgba(255,255,255,0.01)';
                  ctx.fillRect(0, 0, 1, 1);
                  ctx.fillStyle = oldFillStyle;
                } catch(e) {}
              }
              return originalToDataURL.apply(this, arguments);
            };
          }
`;
}

function secaoDoWebgl({ fornecedorWebgl, renderizadorWebgl, ruidoDoWebgl }) {
  return `
          // 3. Spoof WebGL Vendor/Renderer
          if (${ruidoDoWebgl}) {
            const getParameterProxy = function(originalGetParameter) {
              return function(parameter) {
                if (parameter === 37445) return ${JSON.stringify(fornecedorWebgl)};
                if (parameter === 37446) return ${JSON.stringify(renderizadorWebgl)};
                return originalGetParameter.apply(this, arguments);
              };
            };
            if (window.WebGLRenderingContext) {
              WebGLRenderingContext.prototype.getParameter = getParameterProxy(WebGLRenderingContext.prototype.getParameter);
            }
            if (window.WebGL2RenderingContext) {
              WebGL2RenderingContext.prototype.getParameter = getParameterProxy(WebGL2RenderingContext.prototype.getParameter);
            }
          }
`;
}

function secaoDaImagemWebgl({ ruidoDaImagemWebgl, sementeDoWebgl }) {
  return `
          // 3b. WebGL Image noise (readPixels)
          if (${ruidoDaImagemWebgl}) {
            const seed = ${sementeDoWebgl};
            if (window.WebGLRenderingContext) {
              const originalReadPixels = WebGLRenderingContext.prototype.readPixels;
              WebGLRenderingContext.prototype.readPixels = function(x, y, width, height, format, type, pixels) {
                originalReadPixels.apply(this, arguments);
                if (pixels && pixels.length > 0) {
                  for (let i = 0; i < Math.min(pixels.length, 100); i++) {
                    pixels[i] = (pixels[i] + ((i + seed) % 3)) % 256;
                  }
                }
              };
            }
            if (window.WebGL2RenderingContext) {
              const originalReadPixels2 = WebGL2RenderingContext.prototype.readPixels;
              WebGL2RenderingContext.prototype.readPixels = function(x, y, width, height, format, type, pixels) {
                originalReadPixels2.apply(this, arguments);
                if (pixels && pixels.length > 0) {
                  for (let i = 0; i < Math.min(pixels.length, 100); i++) {
                    pixels[i] = (pixels[i] + ((i + seed) % 3)) % 256;
                  }
                }
              };
            }
          }
`;
}

function secaoDoAudio({ ruidoDoAudio, sementeDoAudio }) {
  return `
          // 4. Spoof AudioContext sound card signature with consistent seed-based offset
          if (${ruidoDoAudio}) {
            if (window.AudioBuffer) {
              const originalGetChannelData = AudioBuffer.prototype.getChannelData;
              const seed = ${sementeDoAudio};
              AudioBuffer.prototype.getChannelData = function(channel) {
                const data = originalGetChannelData.apply(this, arguments);
                if (data && data.length > 0) {
                  for (let i = 0; i < Math.min(data.length, 50); i++) {
                    data[i] += seed * ((i % 3) - 1);
                  }
                }
                return data;
              };
            }
          }
`;
}

function secaoDosDispositivosDeMidia({ ruidoDosDispositivos, camera, microfone, altoFalante }) {
  return `
          // 5. Media Devices Virtualization (Isolate names & IDs per profile environment)
          if (${ruidoDosDispositivos}) {
            if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
              navigator.mediaDevices.enumerateDevices = async function() {
                return [
                  {
                    deviceId: ${JSON.stringify(camera.id)},
                    kind: 'videoinput',
                    label: ${JSON.stringify(camera.rotulo)},
                    groupId: ${JSON.stringify(camera.grupo)}
                  },
                  {
                    deviceId: ${JSON.stringify(microfone.id)},
                    kind: 'audioinput',
                    label: ${JSON.stringify(microfone.rotulo)},
                    groupId: ${JSON.stringify(microfone.grupo)}
                  },
                  {
                    deviceId: ${JSON.stringify(altoFalante.id)},
                    kind: 'audiooutput',
                    label: ${JSON.stringify(altoFalante.rotulo)},
                    groupId: ${JSON.stringify(altoFalante.grupo)}
                  }
                ];
              };
            }
            if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
              const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
              navigator.mediaDevices.getUserMedia = async function(constraints) {
                const cloned = Object.assign({}, constraints);
                if (cloned.video && typeof cloned.video === 'object') {
                  if (cloned.video.deviceId) {
                    delete cloned.video.deviceId;
                  }
                }
                return originalGetUserMedia.call(navigator.mediaDevices, cloned);
              };
            }
          }
`;
}

function secaoDosRetangulos({ ruidoDosRetangulos }) {
  return `
          // 6. ClientRects Noise (getBoundingClientRect and getClientRects)
          if (${ruidoDosRetangulos}) {
            const origGetBoundingClientRect = Element.prototype.getBoundingClientRect;
            Element.prototype.getBoundingClientRect = function() {
              const r = origGetBoundingClientRect.apply(this, arguments);
              return new DOMRect(r.x + 0.0001, r.y + 0.0001, r.width + 0.0002, r.height + 0.0002);
            };
          }
`;
}

function secaoDasVozes({ ruidoDasVozes }) {
  return `
          // 7. SpeechVoices Noise
          if (${ruidoDasVozes}) {
            if (window.speechSynthesis) {
              const origGetVoices = SpeechSynthesis.prototype.getVoices;
              SpeechSynthesis.prototype.getVoices = function() {
                const voices = origGetVoices.apply(this, arguments);
                return voices.slice(0, Math.max(1, voices.length - 1));
              };
            }
          }
`;
}

function secaoDoHardware({ modoWebgpu, nucleos, memoria }) {
  return `
          // 8. WebGPU override
          if (${modoWebgpu === 'disabled'}) {
            if (navigator.gpu) {
              Object.defineProperty(navigator, 'gpu', { get: () => undefined });
            }
          }

          // 9. CPU Cores override
          if (${nucleos !== null}) {
            Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => ${nucleos} });
          }

          // 10. RAM override
          if (${memoria !== null}) {
            Object.defineProperty(navigator, 'deviceMemory', { get: () => ${memoria} });
          }
`;
}

function secaoDoNaoRastrear({ naoRastrear }) {
  return `
          // 11. Do Not Track override
          if (${naoRastrear === 'enable'}) {
            Object.defineProperty(navigator, 'doNotTrack', { get: () => '1' });
          } else if (${naoRastrear === 'disable'}) {
            Object.defineProperty(navigator, 'doNotTrack', { get: () => '0' });
          }
`;
}

function secaoDaProtecaoDePortas({ protecaoDePortas }) {
  return `
          // 12. Port Scan Protection (Fetch and WebSockets localhost interception)
          if (${protecaoDePortas === 'enable'}) {
            const origFetch = window.fetch;
            window.fetch = function(input, init) {
              const url = typeof input === 'string' ? input : (input && input.url) ? input.url : '';
              if (url.includes('127.0.0.1') || url.includes('localhost')) {
                return Promise.reject(new TypeError('Failed to fetch (port scan protection)'));
              }
              return origFetch.apply(this, arguments);
            };
            const origWS = window.WebSocket;
            window.WebSocket = function(url, protocols) {
              if (url.includes('127.0.0.1') || url.includes('localhost')) {
                throw new DOMException('Connection refused (port scan protection)', 'ConnectionError');
              }
              return new origWS(url, protocols);
            };
          }
`;
}

const SECOES = [
  secaoDaPlataforma,
  secaoDoCanvas,
  secaoDoWebgl,
  secaoDaImagemWebgl,
  secaoDoAudio,
  secaoDosDispositivosDeMidia,
  secaoDosRetangulos,
  secaoDasVozes,
  secaoDoHardware,
  secaoDoNaoRastrear,
  secaoDaProtecaoDePortas
];

function montarScript(valores) {
  return ABERTURA + SECOES.map(secao => secao(valores)).join('') + FECHAMENTO;
}

function scriptDeDisfarce(perfil) {
  const aparelho = aparelhoDoPerfil(perfil);
  const ruidos = ruidosDoPerfil(perfil);
  const ajustes = ajustesDoPerfil(perfil);
  completarEspecificacoes(perfil);
  return montarScript({ ...aparelho, ...ruidos, ...ajustes, ...sementesEDispositivosDoPerfil(perfil) });
}

module.exports = { scriptDeDisfarce };
