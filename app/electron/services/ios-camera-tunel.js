'use strict';

const TEMPO_PARA_CONFIRMAR_EM_MS = 8000;
const CONFIRMACAO_DO_SSH = 'remote forward success';

class AberturaDoRedirecionamento {
  constructor(camera, child, resolve, reject) {
    this.camera = camera; this.child = child; this.resolve = resolve; this.reject = reject;
    this.stderr = ''; this.settled = false;
  }
  observar() {
    const child = this.child;
    this.timer = setTimeout(() => this.recusar(new Error('O túnel USB não confirmou o encaminhamento.')), TEMPO_PARA_CONFIRMAR_EM_MS);
    child.stderr.on('data', (bytes) => this.receberErro(bytes));
    child.once('error', (erro) => this.aoFalhar(erro));
    child.once('exit', () => this.aoSair());
  }
  fechar() {
    if (this.camera.tunnelProcess === this.child) this.camera.tunnelProcess = null;
    try { this.child.kill(); } catch {}
  }
  recusar(erro) {
    if (this.settled) return;
    this.settled = true; this.fechar(); this.reject(erro);
  }
  receberErro(bytes) {
    this.stderr += bytes.toString();
    if (this.settled || !this.stderr.includes(CONFIRMACAO_DO_SSH)) return;
    this.settled = true; clearTimeout(this.timer); this.resolve(this.child);
  }
  aoFalhar(erro) {
    clearTimeout(this.timer);
    if (this.settled) this.camera.fail(erro.message);
    else this.recusar(erro);
  }
  aoSair() {
    clearTimeout(this.timer);
    if (this.child.novaAbort) return;
    if (this.settled) this.camera.fail('Túnel USB encerrado');
    else this.recusar(new Error(this.stderr || 'Túnel USB encerrado'));
  }
}

module.exports = { AberturaDoRedirecionamento };
