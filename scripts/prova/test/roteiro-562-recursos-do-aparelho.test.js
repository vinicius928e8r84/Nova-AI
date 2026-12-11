'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { iosTool } = require('../../../app/electron/services/tool-paths');
const { eletronComAsFerramentasDoMac } = require('../roteiros/562/recursos-do-aparelho');

const TRES = ['iproxy', 'idevice_id', 'ideviceinfo'];

function cenario(ferramentas) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'recursos-562-'));
  const brew = path.join(raiz, 'brew');
  const pacote = path.join(raiz, 'dist', 'Electron.app');
  fs.mkdirSync(brew, { recursive: true });
  fs.mkdirSync(path.join(pacote, 'Contents', 'MacOS'), { recursive: true });
  fs.mkdirSync(path.join(pacote, 'Contents', 'Resources'), { recursive: true });
  fs.writeFileSync(path.join(pacote, 'Contents', 'MacOS', 'Electron'), '#!/bin/sh\n', { mode: 0o755 });
  fs.writeFileSync(path.join(pacote, 'Contents', 'Resources', 'default_app.asar'), 'x');
  fs.symlinkSync('MacOS', path.join(pacote, 'Contents', 'Atalho'));
  for (const nome of ferramentas) fs.writeFileSync(path.join(brew, nome), `#!/bin/sh\necho ${nome}\n`, { mode: 0o755 });
  return { raiz, brew, pacote, binario: path.join(pacote, 'Contents', 'MacOS', 'Electron'), destino: path.join(raiz, 'eletron') };
}

const recursosDe = (binario) => path.resolve(path.dirname(binario), '..', 'Resources');
const montar = (c, extra = {}) => eletronComAsFerramentasDoMac({ binarioDoEletron: c.binario, destino: c.destino, pastas: [c.brew], ...extra });

test('o Electron solto da cópia temporária não tem ios-tools: é por isso que o app dizia "nenhum iPhone conectado"', () => {
  const c = cenario(TRES);
  const procurado = iosTool('idevice_id', { platform: 'darwin', resourcesPath: recursosDe(c.binario) });
  assert.equal(fs.existsSync(procurado), false);
});

test('o Electron montado devolve um binário executável, dentro da pasta de trabalho e não no original', () => {
  const c = cenario(TRES);
  const montado = montar(c);
  assert.ok(montado.startsWith(c.destino + path.sep));
  assert.notEqual(montado, c.binario);
  assert.doesNotThrow(() => fs.accessSync(montado, fs.constants.X_OK));
});

test('no Electron montado, o iosTool do app acha cada ferramenta do Mac como executável', () => {
  const c = cenario([...TRES, 'ideviceinstaller']);
  const recursos = recursosDe(montar(c));
  for (const nome of [...TRES, 'ideviceinstaller']) {
    const achado = iosTool(nome, { platform: 'darwin', resourcesPath: recursos });
    assert.doesNotThrow(() => fs.accessSync(achado, fs.constants.X_OK), nome);
    assert.equal(fs.realpathSync(achado), fs.realpathSync(path.join(c.brew, nome)));
  }
});

test('o Electron original não ganha nada: as ferramentas entram só na cópia', () => {
  const c = cenario(TRES);
  montar(c);
  assert.equal(fs.existsSync(path.join(c.pacote, 'Contents', 'Resources', 'ios-tools')), false);
});

test('a cópia mantém o que o pacote tinha, inclusive os links', () => {
  const c = cenario(TRES);
  const montado = montar(c);
  assert.equal(fs.readFileSync(path.join(recursosDe(montado), 'default_app.asar'), 'utf8'), 'x');
  assert.equal(fs.readlinkSync(path.join(recursosDe(montado), '..', 'Atalho')), 'MacOS');
});

test('montar de novo sobre uma pasta que já existe não falha', () => {
  const c = cenario(TRES);
  montar(c);
  assert.doesNotThrow(() => montar(c));
});

test('sem uma das ferramentas obrigatórias no Mac, a montagem recusa e diz qual falta, em vez de seguir sem aparelho', () => {
  const c = cenario(['iproxy', 'ideviceinfo']);
  assert.throws(() => montar(c), /faltam no Mac de prova .*idevice_id/);
  assert.equal(fs.existsSync(c.destino), false);
});

test('a ideviceinstaller é opcional: sem ela a montagem segue e não deixa link quebrado', () => {
  const c = cenario(TRES);
  const bin = path.join(recursosDe(montar(c)), 'ios-tools', 'bin');
  assert.deepEqual(fs.readdirSync(bin).sort(), [...TRES].sort());
});

test('o roteiro monta o Electron no Mac e só no Mac, e a conferência de "nenhum iPhone conectado" não mudou', () => {
  const fonte = fs.readFileSync(path.join(__dirname, '..', 'roteiros', '562', 'aparelho.js'), 'utf8');
  assert.match(fonte, /process\.platform !== 'darwin'\) return eletron\(\)/);
  assert.match(fonte, /spawn\(binario, args/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'roteiros', '562', 'conferir.js'), 'utf8'), /!depois\.aparelhos\.some\(\(aparelho\) => aparelho\.ios\)\) problemas\.push\('nenhum iPhone conectado/);
});
