'use strict';

const PICO_DO_SILENCIO = 8;
const MAIOR_AMOSTRA = 32767;
const MENOR_AMOSTRA = -32768;
const RAMPA_EM_SEGUNDOS = 0.05;
const GANHO_DO_RUIDO_ROSA = 0.00285;
const OSCILACAO_LENTA_EM_HZ = 0.13;
const OSCILACAO_LENTA_PROFUNDIDADE = 0.18;

function sorteador(semente) {
  let estado = semente >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

class RuidoRosa {
  constructor(semente) {
    this.sortear = sorteador(semente);
    this.b0 = 0; this.b1 = 0; this.b2 = 0;
  }
  proximo() {
    const branco = this.sortear();
    this.b0 = 0.99765 * this.b0 + branco * 0.099046;
    this.b1 = 0.963 * this.b1 + branco * 0.2965164;
    this.b2 = 0.57 * this.b2 + branco * 1.0526913;
    return (this.b0 + this.b1 + this.b2 + branco * 0.1848) * GANHO_DO_RUIDO_ROSA;
  }
}

function blocoSemSom(bytes) {
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    if (Math.abs(bytes.readInt16LE(i)) > PICO_DO_SILENCIO) return false;
  }
  return true;
}

function limitar(valor) {
  return Math.max(MENOR_AMOSTRA, Math.min(MAIOR_AMOSTRA, Math.round(valor)));
}

class AmbienteDaFonte {
  constructor({ taxa = 48000, semente = 1 } = {}) {
    this.taxa = taxa;
    this.ruido = new RuidoRosa(semente);
    this.passoDoGanho = 1 / (RAMPA_EM_SEGUNDOS * taxa);
    this.ganho = 0;
    this.posicao = 0;
  }
  get audivel() { return this.ganho > 0; }
  nivelDaSala() {
    const fase = 2 * Math.PI * OSCILACAO_LENTA_EM_HZ * (this.posicao / this.taxa);
    return 1 + OSCILACAO_LENTA_PROFUNDIDADE * Math.sin(fase);
  }
  aproximarDoAlvo(alvo) {
    const distancia = alvo - this.ganho;
    this.ganho += Math.sign(distancia) * Math.min(Math.abs(distancia), this.passoDoGanho);
  }
  amostra(original, alvo) {
    this.aproximarDoAlvo(alvo);
    this.posicao++;
    if (this.ganho === 0) return original;
    return limitar(original + this.ruido.proximo() * this.nivelDaSala() * this.ganho * MAIOR_AMOSTRA);
  }
  preencher(bytes) {
    const alvo = blocoSemSom(bytes) ? 1 : 0;
    const saida = Buffer.from(bytes);
    for (let i = 0; i + 1 < saida.length; i += 2) saida.writeInt16LE(this.amostra(saida.readInt16LE(i), alvo), i);
    return saida;
  }
}

module.exports = { AmbienteDaFonte, blocoSemSom, PICO_DO_SILENCIO };
