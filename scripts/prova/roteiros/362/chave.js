'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { CASA, RAIZ, conferir, criarPasta, doApp, terminar } = require('./comum');

const LINHA_DO_IPHONE = '[127.0.0.1]:2222 ';
const LINHA_DE_OUTRO_SERVIDOR = 'servidor-de-fora.example ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOutroServidorQueNaoEDoIphone';
const MODO_DA_CHAVE = 0o600;

function montarACasaAntiga() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'chave-iphone-'));
  const casa = criarPasta(pasta, 'casa');
  const ssh = criarPasta(casa, '.ssh');
  fs.copyFileSync(path.join(CASA, '.ssh', 'id_ed25519'), path.join(ssh, 'id_iphone'));
  fs.copyFileSync(path.join(CASA, '.ssh', 'id_ed25519.pub'), path.join(ssh, 'id_iphone.pub'));
  const doIphone = fs.readFileSync(path.join(CASA, '.ssh', 'known_hosts_iphone'), 'utf8').split('\n').filter(linha => linha.startsWith(LINHA_DO_IPHONE));
  fs.writeFileSync(path.join(ssh, 'known_hosts'), `${LINHA_DE_OUTRO_SERVIDOR}\n${doIphone.join('\n')}\n`, { mode: MODO_DA_CHAVE });
  return { pasta, casa, ssh, linhasDoIphone: doIphone.length };
}

function entrarNaCasaAntiga(casa, pasta) {
  process.env.HOME = casa;
  process.env.NOVA_USER_DATA = path.join(pasta, 'dados');
  delete process.env.NOVA_SMOKE_TEST;
  process.resourcesPath = path.join(RAIZ, 'app');
}

function conferirAMigracao(ssh, caminhos, linhasDoIphone) {
  const modo = fs.statSync(caminhos.key).mode & 0o777;
  conferir('a chave id_iphone sai de ~/.ssh e vai para a pasta de dados', fs.existsSync(caminhos.key) && !fs.existsSync(path.join(ssh, 'id_iphone')), 'movida');
  conferir('a parte pública vai junto', fs.existsSync(caminhos.publicKey) && !fs.existsSync(path.join(ssh, 'id_iphone.pub')), 'movida');
  conferir('a chave nova fica com modo 600', modo === MODO_DA_CHAVE, modo.toString(8));
  const herdadas = fs.readFileSync(caminhos.knownHosts, 'utf8').split('\n').filter(Boolean);
  conferir('só as linhas do iPhone vão para o known_hosts novo', herdadas.length === linhasDoIphone && herdadas.every(linha => linha.startsWith(LINHA_DO_IPHONE)), `${herdadas.length} linha(s) do iPhone`);
  conferir('o known_hosts antigo continua em ~/.ssh', fs.readFileSync(path.join(ssh, 'known_hosts'), 'utf8').includes(LINHA_DE_OUTRO_SERVIDOR), 'intacto');
}

function entrarNoIphone(caminhos) {
  const { execSsh } = require(path.join(RAIZ, 'app', 'electron', 'services', 'tool-paths'));
  const opcoes = doApp('iphone-ssh').sshOptions(caminhos);
  const argumentos = ['-p', '2222', ...opcoes, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=8', 'mobile@127.0.0.1', 'echo conectou'];
  return new Promise(resolve => execSsh(argumentos, { timeout: 15000 }, (erro, saida) => resolve({ ok: !erro, saida: String(saida).trim() })));
}

async function provarAMigracao() {
  const antiga = montarACasaAntiga();
  try {
    entrarNaCasaAntiga(antiga.casa, antiga.pasta);
    const caminhos = doApp('iphone-ssh').migrateLegacy();
    conferirAMigracao(antiga.ssh, caminhos, antiga.linhasDoIphone);
    const conexao = await entrarNoIphone(caminhos);
    conferir('a chave migrada conecta no iPhone, com o known_hosts herdado e a conferência do servidor ligada', conexao.ok && conexao.saida === 'conectou', conexao.ok ? 'conectou' : 'não conectou');
    const segunda = doApp('iphone-ssh').migrateLegacy();
    conferir('migrar de novo não muda nada', fs.existsSync(segunda.key) && fs.existsSync(segunda.knownHosts), 'idempotente');
  } finally {
    fs.rmSync(antiga.pasta, { recursive: true, force: true });
  }
}

terminar(provarAMigracao);
