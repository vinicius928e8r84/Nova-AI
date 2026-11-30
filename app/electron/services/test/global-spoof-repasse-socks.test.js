'use strict';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const net = require('net');
const { abrirRepasseSocks } = require('../global-spoof-repasse-socks');
const { abrirSocks5Falso, abrirEco, pedirAoRepasse, abrirTunelPeloRepasse } = require('./socks5-falso.palco');

const USUARIO = 'usuario-de-teste';
const SENHA = 'senha-secreta-de-teste';
const DESTINO = 'destino.example:443';

let eco;
let avisos;
let abertos;
const avisoOriginal = console.warn;

beforeEach(async () => {
  eco = await abrirEco();
  avisos = [];
  abertos = [];
  console.warn = (...partes) => avisos.push(partes.join(' '));
});

afterEach(async () => {
  console.warn = avisoOriginal;
  for (const aberto of abertos) await aberto.fechar();
  await eco.fechar();
});

async function subir(opcoes, credenciais = { usuario: USUARIO, senha: SENHA }) {
  const socks = await abrirSocks5Falso({ usuario: USUARIO, senha: SENHA, destinos: new Map([[DESTINO, eco], ['127.0.0.1:8443', eco]]), ...opcoes });
  const repasse = await abrirRepasseSocks({ servidor: `127.0.0.1:${socks.porta}`, ...credenciais });
  abertos.push(repasse, socks);
  return { socks, repasse };
}

function conversarPeloTunel(soquete, texto) {
  return new Promise((resolve) => {
    soquete.once('data', (dados) => resolve(dados.toString()));
    soquete.write(texto);
  });
}

test('o CONNECT do Chrome vira um túnel SOCKS5 com usuário e senha até o destino', async () => {
  const { socks, repasse } = await subir({});
  const { soquete, resposta } = await abrirTunelPeloRepasse(repasse.porta, DESTINO);
  assert.match(resposta, /^HTTP\/1\.1 200 Connection Established\r\n\r\n$/);
  assert.strictEqual(await conversarPeloTunel(soquete, 'ola'), 'eco:ola');
  assert.deepStrictEqual(socks.registro.credenciais, [{ usuario: USUARIO, senha: SENHA }]);
  assert.deepStrictEqual(socks.registro.destinos, [{ host: 'destino.example', porta: 443 }]);
  soquete.destroy();
});

test('destino em IPv4 vai ao proxy como endereço, não como nome', async () => {
  const { socks, repasse } = await subir({});
  const { soquete } = await abrirTunelPeloRepasse(repasse.porta, '127.0.0.1:8443');
  assert.deepStrictEqual(socks.registro.destinos, [{ host: '127.0.0.1', porta: 8443 }]);
  soquete.destroy();
});

test('o que vem colado ao CONNECT chega ao destino', async () => {
  const { repasse } = await subir({});
  const resposta = await new Promise((resolve) => {
    const soquete = net.connect(repasse.porta, '127.0.0.1', () => soquete.write(`CONNECT ${DESTINO} HTTP/1.1\r\n\r\nxyz`));
    let recebido = '';
    soquete.on('data', (dados) => {
      recebido += dados.toString();
      if (recebido.includes('eco:xyz')) resolve(recebido);
    });
  });
  assert.match(resposta, /200 Connection Established\r\n\r\neco:xyz$/);
});

test('senha recusada pelo proxy vira 502 com a causa, sem a senha no texto nem no log', async () => {
  const { repasse } = await subir({}, { usuario: USUARIO, senha: 'outra-senha-errada' });
  const resposta = await pedirAoRepasse(repasse.porta, `CONNECT ${DESTINO} HTTP/1.1\r\n\r\n`);
  assert.match(resposta, /^HTTP\/1\.1 502 /);
  assert.match(resposta, /o proxy recusou o usuário ou a senha/);
  assert.deepStrictEqual(avisos, ['[GlobalSpoof] Repasse SOCKS5: o proxy recusou o usuário ou a senha']);
  for (const texto of [resposta, ...avisos]) assert.ok(!texto.includes('outra-senha-errada') && !texto.includes(SENHA));
});

test('destino recusado pelo proxy vira 502 dizendo o código do SOCKS', async () => {
  const casos = [[1, 'falha geral no servidor SOCKS'], [5, 'o destino recusou a conexão'], [4, 'host inalcançável a partir do proxy'], [99, 'código 99']];
  for (const [codigo, motivo] of casos) {
    const { repasse } = await subir({ codigoDeRecusa: codigo });
    const resposta = await pedirAoRepasse(repasse.porta, `CONNECT ${DESTINO} HTTP/1.1\r\n\r\n`);
    assert.match(resposta, /^HTTP\/1\.1 502 /);
    assert.ok(resposta.includes(`o proxy recusou o destino: ${motivo}`), resposta);
  }
});

test('proxy fora do ar vira 502 dizendo que não deu para falar com ele', async () => {
  const { socks, repasse } = await subir({});
  await socks.fechar();
  const resposta = await pedirAoRepasse(repasse.porta, `CONNECT ${DESTINO} HTTP/1.1\r\n\r\n`);
  assert.match(resposta, /^HTTP\/1\.1 502 /);
  assert.match(resposta, /não consegui falar com o proxy \(ECONNREFUSED\)/);
});

test('pedido que não é CONNECT recebe 405 e não abre conexão com o proxy', async () => {
  const { socks, repasse } = await subir({});
  const resposta = await pedirAoRepasse(repasse.porta, 'GET http://destino.example/ HTTP/1.1\r\nHost: destino.example\r\n\r\n');
  assert.match(resposta, /^HTTP\/1\.1 405 /);
  assert.deepStrictEqual(socks.registro.credenciais, []);
});

test('destino sem porta no CONNECT recebe 400', async () => {
  const { repasse } = await subir({});
  for (const alvo of ['destino.example', '443', 'destino.example:0', 'destino.example:70000']) {
    const resposta = await pedirAoRepasse(repasse.porta, `CONNECT ${alvo} HTTP/1.1\r\n\r\n`);
    assert.match(resposta, /^HTTP\/1\.1 400 /, alvo);
  }
});

test('o repasse só escuta em 127.0.0.1', async () => {
  const { repasse } = await subir({});
  assert.strictEqual(repasse.endereco, '127.0.0.1');
});

test('fechar derruba os túneis abertos e a porta deixa de aceitar', async () => {
  const { repasse } = await subir({});
  const { soquete } = await abrirTunelPeloRepasse(repasse.porta, DESTINO);
  const caiu = new Promise((resolve) => soquete.once('close', resolve));
  repasse.fechar();
  await caiu;
  await assert.rejects(pedirAoRepasse(repasse.porta, ''), { code: 'ECONNREFUSED' });
});

test('proxy sem porta não abre repasse', async () => {
  for (const servidor of ['so-o-host', ':8080', 'host:0', 'host:abc']) {
    await assert.rejects(abrirRepasseSocks({ servidor, usuario: USUARIO, senha: SENHA }), /host:porta/);
  }
});

test('usuário ou senha com mais de 255 bytes não vai ao proxy', async () => {
  const { socks, repasse } = await subir({}, { usuario: USUARIO, senha: 'x'.repeat(256) });
  const resposta = await pedirAoRepasse(repasse.porta, `CONNECT ${DESTINO} HTTP/1.1\r\n\r\n`);
  assert.match(resposta, /^HTTP\/1\.1 502 /);
  assert.match(resposta, /a senha grande demais para o SOCKS5/);
  assert.deepStrictEqual(socks.registro.credenciais, []);
});
