'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { NOME_DO_APP, portasDaProva, executar, esperar, registrar } = require('./ambiente');
const { conectarNaJanela } = require('./cdp');
const { diagnosticarOApp } = require('./diagnostico');

const ESPERA_ATE_O_PRIMEIRO_DIAGNOSTICO = 90000;

function versaoDoPlist(app) {
  return executar('/usr/bin/defaults', ['read', path.join(app, 'Contents', 'Info'), 'CFBundleShortVersionString']);
}

const escaparParaExpressao = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function pidsDoApp(caminhos) {
  if (!fs.existsSync(caminhos.executavel)) return [];
  const executavelReal = fs.realpathSync(caminhos.executavel);
  const resposta = spawnSync('/usr/bin/pgrep', ['-f', `^${escaparParaExpressao(executavelReal)}( |$)`], { encoding: 'utf8' });
  return resposta.stdout.split('\n').filter(Boolean).map(Number);
}

function descreverProcessos() {
  const resposta = spawnSync('/usr/bin/pgrep', ['-fl', 'Prova382'], { encoding: 'utf8' });
  return resposta.stdout.trim() || 'nenhum processo com Prova382 no nome';
}

function instalarONaPastaDeProva({ caminhos, saida }) {
  fs.rmSync(path.dirname(caminhos.instalado), { recursive: true, force: true });
  fs.mkdirSync(path.dirname(caminhos.instalado), { recursive: true });
  executar('/usr/bin/ditto', [path.join(saida, 'mac-arm64', `${NOME_DO_APP}.app`), caminhos.instalado]);
  registrar(`app instalado fora de /Applications, em ${caminhos.instalado}: versão do pacote ${versaoDoPlist(caminhos.instalado)}`);
}

async function conectarNaJanelaComDiagnostico(caminhos) {
  const diagnosticar = (motivo) => diagnosticarOApp({ caminhos, pids: pidsDoApp(caminhos), motivo });
  const aviso = setTimeout(() => diagnosticar('ainda sem a página do app depois de 90 s').catch((erro) => registrar(`diagnóstico falhou: ${erro.message}`)), ESPERA_ATE_O_PRIMEIRO_DIAGNOSTICO);
  try {
    return await conectarNaJanela(portasDaProva(caminhos.trabalho).cdp);
  } catch (erro) {
    await diagnosticar(`a janela não apareceu: ${erro.message.split('\n')[0]}`);
    throw erro;
  } finally {
    clearTimeout(aviso);
  }
}

async function abrirOApp(caminhos, pidsSalvos) {
  executar('/usr/bin/open', [caminhos.instalado]);
  const pids = await esperar('o processo do app', () => (pidsDoApp(caminhos).length ? pidsDoApp(caminhos) : null), 60000)
    .catch((erro) => {
      throw new Error(`${erro.message}\nprocessos: ${descreverProcessos()}\nexecutável: ${caminhos.executavel} (real: ${fs.realpathSync(caminhos.executavel)})`);
    });
  pids.forEach((pid) => pidsSalvos.add(pid));
  const janela = await conectarNaJanelaComDiagnostico(caminhos);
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
  versaoDoPlist, pidsDoApp, instalarONaPastaDeProva, abrirOApp, pararOsPidsSalvos, sobrasNaPastaDoApp, pastaDeCacheDoAtualizador,
};
