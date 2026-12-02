(function () {
  'use strict';

  const NIVEIS_DO_H264 = [[0x1f, 3600, 108000], [0x20, 5120, 216000], [0x28, 8192, 245760], [0x2a, 8704, 522240], [0x32, 22080, 589824], [0x33, 36864, 983040], [0x34, 36864, 2073600]];
  const LADO_DO_MACROBLOCO = 16;
  const MOTORES_PREFERIDOS = ['prefer-hardware', 'prefer-software'];
  const FILA_MAXIMA_DO_CODIFICADOR = 4;
  const SEM_CHAVE_ANTERIOR = 1e9;
  const BYTES_MAXIMOS_DO_QUADRO_JPEG = 2 * 1024 * 1024;
  const QUALIDADE_DO_JPEG = 0.85;
  const AVISO_DO_QUADRO_GRANDE = 'Quadro grande demais. Reduza a resolução do CAM LIVE.';
  const AVISO_DO_ENVIO_USB = 'Falha ao enviar a imagem pelo USB.';

  const macroblocos = (largura, altura) => Math.ceil(largura / LADO_DO_MACROBLOCO) * Math.ceil(altura / LADO_DO_MACROBLOCO);

  function nivelDoH264(largura, altura, fps) {
    const total = macroblocos(largura, altura);
    const cabe = ([, porQuadro, porSegundo]) => total <= porQuadro && total * fps <= porSegundo;
    return (NIVEIS_DO_H264.find(cabe) || NIVEIS_DO_H264[NIVEIS_DO_H264.length - 1])[0];
  }

  function configuracaoBase({ w, h, fps, bitrate }) {
    const nivel = nivelDoH264(w, h, fps).toString(16).padStart(2, '0');
    return { codec: `avc1.4d00${nivel}`, width: w, height: h, bitrate: bitrate * 1000, framerate: fps, latencyMode: 'realtime', avc: { format: 'avc' }, bitrateMode: 'constant' };
  }

  async function configuracaoAceita(base) {
    for (const motor of MOTORES_PREFERIDOS) {
      try {
        const suporte = await VideoEncoder.isConfigSupported({ ...base, hardwareAcceleration: motor });
        if (suporte.supported) return suporte.config;
      } catch (_) {}
    }
    return null;
  }

  const respostaFalhou = (resposta) => !resposta || !resposta.ok;
  const motivoDaFalha = (resposta, padrao) => (resposta && resposta.error) || padrao;
  const temDescritor = (meta) => Boolean(meta && meta.decoderConfig && meta.decoderConfig.description);

  async function dadosDoJpeg(blob) {
    if (!blob || blob.size > BYTES_MAXIMOS_DO_QUADRO_JPEG) throw new Error(AVISO_DO_QUADRO_GRANDE);
    return new Uint8Array(await blob.arrayBuffer());
  }

  window.CamLiveCodificadores = function (contexto) {
    const { bridge, ipcLog, R } = contexto;

    class Encoder {
      constructor(cfg, aoEmpacotar, aoDescrever, aoFalhar) {
        this.cfg = cfg;
        this.aoEmpacotar = aoEmpacotar;
        this.aoDescrever = aoDescrever;
        this.aoFalhar = aoFalhar;
        this.codificador = null;
        this.desdeAChave = SEM_CHAVE_ANTERIOR;
        this.frames = 0;
        this.descritorEnviado = false;
        this.forcarChave = true;
        this.kbps = cfg.bitrate;
      }

      async start() {
        if (typeof VideoEncoder === 'undefined') throw new Error('WebCodecs (VideoEncoder) indisponível neste Electron');
        const escolhida = await configuracaoAceita(configuracaoBase(this.cfg));
        if (!escolhida) throw new Error('Este Electron não codifica H.264 (WebCodecs)');
        this.escolhida = escolhida;
        this.codificador = new VideoEncoder({ output: (pedaco, meta) => this.receber(pedaco, meta), error: (erro) => this.aoFalhar(erro) });
        this.codificador.configure(escolhida);
        ipcLog(`encoder H.264 pronto: ${escolhida.codec} ${escolhida.width}x${escolhida.height} ${this.cfg.bitrate}kbps ${escolhida.hardwareAcceleration}`);
      }

      receber(pedaco, meta) {
        const dados = new Uint8Array(pedaco.byteLength);
        pedaco.copyTo(dados);
        if (!this.descritorEnviado && temDescritor(meta)) this.enviarODescritor(meta);
        this.frames++;
        this.aoEmpacotar({ data: dados, ptsUs: pedaco.timestamp, key: pedaco.type === 'key' });
      }

      enviarODescritor(meta) {
        this.descritorEnviado = true;
        this.aoDescrever(new Uint8Array(meta.decoderConfig.description));
      }

      precisaDeChave() {
        return this.forcarChave || this.desdeAChave >= this.cfg.keyint * this.cfg.fps;
      }

      push(canvas, tsUs) {
        if (!this.codificador || this.codificador.state !== 'configured') return;
        if (this.codificador.encodeQueueSize > FILA_MAXIMA_DO_CODIFICADOR) { R.lagged++; return; }
        const chave = this.precisaDeChave();
        const quadro = new VideoFrame(canvas, { timestamp: tsUs });
        try { this.codificador.encode(quadro, { keyFrame: chave }); } finally { quadro.close(); }
        this.desdeAChave = chave ? 1 : this.desdeAChave + 1;
        this.forcarChave = false;
      }

      requestKey() {
        this.forcarChave = true;
      }

      updateBitrate(kbps) {
        if (!this.codificador || kbps === this.kbps) return;
        this.kbps = kbps;
        try { this.codificador.configure({ ...this.escolhida, bitrate: kbps * 1000 }); } catch (erro) { ipcLog('updateBitrate: ' + erro.message); }
      }

      async stop() {
        if (!this.codificador) return;
        try { await this.codificador.flush(); } catch (_) {}
        try { this.codificador.close(); } catch (_) {}
        this.codificador = null;
      }
    }

    class JpegEncoder {
      constructor(aoFalhar, aoPedirProporcao = () => {}, aoSaberACamera = () => {}) {
        this.aoFalhar = aoFalhar;
        this.aoPedirProporcao = aoPedirProporcao;
        this.aoSaberACamera = aoSaberACamera;
        this.frames = 0;
        this.vivo = true;
        this.ocupado = false;
      }

      async start() {}

      push(canvas) {
        if (!this.vivo || this.ocupado) return;
        this.ocupado = true;
        canvas.toBlob((blob) => this.enviar(blob), 'image/jpeg', QUALIDADE_DO_JPEG);
      }

      async enviar(blob) {
        try {
          if (this.vivo) await this.enviarOQuadro(blob);
        } catch (erro) {
          if (this.vivo) this.aoFalhar(erro);
        } finally {
          this.ocupado = false;
        }
      }

      async enviarOQuadro(blob) {
        const dados = await dadosDoJpeg(blob);
        if (!this.vivo) return;
        const resposta = await bridge.invoke('camlive:frame', dados);
        if (this.vivo && respostaFalhou(resposta)) throw new Error(motivoDaFalha(resposta, AVISO_DO_ENVIO_USB));
        if (this.vivo) this.repassarOPedidoDaPonte(resposta);
        this.frames++;
      }

      repassarOPedidoDaPonte(resposta) {
        this.aoPedirProporcao(resposta.proporcao || null);
        if (resposta.camera) this.aoSaberACamera(resposta.camera);
      }

      requestKey() {}

      async stop() {
        this.vivo = false;
      }
    }

    return { Encoder, JpegEncoder };
  };
})();
