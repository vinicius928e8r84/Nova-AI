'use strict';

const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { createRequire } = require('module');

const raiz = path.resolve(process.argv[2] || process.env.NOVA_LOTE_RAIZ || process.cwd());
const doApp = createRequire(path.join(raiz, 'app', 'package.json'));
const ESPERA_DA_TELA_EM_MS = 30000;
const TAMANHO_DA_SAUDACAO = 12;
const PASTA_DO_HOMEBREW = '/opt/homebrew/bin';
const FERRAMENTAS_DO_IPHONE = ['iproxy', 'idevice_id', 'ideviceinfo'];

function recursosComAsFerramentasDoHomebrew() {
  const recursos = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-379-'));
  const pastaDasFerramentas = path.join(recursos, 'ios-tools', 'bin');
  fs.mkdirSync(pastaDasFerramentas, { recursive: true });
  for (const nome of FERRAMENTAS_DO_IPHONE) fs.symlinkSync(path.join(PASTA_DO_HOMEBREW, nome), path.join(pastaDasFerramentas, nome));
  return recursos;
}

function portaLivre() {
  return new Promise((resolver) => {
    const servidor = net.createServer();
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => resolver(port));
    });
  });
}

const dormir = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

function saudacaoDaPorta(porta) {
  return new Promise((resolver, rejeitar) => {
    const soquete = net.connect({ host: '127.0.0.1', port: porta });
    soquete.setTimeout(3000, () => { soquete.destroy(); rejeitar(new Error(`sem saudação na porta ${porta}`)); });
    soquete.once('error', rejeitar);
    soquete.once('data', (dados) => { soquete.destroy(); resolver(dados.subarray(0, TAMANHO_DA_SAUDACAO).toString('latin1').trim()); });
  });
}

function saudacaoPelaPonte(porta) {
  const WebSocket = doApp('ws');
  return new Promise((resolver, rejeitar) => {
    const cliente = new WebSocket(`ws://127.0.0.1:${porta}/vnc`);
    cliente.once('message', (dados) => { cliente.terminate(); resolver(Buffer.from(dados).subarray(0, TAMANHO_DA_SAUDACAO).toString('latin1').trim()); });
    cliente.once('close', () => rejeitar(new Error('a ponte fechou sem entregar a saudação')));
    cliente.once('error', rejeitar);
  });
}

async function saudacaoQuandoOTunelSobe(porta) {
  const limite = Date.now() + ESPERA_DA_TELA_EM_MS;
  for (;;) {
    try {
      return await saudacaoPelaPonte(porta);
    } catch (erro) {
      if (Date.now() > limite) throw erro;
      await dormir(1000);
    }
  }
}

const iproxysDaTela = () => execFileSync('pgrep', ['-fl', 'iproxy [0-9]+ 5900$'], { encoding: 'utf8' }).trim().split('\n');

async function principal() {
  const saudacaoDoMac = await saudacaoDaPorta(5900);
  console.log(`saudação da porta 5900 do Mac: ${saudacaoDoMac}`);
  process.env.NOVA_IOS_PORT = String(await portaLivre());
  const recursos = recursosComAsFerramentasDoHomebrew();
  process.resourcesPath = recursos;
  const ponte = require(path.join(raiz, 'app', 'electron', 'services', 'ios-bridge.js'));
  try {
    assert.deepStrictEqual(ponte.start(), { ok: true, port: ponte.PORT });
    const saudacaoDoIphone = await saudacaoQuandoOTunelSobe(ponte.PORT);
    console.log(`saudação que a tela ao vivo recebe pela ponte: ${saudacaoDoIphone}`);
    console.log(`iproxy da tela: ${iproxysDaTela().join(' | ')}`);
    assert.match(saudacaoDoIphone, /^RFB 003\.\d{3}$/);
    assert.notStrictEqual(saudacaoDoIphone, saudacaoDoMac);
  } finally {
    ponte.stop();
    fs.rmSync(recursos, { recursive: true, force: true });
  }
  await dormir(500);
  assert.throws(iproxysDaTela);
  console.log('OK: a tela ao vivo fala com o CatVNC do iPhone, não com o Compartilhamento de Tela do Mac');
  process.exit(0);
}

principal().catch((erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exit(1);
});
