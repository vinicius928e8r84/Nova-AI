'use strict';

function estadoDaTransmissao() {
  window.__tx = {
    esperarDeVerdade: window.setTimeout.bind(window),
    original: { invoke: window.electronAPI.invoke },
    diario: [],
    respostas: {},
    pendentes: {},
    instancias: [],
    capturas: [],
    codecs: { hardware: true, software: true, hardwareFalha: false, fila: 0, quadrosFechados: 0 },
    audio: { suporta: true, retorno: { ok: true }, falha: '' },
    quadro: { proximo: 'bom' },
    relogio: { agora: 0, proximo: 1, fila: [] },
  };
  return true;
}

function resumoDasPontes() {
  const resumir = (valor) => {
    if (valor instanceof Uint8Array) return { bytes: valor.length, inicio: Array.from(valor.slice(0, 4)) };
    if (Array.isArray(valor)) return valor.map(resumir);
    if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([chave, item]) => [chave, resumir(item)]));
    return valor;
  };
  window.__tx.resumir = resumir;
  return true;
}

function respostasDasPontes() {
  const { respostas, pendentes } = window.__tx;
  window.__tx.resposta = (canal) => {
    const lista = respostas[canal] || [{ ok: true }];
    return lista.length > 1 ? lista.shift() : lista[0];
  };
  window.__tx.entregar = (canal, valor) => {
    if (valor && valor.lanca) return Promise.reject(new Error(valor.lanca));
    if (valor === 'pendente') return new Promise((resolver) => { (pendentes[canal] = pendentes[canal] || []).push(resolver); });
    return Promise.resolve(valor);
  };
  return true;
}

function pontesDaTransmissao() {
  const { diario, original, resumir, resposta, entregar } = window.__tx;
  const CANAIS_DO_ESTUDIO = ['camlive:studio-load', 'camlive:studio-save'];
  window.__tx.invocar = (canal, argumento) => {
    if (CANAIS_DO_ESTUDIO.includes(canal)) return original.invoke(canal, argumento);
    diario.push(['invoke', canal, resumir(argumento)]);
    return entregar(canal, resposta(canal));
  };
  window.__tx.enviar = (canal, carga) => {
    diario.push(['send', canal, resumir(carga)]);
  };
  return true;
}

