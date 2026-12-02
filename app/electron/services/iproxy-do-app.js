'use strict';

function matarArvoreNoWindows(pid) {
  require('./nova-shutdown').windowsKillTree(pid);
}

function criarIproxyDoApp({ plataforma = process.platform, matarArvore = matarArvoreNoWindows } = {}) {
  const abertos = new Set();

  function lembrar(processo) {
    if (!processo.pid) return processo;
    abertos.add(processo);
    processo.once('exit', () => abertos.delete(processo));
    return processo;
  }

  function encerrar(processo) {
    if (plataforma === 'win32') matarArvore(processo.pid);
    else processo.kill();
  }

  function encerrarTodos() {
    for (const processo of [...abertos]) {
      abertos.delete(processo);
      try { encerrar(processo); }
      catch (erro) { console.error('[iproxy] encerrar', processo.pid, erro.message); }
    }
  }

  function ligarAoFimDaSessao(app) {
    app.on('browser-window-created', (_evento, janela) => janela.once('session-end', encerrarTodos));
  }

  return { lembrar, encerrarTodos, ligarAoFimDaSessao, abertos: () => [...abertos].map(processo => processo.pid) };
}

module.exports = { criarIproxyDoApp, ...criarIproxyDoApp() };
