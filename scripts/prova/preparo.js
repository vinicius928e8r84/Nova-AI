'use strict';

const { executarOuFalhar } = require('./processo');
const { git, usarOsArquivos } = require('./arquivos-da-maquina');

const AMBIENTE_DO_NPM = { YOUTUBE_DL_SKIP_PYTHON_CHECK: '1', PUPPETEER_SKIP_DOWNLOAD: '1' };
const NODE_MINIMO_NO_MAC = 24;
const CAMINHO_DO_ELETRON = 'node_modules/electron';
const ANALISADOR_DAS_REGRAS = 'scripts/regras/analisador';

async function repararEletronNoMac(maquina, pasta) {
  const script = `ditto -x -k "$(ls -t "$HOME"/Library/Caches/electron/*/electron-v*-darwin-arm64.zip | head -1)" dist && printf 'Electron.app/Contents/MacOS/Electron' > path.txt`;
  await executarOuFalhar(maquina, ['sh', '-c', `rm -rf dist && mkdir dist && ${script}`], { cwd: maquina.caminho.join(pasta, CAMINHO_DO_ELETRON) });
}

async function garantirOEletron(maquina, app) {
  const arquivos = usarOsArquivos(maquina);
  const marca = maquina.caminho.join(app, CAMINHO_DO_ELETRON, 'path.txt');
  if (await arquivos.existe(marca)) return;
  await maquina.executar(['node', 'node_modules/electron/install.js'], { cwd: app });
  if (await arquivos.existe(marca)) return;
  if (maquina.nome !== 'mac') throw new Error('o Electron não terminou de instalar (falta node_modules/electron/path.txt)');
  await repararEletronNoMac(maquina, app);
}

async function tirarAQuarentena(maquina, pasta) {
  if (maquina.nome === 'mac') await maquina.executar(['xattr', '-dr', 'com.apple.quarantine', pasta]);
}

async function instalarDependencias(maquina, app) {
  await executarOuFalhar(maquina, ['npm', 'ci', '--no-audit', '--no-fund'], { cwd: app, env: AMBIENTE_DO_NPM, tempo: 1800000 });
  await garantirOEletron(maquina, app);
  await tirarAQuarentena(maquina, maquina.caminho.join(app, CAMINHO_DO_ELETRON));
}

async function instalarOAnalisador(maquina, pasta) {
  if (!await usarOsArquivos(maquina).existe(maquina.caminho.join(pasta, ANALISADOR_DAS_REGRAS, 'package-lock.json'))) return;
  await executarOuFalhar(maquina, ['npm', 'ci', '--no-audit', '--no-fund', '--ignore-scripts', '--prefix', ANALISADOR_DAS_REGRAS], { cwd: pasta, tempo: 600000 });
}

async function versaoDoNode(maquina) {
  const versao = (await executarOuFalhar(maquina, ['node', '-p', 'process.versions.node'])).saida.trim();
  if (maquina.nome === 'mac' && Number(versao.split('.')[0]) < NODE_MINIMO_NO_MAC) throw new Error(`o node da máquina é o ${versao}; o lote pede o ${NODE_MINIMO_NO_MAC} ou mais, o mesmo do CI`);
  return versao;
}

async function montarAMain(maquina, { url, raiz }) {
  const pasta = maquina.caminho.join(raiz, 'main');
  await executarOuFalhar(maquina, ['git', 'clone', '-q', url, pasta]);
  const commit = (await git(maquina, pasta, ['rev-parse', 'HEAD'])).saida.trim();
  const app = maquina.caminho.join(pasta, 'app');
  await instalarDependencias(maquina, app);
  await instalarOAnalisador(maquina, pasta);
  return { pasta, app, commit };
}

async function mesmaTravaDePacotes(maquina, main, head) {
  const resultado = await maquina.executar(['git', '-C', main.pasta, 'diff', '--quiet', main.commit, head, '--', 'app/package-lock.json']);
  return resultado.codigo === 0;
}

async function montarOHead(maquina, main, pr) {
  const pasta = maquina.caminho.join(maquina.caminho.dirname(main.pasta), `pr-${pr.numero}`);
  await git(maquina, main.pasta, ['fetch', '-q', 'origin', `pull/${pr.numero}/head`]);
  await git(maquina, main.pasta, ['worktree', 'add', '-q', '--detach', pasta, pr.head]);
  const achado = (await git(maquina, pasta, ['rev-parse', 'HEAD'])).saida.trim();
  if (achado !== pr.head) throw new Error(`o checkout deu ${achado}, não o head ${pr.head}`);
  return prepararOCheckout(maquina, main, pasta, achado);
}

async function prepararOCheckout(maquina, main, pasta, commit) {
  const app = maquina.caminho.join(pasta, 'app');
  if (await mesmaTravaDePacotes(maquina, main, commit)) await usarOsArquivos(maquina).ligar(maquina.caminho.join(main.app, 'node_modules'), maquina.caminho.join(app, 'node_modules'));
  else await instalarDependencias(maquina, app);
  await instalarOAnalisador(maquina, pasta);
  return { pasta, app, commit };
}

module.exports = { instalarDependencias, montarAMain, montarOHead, prepararOCheckout, versaoDoNode };
