'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const net = require('net');
const { lerProxy } = require('../global-spoof-identidade');
const { prepararProxyDoChrome, fecharRepasseDoProxy } = require('../global-spoof-proxy');
const { abrirSocks5Falso, abrirEco, abrirTunelPeloRepasse } = require('./socks5-falso.palco');

const SENHA = 'senha-secreta-de-teste';

const tentarConectar = (porta) => new Promise((resolve) => {
  const soquete = net.connect(porta, '127.0.0.1');
  soquete.on('connect', () => { soquete.destroy(); resolve('conectou'); });
  soquete.on('error', (erro) => resolve(erro.code));
});

test('lerProxy lê cada esquema, com e sem usuário e senha', () => {
  const casos = [
    ['socks5h://ana:segredo@203.0.113.1:1080', { esquema: 'socks5h', servidor: '203.0.113.1:1080', usuario: 'ana', senha: 'segredo' }],
    ['socks5://ana:segredo@203.0.113.1:1080', { esquema: 'socks5', servidor: '203.0.113.1:1080', usuario: 'ana', senha: 'segredo' }],
    ['http://ana:segredo@203.0.113.1:8080', { esquema: 'http', servidor: '203.0.113.1:8080', usuario: 'ana', senha: 'segredo' }],
    ['https://ana:segredo@203.0.113.1:8443', { esquema: 'https', servidor: '203.0.113.1:8443', usuario: 'ana', senha: 'segredo' }],
    ['socks5://203.0.113.1:1080', { esquema: 'socks5', servidor: '203.0.113.1:1080', usuario: '', senha: '' }],
    ['SOCKS5H://203.0.113.1:1080', { esquema: 'socks5h', servidor: '203.0.113.1:1080', usuario: '', senha: '' }],
    ['http://203.0.113.1:8080', { esquema: 'http', servidor: '203.0.113.1:8080', usuario: '', senha: '' }],
    ['  socks5h://ana@203.0.113.1:1080  ', { esquema: 'socks5h', servidor: '203.0.113.1:1080', usuario: 'ana', senha: '' }],
    ['socks5h://203.0.113.1:1080:ana:segredo', { esquema: 'socks5h', servidor: '203.0.113.1:1080', usuario: 'ana', senha: 'segredo' }],
  ];
  for (const [texto, esperado] of casos) assert.deepStrictEqual(lerProxy(texto), esperado, texto);
});

test('lerProxy sem esquema continua devolvendo o que devolvia, com esquema vazio', () => {
  assert.deepStrictEqual(lerProxy('ana:segredo@203.0.113.1:8080'), { esquema: '', servidor: '203.0.113.1:8080', usuario: 'ana', senha: 'segredo' });
  assert.deepStrictEqual(lerProxy('203.0.113.1:8080'), { esquema: '', servidor: '203.0.113.1:8080', usuario: '', senha: '' });
  assert.deepStrictEqual(lerProxy(''), { esquema: '', servidor: '', usuario: '', senha: '' });
});

test('lerProxy não toma como esquema um usuário que vem antes de ://', () => {
  assert.deepStrictEqual(lerProxy('ana://x@203.0.113.1:8080'), { esquema: '', servidor: '203.0.113.1:8080', usuario: 'ana', senha: '//x' });
});

test('proxy HTTP com senha segue como antes: o Chrome recebe host:porta e o CDP responde a senha', async () => {
  const servico = { repasseDoProxy: null };
  const { proxy, falha } = await prepararProxyDoChrome(servico, lerProxy('http://ana:segredo@203.0.113.1:8080'));
  assert.strictEqual(falha, undefined);
  assert.deepStrictEqual(proxy, { esquema: 'http', servidor: '203.0.113.1:8080', usuario: 'ana', senha: 'segredo' });
  assert.strictEqual(servico.repasseDoProxy, null);
});

