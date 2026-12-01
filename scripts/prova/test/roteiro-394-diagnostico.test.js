'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { resumirAmbiente } = require('../roteiros/394/diagnostico');

test('resumirAmbiente mostra os nomes de todas as variáveis, mas só o valor das conhecidas e nunca o das secretas', () => {
  const saida = '/Apps/Nova Prova382.app/Contents/MacOS/Nova Prova382 HOME=/Users/usuario TMPDIR=/var/folders/x/T/ MEU_TOKEN=abc123 API_KEY=xyz PATH=/usr/bin:/bin XPC_SERVICE_NAME=0';
  const resumo = resumirAmbiente(saida);
  assert.match(resumo, /6 variáveis: API_KEY HOME MEU_TOKEN PATH TMPDIR XPC_SERVICE_NAME/);
  assert.match(resumo, /HOME=\/Users\/usuario/);
  assert.match(resumo, /XPC_SERVICE_NAME=0/);
  assert.doesNotMatch(resumo, /abc123|xyz/);
  assert.doesNotMatch(resumo, /PATH=\/usr/);
});
