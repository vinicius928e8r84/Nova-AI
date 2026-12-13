'use strict';

const fs = require('fs');
const path = require('path');
const { casaAlgum } = require('../regras/globs');

const RAIZ_DO_APP = path.join(__dirname, '..', '..', 'app');
const LISTA = require('./ferramentas-de-camera.json');

const PASTAS_QUE_NAO_VAO = new Set(['node_modules', 'release', 'resources', 'browsers']);
const EXTENSOES_COM_REQUIRE = new Set(['.js', '.cjs', '.mjs']);
const PEDIDO_RELATIVO = /require\(\s*(['"])(\.{1,2}\/[^'"]+)\1\s*\)/g;
const TAG_DE_SCRIPT_DA_CAMERA = /^[ \t]*<script src="\.\/cam-live[^"]*"[^>]*><\/script>\r?\n/gm;
const ABERTURA_DO_HEAD = /<head>/;
const SUFIXOS_DE_MODULO = ['', '.js', '.json', '/index.js'];

const normalizar = (caminho) => caminho.split(path.sep).join('/');
const ehExcluido = (relativo) => casaAlgum(LISTA.excluir, relativo);

function listarArquivos(raiz, atual = raiz) {
  return fs.readdirSync(atual, { withFileTypes: true }).flatMap((entrada) => {
    const caminho = path.join(atual, entrada.name);
    return entrada.isDirectory() ? listarArquivos(raiz, caminho) : [normalizar(path.relative(raiz, caminho))];
  });
}

function copiarSemAsPastasDeFora(origem, destino) {
  fs.cpSync(origem, destino, {
    recursive: true,
    filter: (arquivo) => !PASTAS_QUE_NAO_VAO.has(path.basename(arquivo)) || path.dirname(arquivo) !== origem,
  });
}

function podarPastasVazias(pasta) {
  fs.readdirSync(pasta, { withFileTypes: true }).filter((entrada) => entrada.isDirectory()).forEach((entrada) => {
    const caminho = path.join(pasta, entrada.name);
    podarPastasVazias(caminho);
    if (!fs.readdirSync(caminho).length) fs.rmdirSync(caminho);
  });
}

function pedidosRelativos(destino, relativo) {
  const texto = fs.readFileSync(path.join(destino, relativo), 'utf8');
  return [...texto.matchAll(PEDIDO_RELATIVO)].map((achado) => normalizar(path.posix.join(path.posix.dirname(relativo), achado[2])));
}

function alvosPedidos(destino, mantidos) {
  const lidos = mantidos.filter((relativo) => EXTENSOES_COM_REQUIRE.has(path.extname(relativo)));
  return new Set(lidos.flatMap((relativo) => pedidosRelativos(destino, relativo)));
}

function substitutoInerte(destino, removido) {
  const conteudo = removido.endsWith('.json') ? '{}\n' : fs.readFileSync(path.join(__dirname, 'modulo-inerte.js'));
  fs.mkdirSync(path.dirname(path.join(destino, removido)), { recursive: true });
  fs.writeFileSync(path.join(destino, removido), conteudo);
}

function colocarModulosInertes(destino, removidos, mantidos) {
  const alvos = alvosPedidos(destino, mantidos);
  const pedidos = removidos.filter((removido) => SUFIXOS_DE_MODULO.some((sufixo) => removido.endsWith(sufixo) && alvos.has(removido.slice(0, removido.length - sufixo.length))));
  pedidos.forEach((removido) => substitutoInerte(destino, removido));
  return pedidos;
}

function ajustarOIndexHtml(destino) {
  const caminho = path.join(destino, 'dist', 'index.html');
  const html = fs.readFileSync(caminho, 'utf8').replace(TAG_DE_SCRIPT_DA_CAMERA, '').replace(ABERTURA_DO_HEAD, '<head>\n  <script src="./guarda-de-release.js"></script>');
  fs.writeFileSync(caminho, html);
  const guarda = fs.readFileSync(path.join(__dirname, 'guarda-de-release.js'), 'utf8').replace("'__TEXTOS_DA_CAMERA__'", JSON.stringify(LISTA.textosQueNaoPodemAparecerNaTela));
  fs.writeFileSync(path.join(destino, 'dist', 'guarda-de-release.js'), guarda);
}

function ajustarOPacote(destino, versao) {
  const caminho = path.join(destino, 'package.json');
  const pacote = JSON.parse(fs.readFileSync(caminho, 'utf8'));
  delete pacote.scripts.postinstall;
  const ajustado = { ...pacote, main: 'electron/main-de-release.js', ...(versao ? { version: versao } : {}) };
  fs.writeFileSync(caminho, `${JSON.stringify(ajustado, null, 2)}\n`);
  fs.copyFileSync(path.join(__dirname, 'main-de-release.js'), path.join(destino, 'electron', 'main-de-release.js'));
  fs.writeFileSync(path.join(destino, 'electron', 'main-de-release.json'), `${JSON.stringify({ canaisProibidos: LISTA.canaisQueNaoPodemSerRegistrados }, null, 2)}\n`);
}

function montarPacote({ destino, origem = RAIZ_DO_APP, versao }) {
  if (!destino) throw new Error('Uso: node scripts/release/montar-pacote.js --saida <pasta> [--versao X.Y.Z]');
  fs.rmSync(destino, { recursive: true, force: true });
  copiarSemAsPastasDeFora(origem, destino);
  const todos = listarArquivos(destino);
  const removidos = todos.filter(ehExcluido);
  removidos.forEach((relativo) => fs.rmSync(path.join(destino, relativo)));
  podarPastasVazias(destino);
  const mantidos = todos.filter((relativo) => !ehExcluido(relativo));
  const inertes = colocarModulosInertes(destino, removidos, mantidos);
  ajustarOIndexHtml(destino);
  ajustarOPacote(destino, versao);
  return { removidos, inertes };
}

function lerOpcoes(argumentos) {
  const opcoes = {};
  for (let i = 0; i < argumentos.length; i += 2) opcoes[argumentos[i].replace(/^--/, '')] = argumentos[i + 1];
  return opcoes;
}

if (require.main === module) {
  try {
    const { saida, versao } = lerOpcoes(process.argv.slice(2));
    const { removidos, inertes } = montarPacote({ destino: saida, versao });
    console.log(`Pacote em ${saida}: ${removidos.length} arquivos das ferramentas de câmera ficaram de fora, ${inertes.length} foram trocados por módulo inerte`);
  } catch (erro) {
    console.error(erro.message);
    process.exit(1);
  }
}

module.exports = { montarPacote, listarArquivos, ehExcluido, LISTA, RAIZ_DO_APP };
