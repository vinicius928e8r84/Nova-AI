'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { NOME_DO_APP, executar, esperar, registrar } = require('./ambiente');
const { conectarNaJanela } = require('./cdp');

const pastaDeDadosDoApp = () => path.join(executar('/usr/bin/getconf', ['DARWIN_USER_TEMP_DIR']), 'nova-test-instance');

function versaoDoPlist(app) {
  return executar('/usr/bin/defaults', ['read', path.join(app, 'Contents', 'Info'), 'CFBundleShortVersionString']);
}

function pidsDoApp(caminhos) {
  const resposta = spawnSync('/usr/bin/pgrep', ['-f', `^${caminhos.executavel}( |$)`], { encoding: 'utf8' });
  return resposta.stdout.split('\n').filter(Boolean).map(Number);
}

function instalarONaPastaDeProva({ caminhos, saida }) {
  fs.rmSync(path.dirname(caminhos.instalado), { recursive: true, force: true });
  fs.mkdirSync(path.dirname(caminhos.instalado), { recursive: true });
  executar('/usr/bin/ditto', [path.join(saida, 'mac-arm64', `${NOME_DO_APP}.app`), caminhos.instalado]);
  registrar(`app instalado fora de /Applications, em ${caminhos.instalado}: versão do pacote ${versaoDoPlist(caminhos.instalado)}`);
}

async function abrirOApp(caminhos, pidsSalvos) {
  executar('/usr/bin/open', [caminhos.instalado]);
  const pids = await esperar('o processo do app', () => (pidsDoApp(caminhos).length ? pidsDoApp(caminhos) : null));
  pids.forEach((pid) => pidsSalvos.add(pid));
  const janela = await conectarNaJanela();
  const versaoEmExecucao = await janela.invocar('get-app-version');
  registrar(`app aberto: pid ${pids[0]}, versão em execução ${versaoEmExecucao}, versão do pacote ${versaoDoPlist(caminhos.instalado)}`);
  return { pid: pids[0], janela, versaoEmExecucao };
}

function pararOsPidsSalvos(caminhos, pidsSalvos) {
  const vivos = pidsDoApp(caminhos).filter((pid) => pidsSalvos.has(pid));
  vivos.forEach((pid) => process.kill(pid, 'SIGTERM'));
  return vivos;
}

const sobrasNaPastaDoApp = (caminhos) => fs.readdirSync(path.dirname(caminhos.instalado)).filter((nome) => nome !== `${NOME_DO_APP}.app`);

const pastaDeCacheDoAtualizador = () => path.join(os.userInfo().homedir, 'Library', 'Caches', 'nova-prova382-updater');

module.exports = {
  pastaDeDadosDoApp, versaoDoPlist, pidsDoApp, instalarONaPastaDeProva, abrirOApp, pararOsPidsSalvos, sobrasNaPastaDoApp, pastaDeCacheDoAtualizador,
};
