'use strict';

const MAIOR_FILA_DE_PCM = 12;
const MAIOR_LOTE_DE_PCM = 8;
const IDADE_MAXIMA_DO_BLOCO = 200;
const MAIOR_FATIA = 4096;

function fatiasPares(bytes) {
  const fatias = [];
  const util = bytes.length - (bytes.length % 2);
  for (let i = 0; i < util; i += MAIOR_FATIA) fatias.push(bytes.subarray(i, Math.min(util, i + MAIOR_FATIA)));
  return fatias;
}

class FilaDePcm {
  constructor(agora) {
    this.agora = agora;
    this.sequencia = 0n;
    this.blocos = [];
    this.chegouEm = 0;
  }
  guardar(bytes) {
    for (const fatia of fatiasPares(bytes)) {
      this.sequencia++;
      this.chegouEm = this.agora();
      this.blocos.push({ sequence: this.sequencia, data: Buffer.from(fatia), at: this.chegouEm });
    }
    if (this.blocos.length > MAIOR_FILA_DE_PCM) this.blocos.splice(0, this.blocos.length - MAIOR_FILA_DE_PCM);
  }
  fresca(idadeMaxima = 1000) {
    return this.blocos.length > 0 && this.agora() - this.chegouEm <= idadeMaxima;
  }
  lote(depois) {
    if (!this.fresca()) return null;
    return this.blocos.filter((b) => b.sequence > depois && this.agora() - b.at <= IDADE_MAXIMA_DO_BLOCO).slice(-MAIOR_LOTE_DE_PCM);
  }
  limpar() {
    this.blocos = [];
  }
}

module.exports = { FilaDePcm };
