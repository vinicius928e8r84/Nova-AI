'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const LARGURA_DO_COMPUTADOR = 1280;
const LARGURA_DO_CELULAR = 400;
const ESPERA_DA_TELA_EM_MS = 2500;

function achar(raiz) {
  const sobAMao = process.env.NOVA_NAVEGADOR;
  if (sobAMao) return { executablePath: sobAMao };
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  const baixados = fs.existsSync(cache) ? fs.readdirSync(cache).filter((nome) => /^chromium-\d+$/.test(nome)) : [];
  const executavel = baixados.map((nome) => path.join(cache, nome, 'chrome-linux64', 'chrome')).find((arquivo) => fs.existsSync(arquivo));
  return executavel ? { executablePath: executavel } : { channel: 'chrome' };
}

function servir(raiz) {
  const servidor = http.createServer((pedido, resposta) => {
    const caminho = decodeURIComponent(pedido.url.split('?')[0]);
    const arquivo = path.join(raiz, caminho === '/' ? 'index.html' : caminho);
    const dentro = arquivo.startsWith(raiz) && fs.existsSync(arquivo) && fs.statSync(arquivo).isFile();
    if (!dentro) { resposta.statusCode = 404; resposta.end(); return; }
    resposta.setHeader('content-type', TIPOS[path.extname(arquivo)] || 'application/octet-stream');
    fs.createReadStream(arquivo).pipe(resposta);
  });
  return new Promise((resolver) => servidor.listen(0, '127.0.0.1', () => resolver(servidor)));
}

async function lerATela(navegador, endereco, largura, abrir) {
  const pagina = await navegador.newPage({ viewport: { width: largura, height: 900 } });
  const erros = [];
  pagina.on('pageerror', (erro) => erros.push(erro.message));
  await pagina.goto(endereco);
  await pagina.waitForTimeout(ESPERA_DA_TELA_EM_MS);
  if (abrir) {
    await pagina.locator(abrir).first().click();
    await pagina.waitForTimeout(1200);
  }
  const texto = await pagina.evaluate(() => document.body.innerText);
  const entradas = await pagina.evaluate(() => [...document.querySelectorAll('button.entrada')].map((botao) => botao.textContent));
  await pagina.close();
  return { texto, entradas, erros };
}

async function lerAsTelasDoPacote(pacote) {
  const { chromium } = require(path.join(__dirname, '..', '..', 'app', 'node_modules', 'playwright'));
  const servidor = await servir(path.join(path.resolve(pacote), 'dist'));
  const navegador = await chromium.launch(achar());
  try {
    const endereco = `http://127.0.0.1:${servidor.address().port}/`;
    return {
      computador: await lerATela(navegador, endereco, LARGURA_DO_COMPUTADOR, null),
      'criar-video': await lerATela(navegador, endereco, LARGURA_DO_COMPUTADOR, 'button.entrada'),
      ajustes: await lerATela(navegador, endereco, LARGURA_DO_COMPUTADOR, 'button.ajustes'),
      celular: await lerATela(navegador, endereco, LARGURA_DO_CELULAR, null),
    };
  } finally {
    await navegador.close();
    servidor.close();
  }
}

module.exports = { lerAsTelasDoPacote };
