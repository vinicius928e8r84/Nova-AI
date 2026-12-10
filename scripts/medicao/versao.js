'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const GIGA = 1024 ** 3;
const ESPACO_NECESSARIO = 2.5 * GIGA;
const TEMPO_DO_NPM = 1800000;
const SAIDA_MAXIMA = 64 * 1024 * 1024;
const AMBIENTE_DO_NPM = { YOUTUBE_DL_SKIP_PYTHON_CHECK: '1', PUPPETEER_SKIP_DOWNLOAD: '1', ELECTRON_SKIP_BINARY_DOWNLOAD: '1' };

class NaoDeu extends Error {}

const gigas = bytes => (bytes / GIGA).toFixed(1).replace('.', ',');

function espacoLivre(pasta, statfs) {
  const { bavail, bsize } = statfs(pasta);
  return bavail * bsize;
}

function cacheDoNpm(plataforma, casa) {
  return plataforma === 'win32' ? path.win32.join(casa, 'AppData', 'Local', 'npm-cache') : path.posix.join(casa, '.npm');
}

function comandoDoNpm(plataforma, node) {
  if (plataforma !== 'win32') return ['npm'];
  return [node, path.win32.join(path.win32.dirname(node), 'node_modules', 'npm', 'bin', 'npm-cli.js')];
}

function versaoDoEletronPedida(app) {
  const pacote = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8'));
  return (pacote.devDependencies || {}).electron || (pacote.dependencies || {}).electron || null;
}

function criarVersoes({ raiz, executar = spawnSync, statfs = fs.statfsSync, plataforma = process.platform, casa = os.userInfo().homedir, node = process.execPath, temporaria = os.tmpdir() } = {}) {
  function rodar([programa, ...argumentos], opcoes = {}) {
    const resposta = executar(programa, argumentos, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: SAIDA_MAXIMA, windowsHide: true, ...opcoes });
    if (!resposta.error && resposta.status === 0) return String(resposta.stdout || '').trim();
    const motivo = resposta.error ? resposta.error.message : String(resposta.stderr || '').trim().slice(-1500);
    throw new Error(`${[programa, ...argumentos].join(' ')} saiu com ${resposta.status}: ${motivo}`);
  }

  const git = argumentos => rodar(['git', '-C', raiz, ...argumentos]);

  function commitDe(ref) {
    try {
      return git(['rev-parse', '--verify', `${ref}^{commit}`]);
    } catch (erro) {
      throw new NaoDeu(`o commit ${ref} não existe neste clone`);
    }
  }

  function conferirOEspaco() {
    const livre = espacoLivre(temporaria, statfs);
    if (livre < ESPACO_NECESSARIO) throw new NaoDeu(`espaço livre em ${temporaria}: ${gigas(livre)} GB; montar outra versão do app pede ${gigas(ESPACO_NECESSARIO)} GB`);
  }

  function desmontar(pasta) {
    try { git(['worktree', 'remove', '--force', pasta]); } catch (erro) { process.stderr.write(`${erro.message}\n`); }
    fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 5 });
    git(['worktree', 'prune']);
    if (fs.existsSync(pasta)) throw new NaoDeu(`a pasta ${pasta} não foi apagada; apague à mão para liberar o disco`);
  }

  function instalar(app) {
    const ambiente = { ...process.env, ...AMBIENTE_DO_NPM, npm_config_cache: cacheDoNpm(plataforma, casa) };
    rodar([...comandoDoNpm(plataforma, node), 'ci', '--no-audit', '--no-fund'], { cwd: app, env: ambiente, timeout: TEMPO_DO_NPM });
  }

  function montar(ref, { appAtual }) {
    const commit = commitDe(ref);
    const pasta = path.join(temporaria, `nova-medicao-${commit.slice(0, 12)}`);
    const app = path.join(pasta, 'app');
    if (fs.existsSync(pasta)) desmontar(pasta);
    conferirOEspaco();
    git(['worktree', 'add', '--detach', pasta, commit]);
    try {
      const pedida = versaoDoEletronPedida(app);
      const atual = versaoDoEletronPedida(appAtual);
      if (pedida !== atual) throw new NaoDeu(`o commit ${ref} pede o Electron ${pedida} e o app de agora tem o ${atual}`);
      instalar(app);
    } catch (erro) {
      desmontar(pasta);
      throw erro;
    }
    return { ref, commit, pasta, app };
  }

  return { commitDe, montar, desmontar };
}

module.exports = { criarVersoes, cacheDoNpm, comandoDoNpm, NaoDeu, ESPACO_NECESSARIO };
