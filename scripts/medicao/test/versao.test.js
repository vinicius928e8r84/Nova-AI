'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { criarVersoes, cacheDoNpm, comandoDoNpm, NaoDeu } = require('../versao');
const { principal } = require('../abertura');

const GIGA = 1024 ** 3;
const COM_ESPACO = () => ({ bavail: 10 * GIGA, bsize: 1 });

function gitNoTeste(pasta, ...argumentos) {
  const resposta = spawnSync('git', ['-C', pasta, ...argumentos], { encoding: 'utf8' });
  assert.equal(resposta.status, 0, resposta.stderr);
  return resposta.stdout.trim();
}

function gravarApp(raiz, versaoDoEletron) {
  fs.mkdirSync(path.join(raiz, 'app'), { recursive: true });
  fs.writeFileSync(path.join(raiz, 'app', 'package.json'), JSON.stringify({ devDependencies: { electron: versaoDoEletron } }));
}

function repositorioDeTeste(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-versao-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const raiz = path.join(base, 'repo');
  const temporaria = path.join(base, 'tmp');
  fs.mkdirSync(raiz);
  fs.mkdirSync(temporaria);
  gitNoTeste(raiz, 'init', '-q');
  gitNoTeste(raiz, 'config', 'user.email', 'teste@exemplo.invalid');
  gitNoTeste(raiz, 'config', 'user.name', 'teste');
  gravarApp(raiz, '34.5.8');
  fs.writeFileSync(path.join(raiz, 'app', 'versao.txt'), 'antiga');
  gitNoTeste(raiz, 'add', '.');
  gitNoTeste(raiz, 'commit', '-q', '-m', 'antiga');
  const antigo = gitNoTeste(raiz, 'rev-parse', 'HEAD');
  gravarApp(raiz, '35.0.0');
  gitNoTeste(raiz, 'commit', '-q', '-am', 'outro electron');
  const outroEletron = gitNoTeste(raiz, 'rev-parse', 'HEAD');
  gravarApp(raiz, '34.5.8');
  fs.writeFileSync(path.join(raiz, 'app', 'versao.txt'), 'atual');
  gitNoTeste(raiz, 'commit', '-q', '-am', 'atual');
  return { raiz, temporaria, antigo, outroEletron };
}

function executorComNpmFalso(chamadasDoNpm, respostaDoNpm = { status: 0, stdout: '' }) {
  return (programa, argumentos, opcoes) => {
    if (programa !== 'npm') return spawnSync(programa, argumentos, opcoes);
    chamadasDoNpm.push({ argumentos, cwd: opcoes.cwd, env: opcoes.env, versao: fs.readFileSync(path.join(opcoes.cwd, 'versao.txt'), 'utf8') });
    fs.mkdirSync(path.join(opcoes.cwd, 'node_modules', 'algum-pacote'), { recursive: true });
    return respostaDoNpm;
  };
}

const worktrees = raiz => gitNoTeste(raiz, 'worktree', 'list', '--porcelain').split('\n').filter(linha => linha.startsWith('worktree ')).length;

test('monta o commit pedido numa pasta temporária, instala com o cache do npm do usuário sem baixar o Electron, e desmontar apaga tudo', t => {
  const { raiz, temporaria, antigo } = repositorioDeTeste(t);
  const chamadasDoNpm = [];
  const versoes = criarVersoes({ raiz, temporaria, executar: executorComNpmFalso(chamadasDoNpm), statfs: COM_ESPACO, plataforma: 'darwin', casa: '~' });
  const versao = versoes.montar(antigo.slice(0, 7), { appAtual: path.join(raiz, 'app') });
  assert.equal(versao.commit, antigo);
  assert.equal(versao.pasta, path.join(temporaria, `nova-medicao-${antigo.slice(0, 12)}`));
  assert.equal(fs.readFileSync(path.join(versao.app, 'versao.txt'), 'utf8'), 'antiga');
  assert.equal(chamadasDoNpm.length, 1);
  assert.deepEqual(chamadasDoNpm[0].argumentos, ['ci', '--no-audit', '--no-fund']);
  assert.equal(chamadasDoNpm[0].cwd, versao.app);
  assert.equal(chamadasDoNpm[0].versao, 'antiga');
  assert.equal(chamadasDoNpm[0].env.npm_config_cache, '~/.npm');
  assert.equal(chamadasDoNpm[0].env.ELECTRON_SKIP_BINARY_DOWNLOAD, '1');
  assert.equal(worktrees(raiz), 2);
  versoes.desmontar(versao.pasta);
  assert.equal(fs.existsSync(versao.pasta), false);
  assert.equal(worktrees(raiz), 1);
});