function codificadoresFalsos() {
  const { diario, instancias, capturas, codecs, audio, quadro } = window.__tx;
  const JPEG_MINIMO = [255, 216, 255, 217];
  const BYTES_DO_QUADRO_GRANDE = 2 * 1024 * 1024 + 1;

  class CodificadorFalso {
    static async isConfigSupported(configuracao) {
      diario.push(['isConfigSupported', { ...configuracao }]);
      const emHardware = configuracao.hardwareAcceleration === 'prefer-hardware';
      if (emHardware && codecs.hardwareFalha) throw new Error('hardware recusou');
      return { supported: emHardware ? codecs.hardware : codecs.software, config: { ...configuracao } };
    }

    constructor({ output, error }) {
      this.saida = output;
      this.erro = error;
      this.state = 'unconfigured';
      this.quantos = 0;
      instancias.push(this);
    }

    get encodeQueueSize() {
      return codecs.fila;
    }

    configure(configuracao) {
      this.state = 'configured';
      diario.push(['configure', { ...configuracao }]);
    }

    encode(imagem, opcoes) {
      this.quantos += 1;
      diario.push(['encode', imagem.timestamp, opcoes.keyFrame]);
      const pedaco = { byteLength: 4, timestamp: imagem.timestamp, type: opcoes.keyFrame ? 'key' : 'delta', copyTo: (destino) => destino.set([0, 0, 0, this.quantos]) };
      this.saida(pedaco, opcoes.keyFrame ? { decoderConfig: { description: new Uint8Array([1, 77, 0, 31]).buffer } } : undefined);
    }

    async flush() {
      diario.push(['flush']);
    }

    close() {
      this.state = 'closed';
      diario.push(['close']);
    }
  }

  class QuadroFalso {
    constructor(origem, { timestamp }) {
      this.timestamp = timestamp;
    }

    close() {
      codecs.quadrosFechados += 1;
    }
  }

  const blobDoQuadro = () => {
    if (quadro.proximo === 'nulo') return null;
    const tamanho = quadro.proximo === 'grande' ? BYTES_DO_QUADRO_GRANDE : JPEG_MINIMO.length;
    return { size: tamanho, arrayBuffer: async () => new Uint8Array(JPEG_MINIMO).buffer };
  };

  const falsificarOMixer = () => {
    const mixer = window.CamLiveAudio;
    mixer.supported = async () => audio.suporta;
    mixer.resume = async () => { diario.push(['mixer.resume']); };
    mixer.stopCapture = async () => { diario.push(['mixer.stopCapture']); return { ok: true }; };
    mixer.startCapture = async (opcoes) => {
      capturas.push(opcoes);
      diario.push(['mixer.startCapture', Object.keys(opcoes).sort(), opcoes.rawPcm || false, opcoes.t0Ms, opcoes.bitrateKbps || 0]);
      if (audio.falha) throw new Error(audio.falha);
      return audio.retorno;
    };
  };

  window.__tx.instalarOsFalsos = () => {
    window.VideoEncoder = CodificadorFalso;
    window.VideoFrame = QuadroFalso;
    HTMLCanvasElement.prototype.toBlob = function (aoTerminar, tipo, qualidade) {
      diario.push(['toBlob', tipo, qualidade]);
      Promise.resolve().then(() => aoTerminar(blobDoQuadro()));
    };
    falsificarOMixer();
  };
  return true;
}

function relogioDaTransmissao() {
  const { relogio, esperarDeVerdade } = window.__tx;
  const drenar = () => new Promise((resolver) => esperarDeVerdade(resolver, 0));

  const proximoVencido = (limite) => {
    relogio.fila.sort((a, b) => a.quando - b.quando || a.id - b.id);
    return relogio.fila.length && relogio.fila[0].quando <= limite ? relogio.fila.shift() : null;
  };

  window.__tx.instalarORelogio = (inicioEmMs) => {
    relogio.agora = inicioEmMs;
    performance.now = () => relogio.agora;
    window.setTimeout = (funcao, atraso) => {
      const id = relogio.proximo;
      relogio.proximo += 1;
      relogio.fila.push({ id, quando: relogio.agora + Math.max(0, Number(atraso) || 0), funcao });
      return id;
    };
    window.clearTimeout = (id) => {
      const posicao = relogio.fila.findIndex((timer) => timer.id === id);
      if (posicao >= 0) relogio.fila.splice(posicao, 1);
    };
  };

  window.__tx.avancar = async (milissegundos) => {
    const limite = relogio.agora + milissegundos;
    for (let timer = proximoVencido(limite); timer; timer = proximoVencido(limite)) {
      relogio.agora = Math.max(relogio.agora, timer.quando);
      timer.funcao();
      await drenar();
    }
    relogio.agora = limite;
    await drenar();
    return true;
  };
  return true;
}

