(function () {
  'use strict';

  const LIMITE_DA_FILA_DE_PCM = 100 * 1024;
  const ESPERA_DA_PRESSAO_MS = 15;
  const TAXA_DO_PCM_NO_USB = 48000;
  const FPS_MAXIMO_NO_USB = 30;
  const BITRATE_DO_AUDIO_KBPS = 128;
  const CAMPOS_OCUPADOS = ['streaming', 'starting', 'stopping'];
  const STATUS_NO_AR = ['AO VIVO', 'ATIVO'];
  const AVISO_SEM_IPC = 'Transmitir só funciona dentro do app Nova (sem IPC aqui).';
  const AVISO_DO_ATRASO = 'O áudio ficou atrasado. A transmissão foi interrompida para não enviar som fora de sincronia.';
  const AVISO_SEM_AAC = 'Este Electron não codifica áudio AAC (WebCodecs): transmitindo só vídeo.';

  const estatisticasZeradas = () => ({ fps: 0, kbps: 0, dropped: 0, cong: 0, lagged: 0, bitrate: 0 });
  const respostaFalhou = (resposta) => !resposta || !resposta.ok;
  const motivoDaFalha = (resposta, padrao) => (resposta && resposta.error) || padrao;
  const pressaoDeVolta = (resposta) => respostaFalhou(resposta) && Boolean(resposta && resposta.backpressure);
  const esperar = (milissegundos) => new Promise((resolver) => setTimeout(resolver, milissegundos));
  const novaSemente = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const bytesDe = (dados) => (dados instanceof Uint8Array ? dados : new Uint8Array(dados.buffer ? dados.buffer.slice(dados.byteOffset, dados.byteOffset + dados.byteLength) : dados));

  window.CamLiveTransmissao = function (contexto) {
    const { bridge, hasIpc, ipcLog, R, audio, paint, paintFormat, updateButton, updateStatusDom, toast, save } = contexto;
    const { renderFrame, ensureLoop, reiniciarRitmo, playAll, pauseAll, load } = contexto;
    const { Encoder, JpegEncoder } = contexto;
    const fila = { geracao: 0, pacotes: [], bytes: 0, enviando: false };

    const ocupada = () => CAMPOS_OCUPADOS.some((campo) => R[campo]);

    function zerarAFila() {
      fila.geracao++;
      fila.pacotes = [];
      fila.bytes = 0;
      fila.enviando = false;
    }

    function zerarOPainel() {
      R.stats = estatisticasZeradas();
      R.lagged = 0;
      R.lastFrames = 0;
    }

    function pararPorErro(mensagem) {
      R.error = mensagem;
      stopStreaming();
    }

    function enfileirarPcm(pacote) {
      if (!R.streaming) return;
      if (fila.bytes + pacote.data.byteLength > LIMITE_DA_FILA_DE_PCM) { pararPorErro(AVISO_DO_ATRASO); return; }
      fila.pacotes.push(pacote);
      fila.bytes += pacote.data.byteLength;
      bombearPcm(fila.geracao);
    }

    function haPcmParaEnviar(geracao) {
      if (geracao !== fila.geracao) return false;
      return R.streaming && fila.pacotes.length > 0;
    }

    async function enviarOPrimeiroPcm(geracao) {
      const pacote = fila.pacotes[0];
      const resposta = await bridge.invoke('camlive:pcm', pacote);
      if (geracao !== fila.geracao) return;
      if (pressaoDeVolta(resposta)) { await esperar(ESPERA_DA_PRESSAO_MS); return; }
      if (respostaFalhou(resposta)) throw new Error(motivoDaFalha(resposta, 'Falha no áudio USB.'));
      fila.pacotes.shift();
      fila.bytes -= pacote.data.byteLength;
    }

    function falharNoPcm(geracao, erro) {
      if (geracao === fila.geracao) pararPorErro(erro.message);
    }

    async function bombearPcm(geracao) {
      if (fila.enviando) return;
      fila.enviando = true;
      try {
        while (haPcmParaEnviar(geracao)) await enviarOPrimeiroPcm(geracao);
      } catch (erro) {
        falharNoPcm(geracao, erro);
      } finally {
        if (geracao === fila.geracao) fila.enviando = false;
      }
    }

    function guardarACamera(camera) {
      if (contexto.imperfeicaoDoUsb) contexto.imperfeicaoDoUsb.camera = camera;
    }

    function entrarNoArPeloUsb() {
      zerarAFila();
      R.streaming = true;
      R.status = 'Aguardando fonte';
      zerarOPainel();
      R.liveSince = 0;
      contexto.imperfeicaoDoUsb = { semente: novaSemente(), camera: null, apoio: contexto.P.video.apoio || 'suporte' };
      contexto.enc = new JpegEncoder((erro) => pararPorErro(erro.message), (proporcao) => { contexto.proporcaoPedida = proporcao; }, guardarACamera);
      contexto.t0 = performance.now();
      reiniciarRitmo();
      playAll();
      renderFrame();
    }

    async function prepararOIphone() {
      const resposta = await bridge.invoke('camlive:start', { target: 'iphone', fps: Math.min(FPS_MAXIMO_NO_USB, contexto.P.video.fps), sampleRate: TAXA_DO_PCM_NO_USB });
      if (respostaFalhou(resposta)) throw new Error(motivoDaFalha(resposta, 'Não foi possível preparar o iPhone.'));
      const mixer = audio();
      if (!mixer) throw new Error('O mixer de áudio do CAM LIVE não foi carregado.');
      return mixer;
    }

    async function capturarOPcm(mixer) {
      const captura = await mixer.startCapture({ rawPcm: true, t0Ms: contexto.t0, onPcm: enfileirarPcm, onError: pararPorErro });
      if (respostaFalhou(captura)) throw new Error(motivoDaFalha(captura, 'Não foi possível preparar o áudio.'));
      R.audioCap = true;
      ensureLoop();
      save();
    }

    async function desistirDoUsb(erro) {
      R.error = erro.message;
      try { await bridge.invoke('camlive:stop'); } catch (_) {}
      await finishLocal();
    }

    async function startUsbStreaming() {
      if (ocupada()) return;
      R.starting = true;
      R.error = '';
      R.status = 'Preparando iPhone por USB…';
      paint();
      try {
        const mixer = await prepararOIphone();
        entrarNoArPeloUsb();
        await capturarOPcm(mixer);
      } catch (erro) {
        await desistirDoUsb(erro);
      } finally {
        R.starting = false;
        paint();
        updateButton();
      }
    }

    async function mixerCodificaAac(mixer) {
      if (!mixer) return false;
      try { return Boolean(await mixer.supported()); } catch (_) { return false; }
    }

    function falharNoCodificador(erro) {
      ipcLog('encoder: ' + erro.message);
      R.error = 'Erro no encoder: ' + erro.message;
      stopStreaming();
    }

    function recusarOCodificador(erro) {
      contexto.enc = null;
      R.error = erro.message;
      R.status = 'Erro no encoder';
      paint();
      toast(erro.message);
      updateButton();
    }

    async function abrirOCodificador({ bitrate, keyint }, { w, h, fps }) {
      contexto.enc = new Encoder({ w, h, fps, bitrate, keyint }, (pacote) => bridge.send('camlive:packet', pacote), (descritor) => bridge.send('camlive:avcc', descritor), falharNoCodificador);
      try {
        await contexto.enc.start();
        return true;
      } catch (erro) {
        recusarOCodificador(erro);
        return false;
      }
    }

    function entrarNoArPeloRtmp() {
      R.streaming = true;
      R.status = 'Conectando…';
      contexto.t0 = performance.now();
      R.liveSince = 0;
      reiniciarRitmo();
      playAll();
      paintFormat();
    }

    function semAudio(registro, aviso) {
      ipcLog('audio.startCapture: ' + registro);
      toast(aviso);
      return false;
    }

    function avisarErroDoAudio(mensagem) {
      ipcLog('audio: ' + mensagem);
      toast('Erro no áudio: ' + mensagem);
    }

    function ouvintesDoAudio() {
      return {
        t0Ms: contexto.t0,
        bitrateKbps: BITRATE_DO_AUDIO_KBPS,
        onError: avisarErroDoAudio,
        onAsc: (asc) => bridge.send('camlive:aasc', bytesDe(asc)),
        onPacket: (pacote) => bridge.send('camlive:apacket', { data: bytesDe(pacote.data), ptsUs: pacote.ptsUs }),
      };
    }

    async function capturarOAac(mixer) {
      await mixer.resume();
      const captura = await mixer.startCapture(ouvintesDoAudio());
      if (captura && captura.ok) { R.audioCap = true; return true; }
      return semAudio(captura && captura.error, 'Áudio indisponível (' + ((captura && captura.error) || 'erro') + '): transmitindo só vídeo.');
    }

    async function ligarOAudio(mixer, possivel) {
      if (!possivel) { toast(AVISO_SEM_AAC); return false; }
      try {
        return await capturarOAac(mixer);
      } catch (erro) {
        return semAudio(erro.message, 'Áudio indisponível: transmitindo só vídeo.');
      }
    }

    function pedidoDoServico({ url, key, drop, pdrop, dyn, bitrate, retryDelay, maxRetries }, { w, h, fps }, comAudio) {
      return { target: 'rtmp', url, key, dropMs: drop, pframeDropMs: pdrop, dyn, bitrate, audio: comAudio ? BITRATE_DO_AUDIO_KBPS : 0, width: w, height: h, fps, retryDelaySec: retryDelay, maxRetries };
    }

    async function abrirOServico(stream, video, comAudio) {
      const resposta = await bridge.invoke('camlive:start', pedidoDoServico(stream, video, comAudio));
      if (respostaFalhou(resposta)) { R.error = motivoDaFalha(resposta, 'falha ao iniciar'); await finishLocal(); return; }
      ensureLoop();
      paint();
      updateButton();
      save();
    }

    async function iniciarPeloRtmp() {
      R.error = '';
      zerarOPainel();
      R.encFrames = 0;
      const { stream, video } = contexto.P;
      const mixer = audio();
      const aacPossivel = await mixerCodificaAac(mixer);
      renderFrame();
      if (!(await abrirOCodificador(stream, video))) return;
      entrarNoArPeloRtmp();
      const comAudio = await ligarOAudio(mixer, aacPossivel);
      await abrirOServico(stream, video, comAudio);
    }

    async function startStreaming() {
      if (ocupada()) return;
      if (!hasIpc) { toast(AVISO_SEM_IPC); return; }
      if (!R.loaded) { try { await load(); } catch (_) {} }
      if (contexto.P.stream.target !== 'rtmp') return startUsbStreaming();
      await iniciarPeloRtmp();
    }

    async function stopStreaming() {
      if (!R.streaming || R.stopping) return;
      R.stopping = true;
      R.streaming = false;
      R.status = 'Parando…';
      updateStatusDom();
      try { await bridge.invoke('camlive:stop'); } catch (_) {}
      await finishLocal();
      R.stopping = false;
    }

    async function soltarOCodificador() {
      const codificador = contexto.enc;
      contexto.enc = null;
      if (codificador) await codificador.stop();
    }

    async function soltarOAudio() {
      if (!R.audioCap) return;
      R.audioCap = false;
      try {
        const mixer = audio();
        if (mixer) await mixer.stopCapture();
      } catch (_) {}
    }

    async function finishLocal() {
      R.streaming = false;
      zerarAFila();
      R.status = 'Pronto';
      R.liveSince = 0;
      contexto.proporcaoPedida = null;
      contexto.imperfeicaoDoUsb = null;
      await soltarOCodificador();
      await soltarOAudio();
      if (!R.open) pauseAll();
      paint();
      updateButton();
      if (R.error) toast(R.error);
    }

    function marcarOInicioDaTransmissao() {
      R.liveSince = Date.now();
      if (contexto.enc) contexto.enc.requestKey();
    }

    function aoMudarOStatus(aviso) {
      if (!R.streaming) return;
      R.status = aviso.status;
      if (aviso.error) R.error = aviso.error;
      if (STATUS_NO_AR.includes(aviso.status) && !R.liveSince) marcarOInicioDaTransmissao();
      if (aviso.finished) { finishLocal(); return; }
      updateButton();
      updateStatusDom();
    }

    function aoReceberEstatisticas(estatisticas) {
      R.stats.kbps = estatisticas.sentKbps;
      R.stats.dropped = estatisticas.dropped;
      R.stats.cong = estatisticas.congestion;
      R.stats.bitrate = estatisticas.bitrate;
    }

    function ligarOsAvisosDoServico() {
      bridge.on('camlive:status', aoMudarOStatus);
      bridge.on('camlive:stats', aoReceberEstatisticas);
      bridge.on('camlive:set-bitrate', (pedido) => { if (contexto.enc) contexto.enc.updateBitrate(pedido.kbps); });
      bridge.on('camlive:keyframe', () => { if (contexto.enc) contexto.enc.requestKey(); });
    }

    if (hasIpc) ligarOsAvisosDoServico();

    return { startStreaming, stopStreaming };
  };
})();
