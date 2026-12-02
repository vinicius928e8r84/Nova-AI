'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { argumentosDoBuild, origemDoPython, recursosDoPacote } = require('../roteiros/novo/python-do-pacote');

test('argumentosDoBuild gera só a pasta do .app arm64 do Mac, sem publicar, com identidade própria da prova e saída na pasta dada', () => {
  assert.deepStrictEqual(argumentosDoBuild('/tmp/pacote'), [
    '--mac', 'dir', '--arm64', '--publish', 'never', '--config.npmRebuild=false',
    '--config.appId=local.nova.ai.prova-lote', '--config.productName=NovaAIProvaLote', '--config.directories.output=/tmp/pacote',
  ]);
});

test('recursosDoPacote acha o Resources do .app da prova e recusa a saída sem ele', () => {
  const saida = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-python-do-pacote-teste-'));
  try {
    assert.throws(() => recursosDoPacote(saida), /não deixou o NovaAIProvaLote\.app/);
    const outro = path.join(saida, 'mac-arm64', 'Nova AI.app', 'Contents', 'Resources', 'app');
    fs.mkdirSync(outro, { recursive: true });
    fs.writeFileSync(path.join(outro, 'package.json'), '{}');
    assert.throws(() => recursosDoPacote(saida), /não deixou o NovaAIProvaLote\.app/);
    const recursos = path.join(saida, 'mac-arm64', 'NovaAIProvaLote.app', 'Contents', 'Resources');
    fs.mkdirSync(path.join(recursos, 'app'), { recursive: true });
    fs.writeFileSync(path.join(recursos, 'app', 'package.json'), '{}');
    assert.strictEqual(recursosDoPacote(saida), recursos);
  } finally {
    fs.rmSync(saida, { recursive: true, force: true });
  }
});

test('origemDoPython diz se o Python escolhido está dentro do pacote ou é o do sistema', () => {
  const recursos = '/tmp/pacote/mac-arm64/NovaAIProvaLote.app/Contents/Resources';
  assert.strictEqual(origemDoPython(`${recursos}/python-runtime-portable/run-python`, recursos), 'python-runtime-portable/run-python, embutido no pacote');
  assert.strictEqual(origemDoPython('/opt/homebrew/bin/python3', recursos), '/opt/homebrew/bin/python3, do sistema, porque o pacote do Mac não embute Python');
  assert.strictEqual(origemDoPython('/tmp/pacote/mac-arm64/NovaAIProvaLote.app/Contents/Resources-outro/python3', recursos), '/tmp/pacote/mac-arm64/NovaAIProvaLote.app/Contents/Resources-outro/python3, do sistema, porque o pacote do Mac não embute Python');
});
