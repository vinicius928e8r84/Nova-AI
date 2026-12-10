'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const { entreAspasSimples } = require('../aspas-do-shell');

const TEXTOS_QUE_O_SHELL_MEXERIA = [
  'https://x.test/$(echo${IFS}EXECUTADO)',
  'https://x.test/?a=`echo EXECUTADO`&h=$HOME&preco=$5',
  "https://x.test/d'agua?q='",
  'https://x.test/a?b="c"&d=\\n',
  '',
];

test('entreAspasSimples poe o texto entre aspas simples e troca o apostrofo por fecha, apostrofo escapado e abre', () => {
  assert.deepStrictEqual(TEXTOS_QUE_O_SHELL_MEXERIA.map(entreAspasSimples), [
    "'https://x.test/$(echo${IFS}EXECUTADO)'",
    "'https://x.test/?a=`echo EXECUTADO`&h=$HOME&preco=$5'",
    "'https://x.test/d'\\''agua?q='\\'''",
    "'https://x.test/a?b=\"c\"&d=\\n'",
    "''",
  ]);
  assert.strictEqual(entreAspasSimples(42), "'42'");
});

test('o sh devolve o texto intacto, sem rodar $(...) nem crase e sem trocar $HOME', { skip: process.platform === 'win32' }, () => {
  for (const texto of TEXTOS_QUE_O_SHELL_MEXERIA) {
    const devolvido = execFileSync('sh', ['-c', `printf '%s' ${entreAspasSimples(texto)}`], { encoding: 'utf8' });
    assert.strictEqual(devolvido, texto);
  }
});
