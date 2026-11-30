'use strict';

const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { CASA, criarPasta } = require('./comum');
const { garantirOPacote } = require('./pacote');

const PRAZO_DO_APP_EM_MS = 240000;
const NOMES_VIGIADOS = ['iproxy', 'ssh', 'ffmpeg'];

function processosVigiados() {
  const texto = execFileSync('/bin/ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf8' });
  return texto.split('\n').map(linha => /^\s*(\d+)\s+(\S+)/.exec(linha)).filter(Boolean)
    .map(([, pid, comando]) => ({ pid: Number(pid), nome: path.basename(comando) })).filter(processo => NOMES_VIGIADOS.includes(processo.nome));
}

function sobrasComAMarca(dono) {
  const texto = execFileSync('/bin/ps', ['eww', '-axo', 'pid=,command='], { encoding: 'utf8' });
  return texto.split('\n').filter(linha => linha.includes(`NOVA_PROCESS_OWNER=${dono}`)).map(linha => Number(linha.trim().split(/\s+/, 1)[0]));
}

function prepararAsPastas() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'no-pacote-'));
  const chaves = criarPasta(pasta, 'dados', 'iphone-ssh');
  fs.copyFileSync(path.join(CASA, '.ssh', 'id_ed25519'), path.join(chaves, 'id_iphone'));
  fs.copyFileSync(path.join(CASA, '.ssh', 'known_hosts_iphone'), path.join(chaves, 'known_hosts'));
  criarPasta(pasta, 'casa');
  criarPasta(pasta, 'tmp');
  return pasta;
}

function abrirNoPacote(pacote, condutor, pasta, extras = {}) {
  const saida = path.join(pasta, 'saida.json');
  const env = {
    ...process.env, HOME: path.join(pasta, 'casa'), TMPDIR: path.join(pasta, 'tmp'), NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: path.join(pasta, 'dados'), NOVA_USER_DATA: path.join(pasta, 'dados'),
    NOVA_IOS_PORT: '18778', NOVA_LOTE1_SAIDA: saida, NOVA_LOTE1_CONDUTOR: path.join(__dirname, condutor), ...extras,
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const execucao = spawnSync(pacote.executavel, ['--use-mock-keychain'], { env, encoding: 'utf8', timeout: PRAZO_DO_APP_EM_MS });
  const lido = fs.existsSync(saida) ? JSON.parse(fs.readFileSync(saida, 'utf8')) : null;
  return { execucao, lido, ruido: `${execucao.stdout}${execucao.stderr}`.slice(-1500) };
}

module.exports = { abrirNoPacote, garantirOPacote, prepararAsPastas, processosVigiados, sobrasComAMarca };
