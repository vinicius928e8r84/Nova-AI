'use strict';
const tunel = require('./cam-live-iphone-tunel');
const { AcompanhanteTermico, gravadorPorSsh } = require('./cam-live-iphone-termico');

const LIMITES = {
  intervaloDaVigiaMs: 5000,
  limitePorDentroMs: 20000,
  reiniciosPorSessao: 2,
  esperaDaPonteMs: 30000,
  esperaDoUsbMs: 60000,
  passoDaEsperaMs: 2000,
};

const COMANDO_DO_REINICIO = '/var/jb/usr/bin/sudo -n /var/jb/bin/launchctl kickstart -k system/com.apple.mediaserverd';

const AVISOS = {
  reiniciando: 'Reiniciando o serviço de mídia do iPhone: a câmera ficou com falha e não voltou sozinha.',
  semPermissao: 'Não consegui reiniciar o serviço de mídia do iPhone. Use Conectar em PHONE CONTROL para reiniciá-lo.',
  naoVoltou: 'O serviço de mídia do iPhone foi reiniciado, mas a ponte da câmera não voltou. Use Conectar em PHONE CONTROL.',
  esgotado: 'A câmera do iPhone continua com falha depois de reiniciar o serviço de mídia. Use Conectar em PHONE CONTROL.',
};

const ponteVoltou = (estado) => !!estado.hooksReady && !estado.faulted;
const qualquerEstado = () => true;
const esperaPadrao = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class VigiaDaMarcaDeFalha {
  constructor({ limitePorDentroMs, reiniciosPorSessao }) {
    this.limitePorDentroMs = limitePorDentroMs; this.reiniciosPorSessao = reiniciosPorSessao;
    this.reiniciosFeitos = 0; this.presaDesde = null; this.limpezasVistas = 0; this.esgotadoAvisado = false;
  }
  observar(estado, agora) {
    const limpezas = Number(estado.faultsCleared) || 0;
    const curouAlgo = limpezas !== this.limpezasVistas;
    this.limpezasVistas = limpezas;
    if (!estado.faulted) { this.presaDesde = null; return 'seguir'; }
    if (this.presaDesde === null || curouAlgo) { this.presaDesde = agora; return 'seguir'; }
    if (agora - this.presaDesde < this.limitePorDentroMs) return 'seguir';
    return this.semCuraPorDentro();
  }
  semCuraPorDentro() {
    if (this.reiniciosFeitos < this.reiniciosPorSessao) return 'reiniciar';
    if (this.esgotadoAvisado) return 'seguir';
    this.esgotadoAvisado = true;
    return 'esgotado';
  }
  desistirDosReinicios() { this.reiniciosFeitos = this.reiniciosPorSessao; this.esgotadoAvisado = true; }
  registrarReinicio() { this.reiniciosFeitos++; this.presaDesde = null; }
}

class RecuperacaoDaCamera {
  constructor(servico, opcoes = {}) {
    this.servico = servico;
    this.limites = { ...LIMITES, ...opcoes.limites };
    this.agora = opcoes.agora || Date.now;
    this.esperar = opcoes.esperar || esperaPadrao;
    this.vigia = null; this.timer = null; this.ocupada = false; this.religando = false; this.regravar = null;
    this.termico = new AcompanhanteTermico({ gravar: gravadorPorSsh(() => this.servico.mobile), tempos: opcoes.termico });
  }
  acompanhar(ligada, regravar) {
    if (!ligada) return this.parar();
    this.regravar = regravar;
    if (this.timer) return;
    this.vigia = new VigiaDaMarcaDeFalha(this.limites);
    this.timer = setInterval(() => this.passo().catch(() => {}), this.limites.intervaloDaVigiaMs);
    this.timer.unref();
  }
  parar() {
    clearInterval(this.timer);
    this.timer = null; this.vigia = null; this.regravar = null;
    this.termico.encerrar().catch(() => {});
  }
  semVezParaVigiar() {
    const emAndamento = this.ocupada || this.religando;
    return emAndamento || !this.vigia;
  }
  async passo() {
    if (this.semVezParaVigiar()) return;
    this.ocupada = true;
    try { await this.avaliar(); } finally { this.ocupada = false; }
  }
  async lerEstado() {
    try { return await this.servico._readState(); } catch (_) { return null; }
  }
  async avaliar() {
    const estado = await this.lerEstado();
    if (!estado || !this.vigia) return;
    await this.termico.observar(estado, this.agora()).catch(() => {});
    const decisao = this.vigia.observar(estado, this.agora());
    if (decisao === 'reiniciar') await this.reiniciarOServicoDeMidia();
    if (decisao === 'esgotado') this.avisar(AVISOS.esgotado, true);
  }
  avisar(texto, permanente = false) {
    this.servico.status = texto;
    if (permanente) this.servico.error = texto;
    this.servico._emit();
  }
  restaurarOStatus() {
    this.servico.status = this.servico._rotuloDoStatus();
    this.servico._emit();
  }
  async esperarAte(serve, limiteMs) {
    const fim = this.agora() + limiteMs;
    while (this.agora() < fim) {
      await this.esperar(this.limites.passoDaEsperaMs);
      const estado = await this.lerEstado();
      if (estado && serve(estado)) return estado;
    }
    return null;
  }
  async reiniciarOServicoDeMidia() {
    this.vigia.registrarReinicio();
    const media = this.servico.media;
    media?.segurarUltimoQuadro(true);
    try {
      this.avisar(AVISOS.reiniciando);
      await this.reiniciarEEsperar();
    } catch (_) {
      this.avisar(AVISOS.naoVoltou, true);
    } finally {
      media?.segurarUltimoQuadro(false);
    }
  }
  recusado() {
    this.vigia.desistirDosReinicios();
    this.avisar(AVISOS.semPermissao, true);
  }
  async reiniciarEEsperar() {
    const resposta = await this.servico.mobile.iosSsh(COMANDO_DO_REINICIO);
    if (!resposta || !resposta.ok) return this.recusado();
    const estado = await this.esperarAte(ponteVoltou, this.limites.esperaDaPonteMs);
    if (!estado) return this.avisar(AVISOS.naoVoltou, true);
    if (!estado.enabled && this.regravar) await this.regravar();
    this.restaurarOStatus();
  }
  async religarTunel(erro, token) {
    if (this.religando) return;
    this.religando = true;
    const media = this.servico.media;
    media?.segurarUltimoQuadro(true);
    try {
      await this.religar(erro, token);
    } catch (falha) {
      await this.servico._fail(falha, token);
    } finally {
      this.religando = false;
      media?.segurarUltimoQuadro(false);
    }
  }
  async religar(erro, token) {
    const voltou = await this.esperarAte(qualquerEstado, this.limites.esperaDoUsbMs);
    if (token !== this.servico.generation) return;
    if (!voltou) return this.servico._fail(erro, token);
    await this.servico.withTransport(() => this.reabrirOTunel());
  }
  temSessaoParaReligar() {
    return this.servico.cameraEnabled || this.servico.running;
  }
  async reabrirOTunel() {
    const servico = this.servico;
    if (!servico.media || !this.temSessaoParaReligar()) return;
    await tunel.apagarSocket(servico, servico.socketPath);
    await servico._tunnel();
    if (this.regravar) await this.regravar();
  }
}

module.exports = { RecuperacaoDaCamera, VigiaDaMarcaDeFalha, AVISOS, COMANDO_DO_REINICIO };
