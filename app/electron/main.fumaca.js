const fs = require('fs');
const os = require('os');
const path = require('path');
const { app } = require('electron');

const ESPERA_ANTES_DA_CAPTURA = 8000;
const LIMITE_DO_TESTE = 45000;
const CODIGO_DE_FALHA_NA_PAGINA = 2;
const CODIGO_DE_TEMPO_ESGOTADO = 3;
const LEITURA_DA_PAGINA = 'JSON.stringify({title:document.title,url:location.href,text:document.body.innerText.slice(0,500),rootChildren:document.getElementById("root")?.children.length,api:typeof window.electronAPI})';

const emTesteDeFumaca = () => process.env.NOVA_SMOKE_TEST === '1';

function pastaDeRascunho() {
  return path.resolve(process.env.NOVA_SMOKE_DIR || path.join(os.tmpdir(), 'nova-mac-smoke'));
}

async function gravarResultado(conteudo, pasta) {
  const dados = await conteudo.executeJavaScript(LEITURA_DA_PAGINA);
  const imagem = await conteudo.capturePage();
  fs.writeFileSync(path.join(pasta, 'screen.png'), imagem.toPNG());
  fs.writeFileSync(path.join(pasta, 'result.json'), dados);
  console.info('[SMOKE-PASS]', dados);
  app.exit(0);
}

async function capturarAPagina(conteudo, pasta) {
  try {
    await gravarResultado(conteudo, pasta);
  } catch (erro) {
    console.error('[SMOKE-FAIL]', erro);
    app.exit(CODIGO_DE_FALHA_NA_PAGINA);
  }
}

function aoCriarConteudo(pasta, evento, conteudo) {
  if (conteudo.getType() !== 'window') return;
  conteudo.on('did-finish-load', () => setTimeout(() => capturarAPagina(conteudo, pasta), ESPERA_ANTES_DA_CAPTURA));
}

function prepararTesteDeFumaca() {
  if (!emTesteDeFumaca()) return;
  const pasta = pastaDeRascunho();
  fs.mkdirSync(pasta, { recursive: true });
  app.setPath('userData', pasta);
  app.setPath('documents', pasta);
  app.setPath('downloads', pasta);
  app.on('web-contents-created', (evento, conteudo) => aoCriarConteudo(pasta, evento, conteudo));
  setTimeout(() => app.exit(CODIGO_DE_TEMPO_ESGOTADO), LIMITE_DO_TESTE).unref();
}

module.exports = { prepararTesteDeFumaca };
