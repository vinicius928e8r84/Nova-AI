'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { lerOpcoes, urlDoZip, julgar } = require('../roteiros/release-diario/feed-real-mac');
const { urlDoInstalador } = require('../roteiros/release-diario/feed-real-windows');
const { ymlDoFeed } = require('../roteiros/release-diario/publicar-pacote-ruim');

test('as opções da prova vêm como --nome=valor', () => {
  assert.deepEqual(lerOpcoes(['--repositorio=dono/repo', '--antiga=1.0.0', '--esperado=passa']), { repositorio: 'dono/repo', antiga: '1.0.0', esperado: 'passa' });
});

test('os endereços da prova apontam para os arquivos do release', () => {
  assert.equal(urlDoZip({ repositorio: 'dono/repo', versao: '1.2.3' }), 'https://github.com/dono/repo/releases/download/v1.2.3/Nova-AI-Mac-AppleSilicon-1.2.3.zip');
  assert.equal(urlDoInstalador({ repositorio: 'dono/repo', versao: '1.2.3' }), 'https://github.com/dono/repo/releases/download/v1.2.3/Nova-AI-ProvaWin-Setup-1.2.3.exe');
});

test('o feed do pacote ruim leva a versão, o arquivo e a soma', () => {
  const yml = ymlDoFeed({ versao: '1.2.3', nome: 'a.zip', sha512: 'soma', tamanho: 10 });
  assert.match(yml, /^version: 1\.2\.3$/m);
  assert.match(yml, /- url: a\.zip/);
  assert.match(yml, /sha512: soma/);
  assert.match(yml, /size: 10/);
});

test('a prova passa só se trocou sem sobras; a recusa só se ficou na antiga, aberta e com erro', () => {
  const trocou = { trocou: true, aindaAberto: false, versaoDoPacote: '1.0.1', erros: [] };
  assert.equal(julgar({ esperado: 'passa', resultado: trocou, versaoAntiga: '1.0.0', versaoNova: '1.0.1', sobras: [] }), true);
  assert.equal(julgar({ esperado: 'passa', resultado: trocou, versaoAntiga: '1.0.0', versaoNova: '1.0.1', sobras: ['x'] }), false);
  const recusou = { trocou: false, aindaAberto: true, versaoDoPacote: '1.0.0', erros: ['assinatura'] };
  assert.equal(julgar({ esperado: 'recusa', resultado: recusou, versaoAntiga: '1.0.0', versaoNova: '1.0.1', sobras: [] }), true);
  assert.equal(julgar({ esperado: 'recusa', resultado: { ...recusou, erros: [] }, versaoAntiga: '1.0.0', versaoNova: '1.0.1', sobras: [] }), false);
  assert.equal(julgar({ esperado: 'recusa', resultado: { ...recusou, versaoDoPacote: '1.0.1' }, versaoAntiga: '1.0.0', versaoNova: '1.0.1', sobras: [] }), false);
});
