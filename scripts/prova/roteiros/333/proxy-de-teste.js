'use strict';

const http = require('http');
const https = require('https');
const net = require('net');

const HOST = '127.0.0.1';
const ALVO_DA_CHECAGEM = 'clients3.google.com';

function escutar(servidor) {
  return new Promise((resolve) => servidor.listen(0, HOST, () => resolve(servidor.address().port)));
}

function credencialDe(cabecalho) {
  const [tipo, valor] = String(cabecalho || '').split(' ');
  if (tipo !== 'Basic' || !valor) return null;
  return Buffer.from(valor, 'base64').toString('utf8');
}

function respostaHttp(status, extra, corpo = '') {
  const cabecalhos = [`HTTP/1.1 ${status}`, ...extra, `Content-Length: ${Buffer.byteLength(corpo)}`, 'Connection: close'];
  return `${cabecalhos.join('\r\n')}\r\n\r\n${corpo}`;
}

const PEDE_CREDENCIAL = respostaHttp('407 Proxy Authentication Required', ['Proxy-Authenticate: Basic realm="prova"']);

class Bancada {
  constructor(certificado) {
    this.certificado = certificado;
    this.pedidos = [];
    this.servidores = [];
    this.soquetes = new Set();
    this.destinosDaChecagem = new Map();
  }

  vigiar(servidor) {
    this.servidores.push(servidor);
    servidor.on('connection', (soquete) => {
      this.soquetes.add(soquete);
      soquete.on('close', () => this.soquetes.delete(soquete));
    });
    return servidor;
  }

  anotar(proxy, pedido, credencial) {
    this.pedidos.push({ proxy, pedido, credencial });
  }

  retirarPedidos() {
    const feitos = this.pedidos.map(pedido => JSON.stringify(pedido)).sort();
    this.pedidos = [];
    return feitos.map(texto => JSON.parse(texto));
  }

  async destinoDaChecagem(status) {
    if (!this.destinosDaChecagem.has(status)) {
      const servidor = this.vigiar(https.createServer(this.certificado, (req, res) => res.writeHead(status).end()));
      this.destinosDaChecagem.set(status, escutar(servidor));
    }
    return this.destinosDaChecagem.get(status);
  }

  async abrirTunel(soquete, comportamento, inicio) {
    soquete.pause();
    const porta = await this.destinoDaChecagem(comportamento.checagem);
    const destino = net.connect(porta, HOST, () => {
      if (inicio && inicio.length) destino.write(inicio);
      soquete.pipe(destino).pipe(soquete);
    });
    destino.on('error', () => soquete.destroy());
    soquete.on('error', () => destino.destroy());
  }

  servidorDoGeo(nome, comportamento) {
    return this.vigiar(http.createServer((req, res) => {
      this.anotar(nome, `${req.method} ${req.headers.host}${req.url}`, null);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(comportamento.geo);
    }));
  }

  credencialRecusada(comportamento, credencial, soquete) {
    if (!comportamento.exige || credencial === comportamento.exige) return false;
    soquete.end(PEDE_CREDENCIAL);
    return true;
  }

  async proxyHttp(nome, comportamento) {
    const servidor = this.vigiar(http.createServer());
    servidor.on('connect', (req, soquete, inicio) => {
      soquete.on('error', () => soquete.destroy());
      const credencial = credencialDe(req.headers['proxy-authorization']);
      this.anotar(nome, `CONNECT ${req.url}`, credencial);
      if (comportamento.mudo || this.credencialRecusada(comportamento, credencial, soquete)) return;
      if (comportamento.recusaOTunel || !req.url.startsWith(`${ALVO_DA_CHECAGEM}:`)) return soquete.end(respostaHttp('403 Forbidden', []));
      soquete.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      this.abrirTunel(soquete, comportamento, inicio);
    });
    servidor.on('request', (req, res) => {
      const credencial = credencialDe(req.headers['proxy-authorization']);
      this.anotar(nome, `${req.method} ${req.url}`, credencial);
      if (comportamento.mudo || this.credencialRecusada(comportamento, credencial, req.socket)) return;
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(comportamento.geo);
    });
    return escutar(servidor);
  }

  async proxySocks(nome, comportamento) {
    const geo = this.servidorDoGeo(nome, comportamento);
    const servidor = this.vigiar(net.createServer((soquete) => {
      soquete.on('error', () => {});
      soquete.once('data', () => {
        soquete.write(Buffer.from([5, 0]));
        soquete.once('data', (pedido) => this.atenderSocks({ nome, comportamento, geo }, soquete, pedido));
      });
    }));
    return escutar(servidor);
  }

  atenderSocks({ nome, comportamento, geo }, soquete, pedido) {
    const tamanho = pedido[4];
    const alvo = pedido.subarray(5, 5 + tamanho).toString('utf8');
    const porta = pedido.readUInt16BE(5 + tamanho);
    this.anotar(nome, `SOCKS ${alvo}:${porta}`, null);
    soquete.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]));
    if (porta === 443) return this.abrirTunel(soquete, comportamento);
    geo.emit('connection', soquete);
  }

  async portaSemNinguem() {
    const servidor = net.createServer();
    const porta = await escutar(servidor);
    await new Promise((resolve) => servidor.close(resolve));
    return porta;
  }

  async subir(comportamentos) {
    const portas = {};
    for (const [nome, comportamento] of Object.entries(comportamentos)) {
      if (comportamento.semNinguem) portas[nome] = await this.portaSemNinguem();
      else if (comportamento.socks) portas[nome] = await this.proxySocks(nome, comportamento);
      else portas[nome] = await this.proxyHttp(nome, comportamento);
    }
    return portas;
  }

  fechar() {
    for (const soquete of this.soquetes) soquete.destroy();
    for (const servidor of this.servidores) servidor.close();
  }
}

module.exports = { Bancada, ALVO_DA_CHECAGEM };
