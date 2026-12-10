'use strict';
const http = require('http');
const crypto = require('crypto');
const { ehBytes, quadroJpeg } = require('./cam-live-iphone-quadro');
const { FilaDePcm } = require('./cam-live-iphone-pcm-fila');

const MEDIA_TOKEN = /^[0-9a-f]{32}$/;
const UNAVAILABLE = 'Indisponível';
const MAIOR_SEQUENCIA = 0xffffffffffffffffn;
const MAIOR_FILA_DE_AUDIO = 12;
const MAIOR_LOTE_DE_AUDIO = 8;
const IDADE_MAXIMA_DO_PACOTE = 200;
const MENOR_LADO_DA_PROPORCAO = 120;
const MAIOR_LADO_DA_PROPORCAO = 4096;
const VALIDADE_DA_PROPORCAO_MS = 3000;

function responder(res, status, data, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(data) });
  res.end(data);
}

function atenderQuadro(media, res) {
  const frame = media.quadroParaEntregar();
  return frame ? responder(res, 200, frame, 'image/jpeg') : responder(res, 503, UNAVAILABLE);
}

function sequenciaValida(texto) {
  if (!/^\d{1,20}$/.test(texto)) return false;
  return BigInt(texto) <= MAIOR_SEQUENCIA;
}

function atenderAudio(media, url, res) {
  const text = url.searchParams.get('after') || '0';
  if (!sequenciaValida(text)) return responder(res, 400, 'Sequência inválida');
  const batch = media.batch(BigInt(text));
  return batch ? responder(res, 200, batch, 'application/octet-stream') : responder(res, 503, UNAVAILABLE);
}

function atenderPcm(media, url, res) {
  const text = url.searchParams.get('after') || '0';
  if (!sequenciaValida(text)) return responder(res, 400, 'Sequência inválida');
  const batch = media.pcmBatch(BigInt(text));
  return batch ? responder(res, 200, batch, 'application/octet-stream') : responder(res, 503, UNAVAILABLE);
}

const ladoDaProporcaoValido = (lado) => lado >= MENOR_LADO_DA_PROPORCAO && lado <= MAIOR_LADO_DA_PROPORCAO;
const razaoDaProporcaoValida = (razao) => razao >= 1 / 3 && razao <= 3;

function proporcaoPlausivel({ w, h }) {
  return [w, h].every(ladoDaProporcaoValido) && razaoDaProporcaoValida(w / h);
}

function proporcaoDoTexto(texto) {
  const partes = /^(\d{2,4})x(\d{2,4})$/.exec(String(texto || ''));
  if (!partes) return null;
  const proporcao = { w: Number(partes[1]), h: Number(partes[2]) };
  return proporcaoPlausivel(proporcao) ? proporcao : null;
}

function lerUrl(req) {
  try { return new URL(req.url, 'http://127.0.0.1'); } catch (_) { return null; }
}

function atenderPedido(media, req, res) {
  if (req.method !== 'GET') return responder(res, 405, 'Método não permitido');
  const url = lerUrl(req);
  if (!url) return responder(res, 400, 'URL inválida');
  if (url.pathname === media.framePath) {
    media.registrarProporcao(url.searchParams.get('proporcao'));
    return atenderQuadro(media, res);
  }
  if (url.pathname === media.audioPath) return atenderAudio(media, url, res);
  if (url.pathname === media.pcmPath) return atenderPcm(media, url, res);
  return responder(res, 404, 'Não encontrado');
}

function registroDeAudio(pacote) {
  const header = Buffer.alloc(10);
  header.writeBigUInt64BE(pacote.sequence);
  header.writeUInt16BE(pacote.data.length, 8);
  return Buffer.concat([header, pacote.data]);
}

function pacoteInvalido() {
  return { ok: false, error: 'Pacote AAC inválido.' };
}

function encerrarServidor(server) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 1000);
    server.close(() => { clearTimeout(timer); resolve(); });
    if (server.closeAllConnections) server.closeAllConnections();
  });
}

