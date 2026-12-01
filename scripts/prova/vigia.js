'use strict';

const { acharDialogo } = require('./dialogo');
const { listarJanelas } = require('./janelas');

const INTERVALO_PADRAO = 5000;

const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));

const VIGIA_AUSENTE = { dialogo: () => null, liberar() {}, vigiar: maquina => maquina };

function criarVigia({ maquina, intervalo = INTERVALO_PADRAO, aoFalhar = () => null }) {
  const estado = { ativo: false, dialogo: null, liberado: false, falhou: false };
  let avisar;
  const aviso = new Promise(resolve => { avisar = resolve; });

  async function conferir() {
    try {
      return acharDialogo(maquina.nome, await listarJanelas(maquina));
    } catch (erro) {
      if (!estado.falhou) aoFalhar(erro);
      estado.falhou = true;
      return null;
    }
  }

  async function vigiar() {
    while (estado.ativo && !estado.dialogo) {
      await esperar(intervalo);
      estado.dialogo = estado.ativo ? await conferir() : null;
    }
    if (estado.dialogo) avisar(estado.dialogo);
  }

  const iniciar = () => {
    if (estado.ativo) return;
    estado.ativo = true;
    vigiar();
  };
  const parar = () => { estado.ativo = false; };

  return {
    iniciar,
    parar,
    dialogo: () => estado.dialogo,
    liberar: () => { estado.liberado = true; },
    vigiar: base => ({
      ...base,
      executar: (argv, opcoes = {}) => base.executar(argv, { ...opcoes, cancelar: estado.liberado ? undefined : aviso }),
      travar: async () => {
        await base.travar();
        iniciar();
      },
      destravar: () => {
        parar();
        base.destravar();
      },
    }),
  };
}

module.exports = { VIGIA_AUSENTE, criarVigia };
