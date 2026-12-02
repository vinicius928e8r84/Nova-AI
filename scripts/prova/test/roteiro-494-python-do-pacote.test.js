'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { argumentosDoBuild, conferirOPython, recursosDoPacote } = require('../roteiros/494/python-do-pacote');

const SERVICOS_DO_APP = path.resolve(__dirname, '..', '..', '..', 'app', 'electron', 'services');
const ITEM = 'Python embutido no pacote do Mac gerado do head é o que o app usa e importa os módulos do assistente';

function comPasta(corpo) {
  return async (t) => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-python-do-pacote-teste-'));
    const resourcesPath = process.resourcesPath;
    try {
      await corpo(pasta, t);
    } finally {
      process.resourcesPath = resourcesPath;
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  };
}

function recursosFalsos(pasta, runPython) {
  const recursos = path.join(pasta, 'NovaAIProvaLote.app', 'Contents', 'Resources');
  const servicos = path.join(recursos, 'app', 'electron', 'services');
  fs.mkdirSync(servicos, { recursive: true });
  for (const arquivo of ['python-runtime.js', 'mac-native.js']) fs.copyFileSync(path.join(SERVICOS_DO_APP, arquivo), path.join(servicos, arquivo));
  if (runPython) {
    fs.mkdirSync(path.join(recursos, 'python-runtime-portable'));
    fs.writeFileSync(path.join(recursos, 'python-runtime-portable', 'run-python'), runPython, { mode: 0o755 });
  }
  return recursos;
}

test('argumentosDoBuild gera só a pasta do .app arm64 do Mac, sem assinar nem publicar, com identidade própria da prova e saída na pasta dada', () => {
  assert.deepStrictEqual(argumentosDoBuild('/tmp/pacote'), [
    '--mac', 'dir', '--arm64', '--publish', 'never', '--config.npmRebuild=false', '--config.mac.identity=null',
    '--config.appId=local.nova.ai.prova-lote', '--config.productName=NovaAIProvaLote', '--config.directories.output=/tmp/pacote',
  ]);
});

test('recursosDoPacote acha o Resources do .app da prova e recusa a saída sem ele', comPasta((saida) => {
  assert.throws(() => recursosDoPacote(saida), /não deixou o NovaAIProvaLote\.app/);
  const outro = path.join(saida, 'mac-arm64', 'Nova AI.app', 'Contents', 'Resources', 'app');
  fs.mkdirSync(outro, { recursive: true });
  fs.writeFileSync(path.join(outro, 'package.json'), '{}');
  assert.throws(() => recursosDoPacote(saida), /não deixou o NovaAIProvaLote\.app/);
  const recursos = path.join(saida, 'mac-arm64', 'NovaAIProvaLote.app', 'Contents', 'Resources');
  fs.mkdirSync(path.join(recursos, 'app'), { recursive: true });
  fs.writeFileSync(path.join(recursos, 'app', 'package.json'), '{}');
  assert.strictEqual(recursosDoPacote(saida), recursos);
}));

test('conferirOPython falha quando o app do pacote cai no Python do sistema, mesmo que ele importe os módulos', comPasta((pasta, t) => {
  const recursos = recursosFalsos(pasta, null);
  const log = t.mock.method(console, 'log', () => {});
  assert.strictEqual(conferirOPython(recursos), 1);
  assert.strictEqual(log.mock.callCount(), 1);
  assert.match(log.mock.calls[0].arguments[0], new RegExp(`^FALHOU \\| ${ITEM} \\| o app do pacote achou .*python3, não o python-runtime-portable/run-python embutido no Contents/Resources$`));
}));

test('conferirOPython passa quando o app do pacote acha o run-python embutido e ele importa os módulos', comPasta((pasta, t) => {
  const recursos = recursosFalsos(pasta, '#!/bin/sh\n[ "$1" = "-c" ] && echo 3.12.16\n');
  const log = t.mock.method(console, 'log', () => {});
  assert.strictEqual(conferirOPython(recursos), 0);
  assert.strictEqual(log.mock.calls[0].arguments[0], `PASSOU | ${ITEM} | Python 3.12.16 (${path.join(recursos, 'python-runtime-portable', 'run-python')}, embutido no pacote) importa speech_recognition, sounddevice e edge_tts`);
}));

test('conferirOPython falha quando o run-python embutido não importa os módulos', comPasta((pasta, t) => {
  const recursos = recursosFalsos(pasta, "#!/bin/sh\necho \"ModuleNotFoundError: No module named 'edge_tts'\" >&2\nexit 1\n");
  const log = t.mock.method(console, 'log', () => {});
  assert.strictEqual(conferirOPython(recursos), 1);
  assert.match(log.mock.calls[0].arguments[0], /^FALHOU \| .* \| o Python embutido no pacote \(.*run-python\) não importa os módulos: ModuleNotFoundError: No module named 'edge_tts'$/);
}));