class UsbMedia {
  constructor({ now = Date.now, idleFrame = null, token = crypto.randomBytes(16).toString('hex') } = {}) {
    if (!MEDIA_TOKEN.test(String(token))) throw new Error('Token de mídia inválido.');
    this.token = String(token);
    this.now = now; this.idleFrame = idleFrame; this.latestFrame = null; this.frameAt = 0; this.audioAt = 0; this.sequence = 0n; this.audio = []; this.filaDePcm = new FilaDePcm(now); this.server = null; this.seguraOUltimo = false; this.proporcaoPedida = null; this.proporcaoEm = 0;
  }
  get framePath() { return `/s/${this.token}/frame.jpg`; }
  get audioPath() { return `/s/${this.token}/audio`; }
  get pcmPath() { return `/s/${this.token}/pcm`; }
  frame(data) {
    const quadro = quadroJpeg(data);
    if (!quadro.ok) return quadro;
    this.latestFrame = Buffer.from(quadro.bytes); this.frameAt = this.now();
    const proporcao = this.proporcaoAtual();
    return proporcao ? { ok: true, proporcao } : { ok: true };
  }
  registrarProporcao(texto) {
    const proporcao = proporcaoDoTexto(texto);
    if (proporcao) { this.proporcaoPedida = proporcao; this.proporcaoEm = this.now(); }
  }
  proporcaoAtual() {
    if (!this.proporcaoPedida || this.now() - this.proporcaoEm > VALIDADE_DA_PROPORCAO_MS) return null;
    return { ...this.proporcaoPedida };
  }
  audioPacket(data) {
    if (!ehBytes(data)) return pacoteInvalido();
    const b = Buffer.from(data);
    if (b.length < 1 || b.length > 8192) return pacoteInvalido();
    this.audioAt = this.now(); this.sequence++; this.audio.push({ sequence: this.sequence, data: Buffer.from(b), at: this.audioAt });
    if (this.audio.length > MAIOR_FILA_DE_AUDIO) this.audio.splice(0, this.audio.length - MAIOR_FILA_DE_AUDIO);
    return { ok: true };
  }
  pcmBlock(data) {
    if (!ehBytes(data)) return { ok: false, error: 'PCM inválido.' };
    this.filaDePcm.guardar(Buffer.from(data));
    return { ok: true };
  }
  pcmBatch(after) {
    const records = this.filaDePcm.lote(after);
    return records && Buffer.concat([Buffer.from('OBP1'), ...records.map(registroDeAudio)]);
  }
  segurarUltimoQuadro(segurar) { this.seguraOUltimo = !!segurar; }
  quadroParaEntregar() {
    if (this.freshFrame()) return this.latestFrame;
    if (this.seguraOUltimo && this.latestFrame) return this.latestFrame;
    return this.idleFrame;
  }
  freshFrame(maxAge = 1000) { return !!this.latestFrame && this.now() - this.frameAt <= maxAge; }
  freshAudio(maxAge = 1000) { return this.audio.length > 0 && this.now() - this.audioAt <= maxAge; }
  batch(after) {
    if (!this.freshAudio()) return null;
    const records = this.audio.filter((p) => p.sequence > after && this.now() - p.at <= IDADE_MAXIMA_DO_PACOTE).slice(-MAIOR_LOTE_DE_AUDIO);
    return Buffer.concat([Buffer.from('OBA1'), ...records.map(registroDeAudio)]);
  }
  async listen() {
    if (this.server) throw new Error('Servidor de mídia já iniciado.');
    this.server = http.createServer((req, res) => atenderPedido(this, req, res));
    this.server.requestTimeout = 3000; this.server.headersTimeout = 3000; this.server.keepAliveTimeout = 1000;
    await new Promise((resolve, reject) => { this.server.once('error', reject); this.server.listen(0, '127.0.0.1', resolve); });
    return this.server.address().port;
  }
  clearSource() { this.latestFrame = null; this.audio = []; this.filaDePcm.limpar(); this.proporcaoPedida = null; }
  async close() {
    const server = this.server; this.server = null;
    this.clearSource();
    if (!server) return;
    await encerrarServidor(server);
  }
}

module.exports = { UsbMedia };
