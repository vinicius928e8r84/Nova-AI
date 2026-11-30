const fs = require('fs');
const http = require('http');
const path = require('path');
const { estado } = require('./main.estado');

const PASTA_DO_DIST = path.join(__dirname, '../dist');
const ENDERECO_LOCAL = '127.0.0.1';
const TIPO_SEM_EXTENSAO_CONHECIDA = 'application/octet-stream';
const PERMISSOES_LIBERADAS = ['media', 'camera', 'microphone', 'videoCapture', 'audioCapture', 'desktopCapture'];
const AGENTE_DE_USUARIO = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:115.0) Gecko/20100101 Firefox/115.0';
const ENDERECOS_DO_GOOGLE_E_DO_YOUTUBE = ['*://*.google.com/*', '*://*.youtube.com/*'];
const DICAS_DE_CLIENTE = ['sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform'];
const POLITICA_DE_CONTEUDO = "default-src * 'unsafe-inline' 'unsafe-eval' data: blob:; " +
  'connect-src * ws: wss: data: blob:; ' +
  'media-src * data: blob:; ' +
  'frame-src *; ' +
  'img-src * data: blob:; ' +
  "script-src * 'unsafe-inline' 'unsafe-eval'; " +
  "style-src * 'unsafe-inline'; " +
  'font-src * data:;';

const TIPOS_DE_ARQUIVO = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};

let porta = process.env.NOVA_TEST_PORT || 45678;

const emTesteDeFumaca = () => process.env.NOVA_SMOKE_TEST === '1';

function responderComErro(resposta, status, texto) {
  resposta.writeHead(status);
  resposta.end(texto);
}

function responderComConteudo(resposta, tipo, conteudo) {
  resposta.writeHead(200, { 'Content-Type': tipo });
  resposta.end(conteudo, 'utf-8');
}

function responderComIndice(resposta) {
  fs.readFile(path.join(PASTA_DO_DIST, 'index.html'), (erro, indice) => {
    if (erro) responderComErro(resposta, 500, 'Server Error');
    else responderComConteudo(resposta, 'text/html', indice);
  });
}

function aoLerArquivo(resposta, tipo) {
  return (erro, conteudo) => {
    if (!erro) responderComConteudo(resposta, tipo, conteudo);
    else if (erro.code === 'ENOENT') responderComIndice(resposta);
    else responderComErro(resposta, 500, `Server Error: ${erro.code}`);
  };
}

function atenderPedido(pedido, resposta) {
  const arquivo = path.join(PASTA_DO_DIST, pedido.url === '/' ? 'index.html' : pedido.url);
  if (!arquivo.startsWith(PASTA_DO_DIST)) return responderComErro(resposta, 403, 'Forbidden');
  const tipo = TIPOS_DE_ARQUIVO[path.extname(arquivo).toLowerCase()] || TIPO_SEM_EXTENSAO_CONHECIDA;
  return fs.readFile(arquivo, aoLerArquivo(resposta, tipo));
}

function aoFalharOServidor(erro, rejeitar) {
  if (erro.code !== 'EADDRINUSE') return rejeitar(erro);
  porta++;
  return estado.servidor.listen(porta, ENDERECO_LOCAL);
}

function iniciarServidorDeProducao() {
  return new Promise((resolver, rejeitar) => {
    estado.servidor = http.createServer(atenderPedido);
    estado.servidor.listen(porta, ENDERECO_LOCAL, () => {
      console.info(`Production server running at http://localhost:${porta}`);
      resolver(porta);
    });
    estado.servidor.on('error', (erro) => aoFalharOServidor(erro, rejeitar));
  });
}

function responderAoPedidoDePermissao(webContents, permissao, retorno) {
  if (emTesteDeFumaca()) return retorno(false);
  return retorno(PERMISSOES_LIBERADAS.includes(permissao));
}

function responderChecagemDePermissao(webContents, permissao) {
  if (emTesteDeFumaca()) return false;
  return PERMISSOES_LIBERADAS.includes(permissao);
}

function trocarAgenteDeUsuario(detalhes, retorno) {
  detalhes.requestHeaders['User-Agent'] = AGENTE_DE_USUARIO;
  for (const dica of DICAS_DE_CLIENTE) delete detalhes.requestHeaders[dica];
  retorno({ cancel: false, requestHeaders: detalhes.requestHeaders });
}

function configurarPermissoes(session) {
  session.defaultSession.setPermissionRequestHandler(responderAoPedidoDePermissao);
  session.defaultSession.setPermissionCheckHandler(responderChecagemDePermissao);
  const sessoes = [
    session.defaultSession,
    session.fromPartition('persist:gemini_session'),
    session.fromPartition('persist:nova_global_brain'),
  ];
  sessoes.forEach((sessao) => {
    sessao.webRequest.onBeforeSendHeaders({ urls: ENDERECOS_DO_GOOGLE_E_DO_YOUTUBE }, trocarAgenteDeUsuario);
  });
}

function abrirAPoliticaDeConteudo(detalhes, retorno) {
  retorno({
    responseHeaders: {
      ...detalhes.responseHeaders,
      'Content-Security-Policy': [POLITICA_DE_CONTEUDO],
    },
  });
}

function tirarAPoliticaDeConteudo(detalhes, retorno) {
  const responseHeaders = { ...detalhes.responseHeaders };
  delete responseHeaders['Content-Security-Policy'];
  delete responseHeaders['content-security-policy'];
  retorno({ responseHeaders });
}

function configurarCabecalhosDeResposta(session) {
  session.defaultSession.webRequest.onHeadersReceived(abrirAPoliticaDeConteudo);
  session.defaultSession.webRequest.onHeadersReceived({ urls: ['file://*'] }, tirarAPoliticaDeConteudo);
}

module.exports = { iniciarServidorDeProducao, configurarPermissoes, configurarCabecalhosDeResposta };
