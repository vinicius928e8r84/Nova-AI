'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { argumentosDoBuild, argumentosDoDesinstalador, argumentosDoInstalador, instaladorEm } = require('../roteiros/lote2/python-do-pacote');

test('argumentosDoBuild gera o NSIS do Windows sem publicar, com identidade própria da prova e saída na pasta dada', () => {
  assert.deepStrictEqual(argumentosDoBuild('C:\\tmp\\pacote'), [
    '--win', 'nsis', '--x64', '--publish', 'never', '--config.npmRebuild=false', '--config.compression=store',
    '--config.appId=local.nova.ai.prova-lote', '--config.productName=NovaAIProvaLote', '--config.directories.output=C:\\tmp\\pacote',
  ]);
});

test('o instalador e o desinstalador rodam calados, com a pasta temporária como último argumento e sem aspas', () => {
  assert.deepStrictEqual(argumentosDoInstalador('C:\\Temp\\com espaço\\instalado'), ['/S', '/D=C:\\Temp\\com espaço\\instalado']);
  assert.deepStrictEqual(argumentosDoDesinstalador('C:\\Temp\\instalado'), ['/S', '_?=C:\\Temp\\instalado']);
});

test('instaladorEm acha o Setup da prova e recusa a pasta sem ele', () => {
  const saida = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-414-pacote-'));
  try {
    assert.throws(() => instaladorEm(saida), /não deixou o NovaAIProvaLote-Setup-<versão>\.exe/);
    for (const nome of ['NovaAIProvaLote-Setup-1.2.3.exe.blockmap', 'Nova AI-Setup-1.2.3.exe', 'NovaAIProvaLote-Setup-1.2.3.exe']) fs.writeFileSync(path.join(saida, nome), '');
    assert.strictEqual(instaladorEm(saida), path.join(saida, 'NovaAIProvaLote-Setup-1.2.3.exe'));
  } finally {
    fs.rmSync(saida, { recursive: true, force: true });
  }
});