function comandosDaTransmissao() {
  const tx = window.__tx;
  const { diario, respostas, pendentes, instancias, capturas } = tx;
  const FORMAS_DO_ASC = {
    u8: () => new Uint8Array([18, 16]),
    buffer: () => new Uint8Array([18, 16]).buffer,
    visao: () => new Int8Array(new Uint8Array([0, 0, 18, 16]).buffer, 2, 2),
  };
  const ultimaCaptura = () => capturas[capturas.length - 1];
  const ultimoCodificador = () => instancias[instancias.length - 1];

  const preparar = () => {
    window.electronAPI.invoke = tx.invocar;
    window.electronAPI.send = tx.enviar;
    tx.instalarOsFalsos();
    diario.length = 0;
    return true;
  };

  const ajustar = (alvo, campos) => {
    Object.assign(tx[alvo], campos);
    return true;
  };

  const definir = (caminho, valor) => {
    const partes = caminho.split('.');
    const ultimo = partes.pop();
    partes.reduce((objeto, parte) => objeto[parte], window.camLive.state())[ultimo] = valor;
    return true;
  };

  const iniciar = () => window.camLive.startStreaming().then(() => true);
  const parar = () => window.camLive.stopStreaming().then(() => true);

  window.__transmissao = {
    preparar, ajustar, definir, iniciar, parar,
    instalarORelogio: tx.instalarORelogio,
    avancar: tx.avancar,
    iniciarDuasVezes: () => Promise.all([window.camLive.startStreaming(), window.camLive.startStreaming()]).then(() => true),
    semWebCodecs: () => { window.VideoEncoder = undefined; return true; },
    semMixer: () => { window.CamLiveAudio = null; return true; },
    responder: (canal, ...lista) => { respostas[canal] = lista; },
    resolverPendente: (canal, valor) => { pendentes[canal].shift()(valor); },
    emitirPcm: (bytes) => ultimaCaptura().onPcm({ data: new Uint8Array(bytes), sampleRate: 48000 }),
    emitirAsc: (forma) => ultimaCaptura().onAsc(FORMAS_DO_ASC[forma]()),
    emitirAudio: (ptsUs, bytes) => ultimaCaptura().onPacket({ data: new Uint8Array(bytes), ptsUs }),
    erroDoMixer: (mensagem) => ultimaCaptura().onError(mensagem),
    erroDoCodificador: (mensagem) => ultimoCodificador().erro(new Error(mensagem)),
    evento: (canal, carga) => window.__on[canal](carga),
  };
  return true;
}

function leituraDaTransmissao() {
  const { diario, codecs } = window.__tx;
  const CAMPOS_DO_ESTADO = ['streaming', 'starting', 'stopping', 'status', 'error', 'audioCap', 'lagged'];
  const raiz = () => document.getElementById('nova-cam-live-host').shadowRoot.querySelector('.root');
  const campos = (objeto, nomes) => Object.fromEntries(nomes.map((nome) => [nome, objeto[nome]]));

  const rotulos = () => {
    const nos = [...raiz().querySelectorAll('[data-st]')].filter((no) => no.dataset.st !== 'time');
    return Object.fromEntries(nos.map((no) => [no.dataset.st, no.textContent]));
  };

  const painel = () => {
    const botao = raiz().querySelector('[data-m="stream"]');
    const selo = raiz().querySelector('#badge');
    return {
      rotulos: rotulos(), selo: `${selo.className}|${selo.textContent}`, botao: botao.textContent.trim().replace(/\s+/g, ' '), botaoTravado: botao.disabled,
      aviso: raiz().querySelector('#toast').textContent, ponto: document.querySelector('#nova-cam-live-btn [data-cl-dot]').style.display,
    };
  };

  window.__transmissao.ler = () => {
    const { R } = window.camLive.state();
    const codificador = window.camLive._enc();
    return {
      R: { ...campos(R, CAMPOS_DO_ESTADO), aoVivo: Boolean(R.liveSince), stats: { ...R.stats } },
      codificador: codificador ? { quadros: codificador.frames } : null,
      painel: painel(),
      quadrosFechados: codecs.quadrosFechados,
      diario: diario.splice(0),
    };
  };
  return true;
}

const instaladores = [estadoDaTransmissao, resumoDasPontes, respostasDasPontes, pontesDaTransmissao, codificadoresFalsos, relogioDaTransmissao, comandosDaTransmissao, leituraDaTransmissao];

const codigoDaTransmissao = () => instaladores.map((instalador) => `(${instalador.toString()})()`).join(';\n');

module.exports = { codigoDaTransmissao };
