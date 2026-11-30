'use strict';

const INTERROMPIDA = Symbol('interrompida');

const interrompida = passagem => passagem.farm.corridaInterrompida(passagem.runId);

module.exports = { INTERROMPIDA, interrompida };
