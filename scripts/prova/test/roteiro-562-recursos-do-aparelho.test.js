'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { iosTool } = require('../../../app/electron/services/tool-paths');
const { eletronComAsFerramentasDoMac } = require('../roteiros/562/recursos-do-aparelho');
const { eletronDoApp, verNoApp } = require('../roteiros/562/aparelho');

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

function comPlataforma(plataforma, eletronCru, corpo) {
  const original = Object.getOwnPropertyDescriptor(process, 'platform');
  const eletronAntes = process.env.NOVA_PROVA_ELECTRON;
  Object.defineProperty(process, 'platform', { value: plataforma });
  process.env.NOVA_PROVA_ELECTRON = eletronCru;
  try {
    return corpo();
  } finally {
    Object.defineProperty(process, 'platform', original);
    if (eletronAntes === undefined) delete process.env.NOVA_PROVA_ELECTRON; else process.env.NOVA_PROVA_ELECTRON = eletronAntes;
  }
}

test('fora do Mac, o roteiro abre o Electron que já tinha, sem montar cópia', () => {
  const c = cenario(TRES);
  const pasta = path.join(c.raiz, 'trabalho');
  const escolhido = comPlataforma('linux', c.binario, () => eletronDoApp(pasta));
  assert.equal(escolhido, c.binario);
  assert.equal(fs.existsSync(pasta), false);
});

test('no Mac, o roteiro abre a cópia com ios-tools e nunca o Electron cru', () => {
  const c = cenario(TRES);
  const pasta = path.join(c.raiz, 'trabalho');
  const escolhido = comPlataforma('darwin', c.binario, () => eletronDoApp(pasta, { pastas: [c.brew] }));
  assert.notEqual(escolhido, c.binario);
  assert.ok(escolhido.startsWith(path.join(pasta, 'eletron') + path.sep));
  const achado = iosTool('idevice_id', { platform: 'darwin', resourcesPath: recursosDe(escolhido) });
  assert.doesNotThrow(() => fs.accessSync(achado, fs.constants.X_OK));
});

test('o roteiro roda o binário que recebe e não o Electron cru', async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'ver-562-'));
  const programa = (rotulo) => {
    const arquivo = path.join(raiz, rotulo);
    fs.writeFileSync(arquivo, `#!/bin/sh\nwhile [ "$1" != "--saida" ]; do shift; done\nmkdir -p "$2"\necho '{"rodou":"${rotulo}"}' > "$2/head-aparelho.json"\n`, { mode: 0o755 });
    return arquivo;
  };
  const montado = programa('montado');
  const cru = programa('cru');
  const lido = await comPlataforma('linux', cru, () => verNoApp({ lado: 'head', raiz, pasta: path.join(raiz, 'trabalho'), binario: montado }));
  assert.deepEqual(lido, { rodou: 'montado' });
});

test('a conferência de "nenhum iPhone conectado" não mudou', () => {
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'roteiros', '562', 'conferir.js'), 'utf8'), /!depois\.aparelhos\.some\(\(aparelho\) => aparelho\.ios\)\) problemas\.push\('nenhum iPhone conectado/);
});

function condutorQueAnotaOsArgumentos(raiz) {
  const arquivo = path.join(raiz, 'anota');
  fs.writeFileSync(arquivo, `#!/bin/sh\nargs="$*"\nwhile [ "$1" != "--saida" ]; do shift; done\nmkdir -p "$2"\nprintf '{"argumentos":"%s"}' "$args" > "$2/head-aparelho.json"\n`, { mode: 0o755 });
  return arquivo;
}

async function comOsDadosDoDono(pasta, corpo) {
  const antes = process.env.NOVA_PROVA_DADOS_DO_DONO;
  process.env.NOVA_PROVA_DADOS_DO_DONO = pasta;
  try {
    return await corpo();
  } finally {
    if (antes === undefined) delete process.env.NOVA_PROVA_DADOS_DO_DONO; else process.env.NOVA_PROVA_DADOS_DO_DONO = antes;
  }
}

test('no Mac, o condutor recebe o preparo do iPhone do Nova do dono, que faz o cartão mostrar "Abrir controle"', async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'preparo-562-'));
  const dono = path.join(raiz, 'nova_dsktp');
  fs.mkdirSync(path.join(dono, 'physical_mobile'), { recursive: true });
  fs.writeFileSync(path.join(dono, 'physical_mobile', 'iphone-hosts.json'), '{"00008000":"ab"}');
  const binario = condutorQueAnotaOsArgumentos(raiz);
  const lido = await comOsDadosDoDono(dono, () => comPlataforma('darwin', binario, () => verNoApp({ lado: 'head', raiz, pasta: path.join(raiz, 'trabalho'), binario })));
  assert.ok(lido.argumentos.includes(`--preparo ${path.join(dono, 'physical_mobile', 'iphone-hosts.json')}`), lido.argumentos);
});

test('no Mac, sem o iPhone preparado no Nova do dono, o roteiro para dizendo que o cartão mostraria "Conectar"', async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'preparo-562-'));
  const binario = condutorQueAnotaOsArgumentos(raiz);
  const rodada = comOsDadosDoDono(path.join(raiz, 'sem-nova'), () => comPlataforma('darwin', binario, () => verNoApp({ lado: 'head', raiz, pasta: path.join(raiz, 'trabalho'), binario })));
  await assert.rejects(rodada, /o iPhone não foi preparado no Nova deste Mac .*iphone-hosts\.json.*"Conectar"/);
  assert.equal(fs.existsSync(path.join(raiz, 'trabalho', 'saida', 'head-aparelho.json')), false);
});

test('fora do Mac, o condutor não recebe preparo', async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'preparo-562-'));
  const binario = condutorQueAnotaOsArgumentos(raiz);
  const lido = await comPlataforma('linux', binario, () => verNoApp({ lado: 'head', raiz, pasta: path.join(raiz, 'trabalho'), binario }));
  assert.ok(!lido.argumentos.includes('--preparo'), lido.argumentos);
});