test('SOCKS5 sem senha vai direto ao Chrome como socks5://host:porta, e socks5h vira socks5', async () => {
  for (const texto of ['socks5://203.0.113.1:1080', 'socks5h://203.0.113.1:1080', 'socks5h://ana@203.0.113.1:1080']) {
    const servico = { repasseDoProxy: null };
    const { proxy } = await prepararProxyDoChrome(servico, lerProxy(texto));
    assert.strictEqual(proxy.servidor, 'socks5://203.0.113.1:1080', texto);
    assert.strictEqual(servico.repasseDoProxy, null);
  }
});

test('HTTPS vai ao Chrome como https://host:porta', async () => {
  const { proxy } = await prepararProxyDoChrome({ repasseDoProxy: null }, lerProxy('https://ana:segredo@203.0.113.1:8443'));
  assert.strictEqual(proxy.servidor, 'https://203.0.113.1:8443');
  assert.strictEqual(proxy.usuario, 'ana');
});

test('sem proxy ou sem servidor o Chrome não recebe proxy', async () => {
  for (const texto of ['', 'ana:segredo@', 'socks5://ana:segredo@']) {
    const servico = { repasseDoProxy: null };
    const { proxy } = await prepararProxyDoChrome(servico, lerProxy(texto));
    assert.strictEqual(proxy.servidor, '', texto);
    assert.strictEqual(servico.repasseDoProxy, null);
  }
});

test('SOCKS5 com senha sobe um repasse local sem senha, e o Chrome recebe o endereço dele', async () => {
  const eco = await abrirEco();
  const socks = await abrirSocks5Falso({ usuario: 'ana', senha: SENHA, destinos: new Map([['destino.example:443', eco]]) });
  const servico = { repasseDoProxy: null };
  const { proxy, falha } = await prepararProxyDoChrome(servico, lerProxy(`socks5h://ana:${SENHA}@127.0.0.1:${socks.porta}`));
  assert.strictEqual(falha, undefined);
  assert.strictEqual(proxy.servidor, `http://127.0.0.1:${servico.repasseDoProxy.porta}`);
  assert.strictEqual(proxy.usuario, '');
  assert.strictEqual(proxy.senha, '');
  assert.ok(!JSON.stringify(proxy).includes(SENHA));
  const { soquete, resposta } = await abrirTunelPeloRepasse(servico.repasseDoProxy.porta, 'destino.example:443');
  assert.match(resposta, /^HTTP\/1\.1 200 /);
  assert.deepStrictEqual(socks.registro.credenciais, [{ usuario: 'ana', senha: SENHA }]);
  const porta = servico.repasseDoProxy.porta;
  fecharRepasseDoProxy(servico);
  assert.strictEqual(servico.repasseDoProxy, null);
  await new Promise((resolve) => soquete.once('close', resolve));
  assert.strictEqual(await tentarConectar(porta), 'ECONNREFUSED');
  await socks.fechar();
  await eco.fechar();
});

test('abrir o proxy de novo fecha o repasse anterior', async () => {
  const servico = { repasseDoProxy: null };
  await prepararProxyDoChrome(servico, lerProxy('socks5://ana:segredo@127.0.0.1:1080'));
  const anterior = servico.repasseDoProxy.porta;
  await prepararProxyDoChrome(servico, lerProxy('socks5://ana:segredo@127.0.0.1:1080'));
  assert.notStrictEqual(servico.repasseDoProxy, null);
  assert.strictEqual(await tentarConectar(anterior), 'ECONNREFUSED');
  fecharRepasseDoProxy(servico);
});

test('SOCKS5 com senha e sem porta devolve a falha sem a senha e sem deixar repasse aberto', async () => {
  const servico = { repasseDoProxy: null };
  const { proxy, falha } = await prepararProxyDoChrome(servico, lerProxy(`socks5://ana:${SENHA}@so-o-host`));
  assert.strictEqual(proxy, undefined);
  assert.strictEqual(falha.success, false);
  assert.match(falha.error, /repasse local do proxy SOCKS5.*host:porta/);
  assert.ok(!falha.error.includes(SENHA));
  assert.strictEqual(servico.repasseDoProxy, null);
});

test('fechar sem repasse não faz nada', () => {
  const servico = { repasseDoProxy: null };
  fecharRepasseDoProxy(servico);
  assert.strictEqual(servico.repasseDoProxy, null);
});
