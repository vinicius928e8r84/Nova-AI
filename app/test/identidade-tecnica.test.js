'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { assinarPacote, assinaturaConfere, gerarParDeChaves } = require('../electron/services/atualizador-mac-assinatura');

const pacoteDoApp = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));

const PACOTE_DO_MAC = { versao: '1.1.16', sha512: 'c29tYS1kby16aXA=', tamanho: 123456 };
const DECLARACAO_QUE_OS_APPS_INSTALADOS_CONFEREM = [
  'nova-atualizacao-mac-v1',
  'versao=1.1.16',
  'sha512=c29tYS1kby16aXA=',
  'tamanho=123456',
].join('\n');

function argumentosDoComando(comando) {
  return comando.match(/"[^"]*"|\S+/g).map((argumento) => argumento.replace(/^"|"$/g, ''));
}

function valorDaOpcao(comando, opcao) {
  const prefixo = `${opcao}=`;
  const argumento = argumentosDoComando(comando).find((candidato) => candidato.startsWith(prefixo));
  return argumento && argumento.slice(prefixo.length);
}

test('o name do package.json continua nova_dsktp, que dá a pasta de dados e o cache do atualizador', () => {
  assert.strictEqual(pacoteDoApp.name, 'nova_dsktp');
});

test('o package.json não tem productName no topo, que o Electron usaria no lugar do name para a pasta de dados', () => {
  assert.strictEqual(Object.hasOwn(pacoteDoApp, 'productName'), false);
});

test('o build do Windows continua com o appId local.nova.ai, que dá o GUID do instalador', () => {
  assert.strictEqual(pacoteDoApp.build.appId, 'local.nova.ai');
});

test('o build do Mac (dist:mac) continua com o appId local.nova.ai.mac, o bundle id das permissões do macOS', () => {
  assert.strictEqual(valorDaOpcao(pacoteDoApp.scripts['dist:mac'], '--config.appId'), 'local.nova.ai.mac');
});

test('a atualização do Mac assina e confere a declaração que começa por nova-atualizacao-mac-v1', () => {
  const { publicKey: chavePublica, privateKey: chavePrivada } = gerarParDeChaves();
  const declaracao = Buffer.from(DECLARACAO_QUE_OS_APPS_INSTALADOS_CONFEREM);

  const assinaturaDaRelease = assinarPacote({ chavePrivada, ...PACOTE_DO_MAC });
  assert.strictEqual(crypto.verify(null, declaracao, chavePublica, Buffer.from(assinaturaDaRelease, 'base64')), true);

  const assinaturaDaDeclaracao = crypto.sign(null, declaracao, chavePrivada).toString('base64');
  assert.strictEqual(assinaturaConfere({ chavePublica, assinatura: assinaturaDaDeclaracao, ...PACOTE_DO_MAC }), true);
});
