'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { ambienteDoIphoneAuto, casaDoUsuario, chaveDoIphone, conhecidosDoIphone } = require('../camera/regressao/casa');
const { criarAparelho } = require('../camera/regressao/aparelho-da-regressao');
const TOQUES = require('../camera/regressao/toques.json');

const CASA_TEMPORARIA = '/tmp/nova-lote/pr-468-dados/casa';
const CASA_REAL = '/Users/<usuário>';

test('o home real vem do usuário do sistema, mesmo com HOME trocado pelo lote', () => {
  const casa = casaDoUsuario({ usuario: () => ({ homedir: CASA_REAL }), env: { HOME: CASA_TEMPORARIA } });
  assert.equal(casa, CASA_REAL);
});

test('sem usuário do sistema legível, cai no HOME do ambiente', () => {
  const quebrado = () => {
    throw new Error('sem passwd');
  };
  assert.equal(casaDoUsuario({ usuario: quebrado, env: { HOME: '/casa/x' } }), '/casa/x');
});

test('num processo de verdade com HOME temporário, o home resolvido é o do usuário e não o temporário', () => {
  const modulo = path.join(__dirname, '..', 'camera', 'regressao', 'casa.js');
  const resposta = spawnSync(process.execPath, ['-e', `process.stdout.write(require(${JSON.stringify(modulo)}).casaDoUsuario())`], { env: { ...process.env, HOME: CASA_TEMPORARIA }, encoding: 'utf8' });
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.equal(resposta.stdout, os.userInfo().homedir);
  assert.notEqual(resposta.stdout, CASA_TEMPORARIA);
});

test('a chave e o known_hosts saem da casa real, e o ambiente do iphone.sh leva os dois, o HOME real e o endereço 127.0.0.1 que está no known_hosts', () => {
  assert.equal(chaveDoIphone(CASA_REAL), `${CASA_REAL}/.ssh/id_ed25519`);
  assert.equal(conhecidosDoIphone(CASA_REAL), `${CASA_REAL}/.ssh/known_hosts_iphone`);
  const ambiente = ambienteDoIphoneAuto(CASA_REAL, { HOME: CASA_TEMPORARIA, PATH: '/bin' });
  assert.deepEqual(ambiente, { HOME: CASA_REAL, PATH: '/bin', IPHONE_SSH_HOST: '127.0.0.1', IPHONE_SSH_IDENTITY: `${CASA_REAL}/.ssh/id_ed25519`, IPHONE_SSH_KNOWN_HOSTS: `${CASA_REAL}/.ssh/known_hosts_iphone` });
});

function aparelhoDaCasa(casa) {
  const chamadas = [];
  const executar = async (programa, args, opcoes = {}) => {
    chamadas.push({ programa, args, opcoes });
    return { codigo: 0, saida: 'iPhone10,2\n', erro: '' };
  };
  const aparelho = criarAparelho({ executar, casa, pasta: '/tmp/p', pastaDoIphoneAuto: '/auto', pastaDasFerramentas: '/ferr', toques: TOQUES, senhaDoSudo: () => 'x', arquivoDaPagina: '/tmp/p/s.jsonl' });
  return { aparelho, chamadas };
}

test('o ssh do aparelho usa a chave e o known_hosts da casa recebida, nunca o HOME do processo', async () => {
  const antes = process.env.HOME;
  process.env.HOME = CASA_TEMPORARIA;
  try {
    const { aparelho, chamadas } = aparelhoDaCasa(CASA_REAL);
    await aparelho.modelo();
    const argumentos = chamadas[0].args.join(' ');
    assert.ok(argumentos.includes(`-i ${CASA_REAL}/.ssh/id_ed25519`));
    assert.ok(argumentos.includes(`UserKnownHostsFile=${CASA_REAL}/.ssh/known_hosts_iphone`));
    assert.ok(!argumentos.includes(CASA_TEMPORARIA));
  } finally {
    process.env.HOME = antes;
  }
});

test('o toque pelo iphone.sh recebe chave, known_hosts e HOME reais, com HOME temporário no processo', async () => {
  const antes = process.env.HOME;
  process.env.HOME = CASA_TEMPORARIA;
  try {
    const { aparelho, chamadas } = aparelhoDaCasa(CASA_REAL);
    await aparelho.modelo();
    await aparelho.tocar(10, 20);
    const { env } = chamadas.at(-1).opcoes;
    assert.equal(env.HOME, CASA_REAL);
    assert.equal(env.IPHONE_SSH_IDENTITY, `${CASA_REAL}/.ssh/id_ed25519`);
    assert.equal(env.IPHONE_SSH_KNOWN_HOSTS, `${CASA_REAL}/.ssh/known_hosts_iphone`);
    assert.equal(env.IPHONE_SSH_HOST, '127.0.0.1');
    assert.equal(env.IPHONE_SHOT_LARGURA, '1242');
  } finally {
    process.env.HOME = antes;
  }
});
