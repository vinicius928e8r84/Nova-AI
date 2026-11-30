'use strict';

const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const CASA = os.userInfo().homedir;
const HOMEBREW = '/opt/homebrew/bin';
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const PYMOBILEDEVICE3 = path.join(CASA, '.local', 'bin', 'pymobiledevice3');
const LADO = path.basename(RAIZ) === 'main' ? 'main' : 'head';
const conferencias = [];

const doApp = nome => require(path.join(SERVICOS, nome));
const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));

function conferir(nome, passou, detalhe) {
  conferencias.push(Boolean(passou));
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

function criarPasta(...partes) {
  const pasta = path.join(...partes);
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function pastaDaEvidencia() {
  const dia = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return criarPasta(process.env.NOVA_LOTE1_EVIDENCIA || path.join(CASA, 'Nova-AI-reservas', `${dia}-lote1-evidencia`), LADO);
}

function prepararOAmbiente(prefixo) {
  const pasta = fs.mkdtempSync(path.join(criarPasta(os.tmpdir()), `${prefixo}-`));
  const chaves = criarPasta(pasta, 'dados', 'iphone-ssh');
  fs.symlinkSync(path.join(CASA, '.ssh', 'id_ed25519'), path.join(chaves, 'id_iphone'));
  fs.copyFileSync(path.join(CASA, '.ssh', 'known_hosts_iphone'), path.join(chaves, 'known_hosts'));
  const ferramentas = criarPasta(pasta, 'recursos', 'ios-tools', 'bin');
  for (const nome of FERRAMENTAS_USB) fs.symlinkSync(path.join(HOMEBREW, nome), path.join(ferramentas, nome));
  process.env.NOVA_USER_DATA = path.join(pasta, 'dados');
  process.env.NOVA_SMOKE_TEST = '1';
  process.env.NOVA_PYMOBILEDEVICE3 = PYMOBILEDEVICE3;
  process.resourcesPath = path.join(pasta, 'recursos');
  return pasta;
}

function montarOServico() {
  const PhysicalMobileService = doApp('physicalMobileService');
  return new PhysicalMobileService(null, { getPath: () => process.env.NOVA_USER_DATA });
}

function fotografarATela(destino) {
  execFileSync(path.join(HOMEBREW, 'idevicescreenshot'), [destino], { timeout: 30000 });
  return fs.existsSync(destino) && fs.statSync(destino).size > 0;
}

async function acharOIphone(celular) {
  const aparelhos = (await celular.getIosDevices()).filter(aparelho => aparelho.ios);
  conferir('o iPhone aparece na lista do app', aparelhos.length === 1, `${aparelhos.length} iPhone(s)`);
  return aparelhos[0] || null;
}

const OPCOES_DO_SSH_DO_IPHONE = ['-p', '2222', '-i', path.join(CASA, '.ssh', 'id_ed25519'), '-o', 'IdentitiesOnly=yes', '-o', `UserKnownHostsFile=${path.join(CASA, '.ssh', 'known_hosts_iphone')}`, '-o', 'BatchMode=yes'];

function noIphone(comando, { comSudo = false } = {}) {
  const remoto = comSudo ? `sudo -S -p "" ${comando}` : comando;
  const entrada = comSudo ? fs.readFileSync(path.join(CASA, '.config', 'iphone-sudo')) : undefined;
  const feito = spawnSync('ssh', [...OPCOES_DO_SSH_DO_IPHONE, 'mobile@127.0.0.1', remoto], { input: entrada, encoding: 'utf8', timeout: 60000 });
  return { ok: feito.status === 0, saida: String(feito.stdout).trim() };
}

const restaurarOFuso = fuso => noIphone(`ln -sfn /var/db/timezone/zoneinfo/${fuso} /var/db/timezone/localtime`, { comSudo: true }).ok;

async function semOProxyDoIphone(corpo) {
  const antes = noIphone('novaproxy proxy status').saida;
  const estavaLigado = antes.startsWith('on ');
  if (estavaLigado) noIphone('novaproxy proxy clear', { comSudo: true });
  try {
    await corpo();
  } finally {
    if (estavaLigado) noIphone('novaproxy proxy reapply', { comSudo: true });
    conferir('o proxy do iPhone volta ao estado de antes', noIphone('novaproxy proxy status').saida === antes, estavaLigado ? 'ligado como antes' : 'desligado como antes');
  }
}

function terminar(corpo) {
  corpo().then(() => process.exit(conferencias.length && conferencias.every(Boolean) ? 0 : 1), erro => {
    console.error(`FALHOU | a prova parou | ${erro.message}`);
    process.exit(1);
  });
}

module.exports = { CASA, HOMEBREW, LADO, RAIZ, acharOIphone, conferir, criarPasta, doApp, esperar, fotografarATela, montarOServico, noIphone, pastaDaEvidencia, prepararOAmbiente, restaurarOFuso, semOProxyDoIphone, terminar };
