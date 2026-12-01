'use strict';

const http = require('http');
const https = require('https');
const net = require('net');

const VERSAO_DO_SOCKS = 5;
const METODO_SEM_SENHA = 0;
const METODO_COM_SENHA = 2;
const NENHUM_METODO = 255;
const TIPO_IPV4 = 1;
const CODIGO_PROIBIDO = 2;
const respostaDoSocks = codigo => Buffer.from([VERSAO_DO_SOCKS, codigo, 0, TIPO_IPV4, 0, 0, 0, 0, 0, 0]);
const IPS = { socks: '198.51.100.51', socksSemSenha: '198.51.100.52', http: '198.51.100.53', direto: '203.0.113.54' };
const RECUSA_DO_PROXY_HTTP = 'HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="prova"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n';

function leitorDeBlocos(soquete) {
  const fila = [];
  const esperando = [];
  const aoReceber = bloco => {
    const quem = esperando.shift();
    if (quem) quem(bloco);
    else fila.push(bloco);
  };
  soquete.on('data', aoReceber);
  const proximo = () => (fila.length ? Promise.resolve(fila.shift()) : new Promise(pronto => esperando.push(pronto)));
  const soltar = () => soquete.off('data', aoReceber);
  return { proximo, soltar };
}

function lerDestinoDoSocks(dados) {
  if (dados[3] === TIPO_IPV4) return `${[...dados.subarray(4, 8)].join('.')}:${dados.readUInt16BE(8)}`;
  const tamanho = dados[4];
  return `${dados.subarray(5, 5 + tamanho).toString()}:${dados.readUInt16BE(5 + tamanho)}`;
}

function lerCredenciais(dados) {
  const fimDoUsuario = 2 + dados[1];
  const tamanhoDaSenha = dados[fimDoUsuario];
  return { usuario: dados.subarray(2, fimDoUsuario).toString(), senha: dados.subarray(fimDoUsuario + 1, fimDoUsuario + 1 + tamanhoDaSenha).toString() };
}

function encaminhar(soquete, porta, primeiraResposta) {
  const saida = net.connect(porta, '127.0.0.1');
  saida.on('error', () => soquete.destroy());
  soquete.on('error', () => saida.destroy());
  soquete.on('close', () => saida.destroy());
  saida.once('connect', () => {
    soquete.write(primeiraResposta);
    soquete.pipe(saida);
    saida.pipe(soquete);
  });
}

async function autenticar(leitor, soquete, opcoes, registro) {
  const credenciais = lerCredenciais(await leitor.proximo());
  const certas = credenciais.usuario === opcoes.usuario && credenciais.senha === opcoes.senha;
  registro.push({ servidor: opcoes.nome, evento: certas ? 'senha aceita' : 'senha recusada' });
  soquete.write(Buffer.from([1, certas ? 0 : 1]));
  if (!certas) soquete.end();
  return certas;
}

async function negociarMetodo(leitor, soquete, opcoes, registro) {
  const saudacao = await leitor.proximo();
  const metodo = opcoes.senha ? METODO_COM_SENHA : METODO_SEM_SENHA;
  if (!saudacao.subarray(2, 2 + saudacao[1]).includes(metodo)) {
    registro.push({ servidor: opcoes.nome, evento: 'sem método em comum' });
    soquete.end(Buffer.from([VERSAO_DO_SOCKS, NENHUM_METODO]));
    return false;
  }
  soquete.write(Buffer.from([VERSAO_DO_SOCKS, metodo]));
  return opcoes.senha ? autenticar(leitor, soquete, opcoes, registro) : true;
}

async function atenderNoSocks(soquete, opcoes, registro) {
  soquete.on('error', () => soquete.destroy());
  const leitor = leitorDeBlocos(soquete);
  if (!(await negociarMetodo(leitor, soquete, opcoes, registro))) return;
  const destino = lerDestinoDoSocks(await leitor.proximo());
  leitor.soltar();
  const porta = opcoes.destinos.get(destino);
  registro.push({ servidor: opcoes.nome, evento: porta ? 'destino aceito' : 'destino recusado', destino });
  if (!porta) return soquete.end(respostaDoSocks(CODIGO_PROIBIDO));
  return encaminhar(soquete, porta, respostaDoSocks(0));
}

function escutar(servidor) {
  return new Promise(pronto => servidor.listen(0, '127.0.0.1', () => pronto({
    porta: servidor.address().port,
    fechar: () => new Promise(feito => {
      servidor.close(feito);
      if (servidor.closeAllConnections) servidor.closeAllConnections();
    }),
  })));
}

function abrirSocks5(opcoes, registro) {
  const servidor = net.createServer(soquete => atenderNoSocks(soquete, opcoes, registro).catch(() => soquete.destroy()));
  return escutar(servidor);
}

function abrirProxyHttp(opcoes, registro) {
  const servidor = http.createServer((pedido, resposta) => resposta.writeHead(405).end());
  servidor.on('connect', (pedido, soquete) => {
    soquete.on('error', () => soquete.destroy());
    const aceita = pedido.headers['proxy-authorization'] === opcoes.credencial;
    const porta = opcoes.destinos.get(pedido.url);
    registro.push({ servidor: opcoes.nome, evento: aceita ? 'connect com a credencial' : 'connect sem a credencial', destino: pedido.url });
    if (!aceita) return soquete.end(RECUSA_DO_PROXY_HTTP);
    if (!porta) return soquete.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
    return encaminhar(soquete, porta, 'HTTP/1.1 200 Connection Established\r\n\r\n');
  });
  return escutar(servidor);
}

function abrirSite(ip, certificado) {
  const servidor = https.createServer({ key: certificado.private, cert: certificado.cert }, (pedido, resposta) => {
    resposta.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    resposta.end(JSON.stringify({ ip }));
  });
  return escutar(servidor);
}

module.exports = { abrirSocks5, abrirProxyHttp, abrirSite, IPS };
