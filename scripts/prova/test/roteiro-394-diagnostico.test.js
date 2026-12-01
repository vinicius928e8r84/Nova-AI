'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { resumirAmbiente } = require('../roteiros/394/diagnostico');
const { gravarEntradaDaProva } = require('../roteiros/394/pacotes');

test('resumirAmbiente mostra os nomes de todas as variáveis, mas só o valor das conhecidas e nunca o das secretas', () => {
  const saida = '/Apps/Nova Prova382.app/Contents/MacOS/Nova Prova382 HOME=/Users/usuario TMPDIR=/var/folders/x/T/ MEU_TOKEN=abc123 API_KEY=xyz PATH=/usr/bin:/bin XPC_SERVICE_NAME=0';
  const resumo = resumirAmbiente(saida);
  assert.match(resumo, /6 variáveis: API_KEY HOME MEU_TOKEN PATH TMPDIR XPC_SERVICE_NAME/);
  assert.match(resumo, /HOME=\/Users\/usuario/);
  assert.match(resumo, /XPC_SERVICE_NAME=0/);
  assert.doesNotMatch(resumo, /abc123|xyz/);
  assert.doesNotMatch(resumo, /PATH=\/usr/);
});

test('a entrada do app de prova aponta a pasta Documentos para dentro da pasta da prova, sem tocar a do usuário', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-entrada-394-'));
  try {
    fs.mkdirSync(path.join(pasta, 'repo', 'app', 'electron'), { recursive: true });
    fs.writeFileSync(path.join(pasta, 'portas.json'), JSON.stringify({ feed: 1, cdp: 2 }));
    gravarEntradaDaProva({ repo: path.join(pasta, 'repo'), dadosDoApp: path.join(pasta, 'dados-do-app'), documentosDoApp: path.join(pasta, 'documentos-do-app'), trabalho: pasta });
    const entrada = fs.readFileSync(path.join(pasta, 'repo', 'app', 'electron', 'prova-entrada.js'), 'utf8');
    assert.ok(entrada.includes(`app.setPath('documents', ${JSON.stringify(path.join(pasta, 'documentos-do-app'))});`), entrada);
    assert.ok(entrada.indexOf("setPath('documents'") < entrada.indexOf("require('./main.js')"));
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});