test('sem 2,5 GB livres não monta nada e diz quanto há livre', t => {
  const { raiz, temporaria, antigo } = repositorioDeTeste(t);
  const chamadasDoNpm = [];
  const versoes = criarVersoes({ raiz, temporaria, executar: executorComNpmFalso(chamadasDoNpm), statfs: () => ({ bavail: 1.2 * GIGA, bsize: 1 }), plataforma: 'win32', casa: '%USERPROFILE%' });
  assert.throws(() => versoes.montar(antigo, { appAtual: path.join(raiz, 'app') }), erro => erro instanceof NaoDeu && erro.message === `espaço livre em ${temporaria}: 1,2 GB; montar outra versão do app pede 2,5 GB`);
  assert.deepEqual(chamadasDoNpm, []);
  assert.deepEqual(fs.readdirSync(temporaria), []);
  assert.equal(worktrees(raiz), 1);
});

test('commit com outro Electron, commit que não existe e npm que falha não deixam pasta para trás', t => {
  const { raiz, temporaria, antigo, outroEletron } = repositorioDeTeste(t);
  const appAtual = path.join(raiz, 'app');
  const semNpm = criarVersoes({ raiz, temporaria, executar: executorComNpmFalso([]), statfs: COM_ESPACO, plataforma: 'linux', casa: '~' });
  assert.throws(() => semNpm.montar(outroEletron, { appAtual }), erro => erro instanceof NaoDeu && erro.message === `o commit ${outroEletron} pede o Electron 35.0.0 e o app de agora tem o 34.5.8`);
  assert.throws(() => semNpm.montar('naoexiste123', { appAtual }), erro => erro instanceof NaoDeu && erro.message === 'o commit naoexiste123 não existe neste clone');
  const npmQuebrado = criarVersoes({ raiz, temporaria, executar: executorComNpmFalso([], { status: 1, stdout: '', stderr: 'ERESOLVE' }), statfs: COM_ESPACO, plataforma: 'linux', casa: '~' });
  assert.throws(() => npmQuebrado.montar(antigo, { appAtual }), /npm ci --no-audit --no-fund saiu com 1: ERESOLVE/);
  assert.deepEqual(fs.readdirSync(temporaria), []);
  assert.equal(worktrees(raiz), 1);
});

test('uma pasta que sobrou de uma rodada interrompida é apagada antes de montar de novo', t => {
  const { raiz, temporaria, antigo } = repositorioDeTeste(t);
  const sobra = path.join(temporaria, `nova-medicao-${antigo.slice(0, 12)}`, 'app', 'node_modules');
  fs.mkdirSync(sobra, { recursive: true });
  const versoes = criarVersoes({ raiz, temporaria, executar: executorComNpmFalso([]), statfs: COM_ESPACO, plataforma: 'linux', casa: '~' });
  const versao = versoes.montar(antigo, { appAtual: path.join(raiz, 'app') });
  assert.equal(fs.readFileSync(path.join(versao.app, 'versao.txt'), 'utf8'), 'antiga');
  versoes.desmontar(versao.pasta);
  assert.deepEqual(fs.readdirSync(temporaria), []);
});

test('o cache do npm e o npm de cada sistema', () => {
  assert.equal(cacheDoNpm('win32', '%USERPROFILE%'), '%USERPROFILE%\\AppData\\Local\\npm-cache');
  assert.equal(cacheDoNpm('darwin', '~'), '~/.npm');
  assert.deepEqual(comandoDoNpm('win32', 'C:\\Program Files\\nodejs\\node.exe'), ['C:\\Program Files\\nodejs\\node.exe', 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js']);
  assert.deepEqual(comandoDoNpm('darwin', '/usr/local/bin/node'), ['npm']);
});

test('--commit desmonta a versão mesmo quando a medição não termina', async t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-versao-medida-'));
  const pasta = path.join(base, 'versao');
  fs.mkdirSync(path.join(pasta, 'app'), { recursive: true });
  const temporariaOriginal = { TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, TMP: process.env.TMP };
  Object.assign(process.env, { TMPDIR: base, TEMP: base, TMP: base });
  t.after(() => {
    for (const [nome, valor] of Object.entries(temporariaOriginal)) {
      if (valor === undefined) delete process.env[nome];
      else process.env[nome] = valor;
    }
    fs.rmSync(base, { recursive: true, force: true });
  });
  const chamadas = [];
  const versoes = {
    montar: (ref, { appAtual }) => { chamadas.push(['montar', ref, appAtual]); return { pasta, app: path.join(pasta, 'app') }; },
    desmontar: alvo => { chamadas.push(['desmontar', alvo]); fs.rmSync(alvo, { recursive: true, force: true }); },
  };
  const argumentos = ['--commit', '9281915', '--app', path.join(pasta, 'atual'), '--eletron', process.execPath, '--rodadas', '1', '--aquecimento', '0', '--limite', '0'];
  await assert.rejects(principal(argumentos, () => versoes), /a abertura não terminou em 0 ms/);
  assert.deepEqual(chamadas, [['montar', '9281915', path.join(pasta, 'atual')], ['desmontar', pasta]]);
});
