'use strict';

const ARQUIVO_DO_ESTADO_TERMICO = '/var/tmp/nova-thermal-control.json';

const DEGRAUS_DA_CURVA = [
  { aposSegundos: 255, estado: 2 },
  { aposSegundos: 35, estado: 1 },
];

const TEMPOS = {
  fechamentoMs: 10000,
  renovacaoMs: 30000,
  validadeSegundos: 90,
};

function estadoTermicoPorTempo(segundosComCameraAberta) {
  const degrau = DEGRAUS_DA_CURVA.find((candidato) => segundosComCameraAberta >= candidato.aposSegundos);
  return degrau ? degrau.estado : 0;
}

function cameraAbertaNoEstado(estado) {
  const sessoes = Array.isArray(estado && estado.sessions) ? estado.sessions : [];
  return sessoes.some((sessao) => sessao && sessao.running === true);
}

function controleDoEstadoTermico(estadoTermico, validadeSegundos) {
  return { enabled: true, thermalState: estadoTermico, validForSeconds: validadeSegundos };
}

function controleDesligado() {
  return { enabled: false };
}

function comandoParaGravarControle(controle) {
  const rascunho = `${ARQUIVO_DO_ESTADO_TERMICO}.nova-next`;
  return `umask 022; printf %s '${JSON.stringify(controle)}' > ${rascunho} && mv ${rascunho} ${ARQUIVO_DO_ESTADO_TERMICO}`;
}

function gravadorPorSsh(obterCelular) {
  return async (controle) => {
    const resposta = await obterCelular().iosSsh(comandoParaGravarControle(controle));
    if (!resposta || !resposta.ok) throw new Error('Não consegui gravar o estado térmico no iPhone.');
  };
}

class AcompanhanteTermico {
  constructor({ gravar, tempos }) {
    this.gravar = gravar;
    this.tempos = { ...TEMPOS, ...tempos };
    this.zerar();
  }
  zerar() {
    this.abertaDesde = null;
    this.vistaAbertaEm = null;
    this.ultimoGravado = null;
    this.gravadoEm = null;
  }
  atualizarAbertura(estado, agora) {
    if (cameraAbertaNoEstado(estado)) {
      if (this.abertaDesde === null) this.abertaDesde = agora;
      this.vistaAbertaEm = agora;
      return;
    }
    if (this.abertaDesde !== null && agora - this.vistaAbertaEm >= this.tempos.fechamentoMs) this.abertaDesde = null;
  }
  estadoTermicoEm(agora) {
    if (this.abertaDesde === null) return 0;
    return estadoTermicoPorTempo((agora - this.abertaDesde) / 1000);
  }
  precisaGravar(estadoTermico, agora) {
    if (this.gravadoEm === null) return true;
    if (estadoTermico !== this.ultimoGravado) return true;
    return agora - this.gravadoEm >= this.tempos.renovacaoMs;
  }
  async observar(estado, agora) {
    this.atualizarAbertura(estado, agora);
    const estadoTermico = this.estadoTermicoEm(agora);
    if (!this.precisaGravar(estadoTermico, agora)) return;
    await this.gravar(controleDoEstadoTermico(estadoTermico, this.tempos.validadeSegundos));
    this.ultimoGravado = estadoTermico;
    this.gravadoEm = agora;
  }
  async encerrar() {
    const havia = this.gravadoEm !== null;
    this.zerar();
    if (havia) await this.gravar(controleDesligado());
  }
}

module.exports = {
  AcompanhanteTermico,
  ARQUIVO_DO_ESTADO_TERMICO,
  DEGRAUS_DA_CURVA,
  TEMPOS,
  cameraAbertaNoEstado,
  comandoParaGravarControle,
  estadoTermicoPorTempo,
  gravadorPorSsh,
};
