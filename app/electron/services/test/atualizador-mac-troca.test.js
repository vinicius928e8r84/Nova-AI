'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { localizarAppInstalado, extrairPacote, iniciarTroca, lerFalhaDaTroca } = require('../atualizador-mac-troca');

const SCRIPT = path.join(__dirname, '..', 'atualizador-mac-troca.sh');

function comPastaTemporaria(corpo) {
  return async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-troca-'));
    try {
      await corpo(pasta);
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  };
}

function criarApp(pasta, nome, conteudo) {
  const app = path.join(pasta, nome);
  fs.mkdirSync(path.join(app, 'Contents'), { recursive: true });
  fs.writeFileSync(path.join(app, 'Contents', 'versao.txt'), conteudo);
  return app;
}

const lerVersao = (app) => fs.readFileSync(path.join(app, 'Contents', 'versao.txt'), 'utf8');

test('localizarAppInstalado sobe do executável até o .app e recusa o que não é um .app', () => {
  assert.strictEqual(localizarAppInstalado('/Applications/Nova AI.app/Contents/MacOS/Nova AI'), '/Applications/Nova AI.app');
  assert.throws(() => localizarAppInstalado('/opt/electron/dist/electron'), { code: 'NOVA_APP_NAO_ACHADO', message: 'Não achei o Encenario instalado para trocar pela versão nova. A atualização foi cancelada.' });
});

test('extrairPacote extrai ao lado do app, acha o único .app e apaga pastas de trabalho antigas', comPastaTemporaria(async (pasta) => {
  const appAtual = criarApp(pasta, 'Nova AI.app', 'antiga');
  fs.mkdirSync(path.join(pasta, '.nova-atualizacao-0.9.0'));
  fs.mkdirSync(path.join(pasta, 'Outra Pasta'));
  const chamadas = [];
  const executar = async (programa, argumentos) => {
    chamadas.push([programa, ...argumentos]);
    criarApp(argumentos[3], 'Nova AI.app', 'nova');
    fs.mkdirSync(path.join(argumentos[3], '__MACOSX'));
  };
  const { trabalho, appNovo } = await extrairPacote({ zip: '/tmp/pacote.zip', appAtual, versao: '1.2.0', executar });
  assert.strictEqual(trabalho, path.join(pasta, '.nova-atualizacao-1.2.0'));
  assert.strictEqual(appNovo, path.join(trabalho, 'extraido', 'Nova AI.app'));
  assert.deepStrictEqual(chamadas, [['/usr/bin/ditto', '-x', '-k', '/tmp/pacote.zip', path.join(trabalho, 'extraido')]]);
  assert.strictEqual(lerVersao(appNovo), 'nova');
  assert.deepStrictEqual(fs.readdirSync(pasta).sort(), ['.nova-atualizacao-1.2.0', 'Nova AI.app', 'Outra Pasta']);
}));

test('extrairPacote recusa pacote sem app ou com dois apps e não deixa a pasta de trabalho', comPastaTemporaria(async (pasta) => {
  const appAtual = criarApp(pasta, 'Nova AI.app', 'antiga');
  const semApp = async (_, argumentos) => fs.mkdirSync(argumentos[3], { recursive: true });
  const comDois = async (_, argumentos) => {
    criarApp(argumentos[3], 'A.app', 'a');
    criarApp(argumentos[3], 'B.app', 'b');
  };
  for (const executar of [semApp, comDois]) {
    await assert.rejects(extrairPacote({ zip: 'x.zip', appAtual, versao: '1.2.0', executar }), { code: 'NOVA_PACOTE_INVALIDO', message: 'O pacote da atualização não tem um app só e foi recusado. O Encenario continua como estava.' });
    assert.deepStrictEqual(fs.readdirSync(pasta), ['Nova AI.app']);
  }
  const quebrado = async () => { throw new Error('ditto falhou'); };
  await assert.rejects(extrairPacote({ zip: 'x.zip', appAtual, versao: '1.2.0', executar: quebrado }), { message: 'ditto falhou' });
  assert.deepStrictEqual(fs.readdirSync(pasta), ['Nova AI.app']);
}));

test('extrairPacote avisa em português quando a pasta do app não aceita escrita', async () => {
  await assert.rejects(
    extrairPacote({ zip: 'x.zip', appAtual: path.join(os.tmpdir(), 'nova-pasta-que-nao-existe', 'Nova AI.app'), versao: '1.2.0', executar: async () => {} }),
    { code: 'NOVA_SEM_PERMISSAO', message: /^Sem permissão para trocar o Encenario na pasta .+\. Baixe a versão nova e arraste para Aplicativos\.$/ },
  );
});

test('iniciarTroca copia o script para a pasta de trabalho e o entrega ao launchd, fora do processo do app', comPastaTemporaria(async (pasta) => {
  const trabalho = path.join(pasta, 'trabalho');
  fs.mkdirSync(trabalho);
  const chamadas = [];
  const executar = (...args) => chamadas.push(args);
  iniciarTroca({ pid: 4321, appAtual: '/A/Nova.app', appNovo: '/A/novo/Nova.app', trabalho, pastaDeDados: '/dados', executar });
  assert.deepStrictEqual(chamadas, [
    ['/bin/launchctl', ['submit', '-l', 'com.nova.atualizacao.troca.4321', '--', '/bin/sh', path.join(trabalho, 'troca.sh'), '4321', '/A/Nova.app', '/A/novo/Nova.app', trabalho, '/dados/atualizacao-falhou.txt', 'com.nova.atualizacao.troca.4321'], { stdio: 'ignore' }],
  ]);
  assert.strictEqual(fs.readFileSync(path.join(trabalho, 'troca.sh'), 'utf8'), fs.readFileSync(SCRIPT, 'utf8'));
}));

test('iniciarTroca deixa o erro subir quando o launchd recusa a tarefa, para o app não fechar sem troca', comPastaTemporaria(async (pasta) => {
  const trabalho = path.join(pasta, 'trabalho');
  fs.mkdirSync(trabalho);
  const recusa = () => { throw new Error('launchctl recusou'); };
  assert.throws(() => iniciarTroca({ pid: 1, appAtual: '/A/Nova.app', appNovo: '/A/novo/Nova.app', trabalho, pastaDeDados: '/dados', executar: recusa }), { message: 'launchctl recusou' });
}));

test('lerFalhaDaTroca devolve a mensagem uma vez só e apaga o arquivo', comPastaTemporaria(async (pasta) => {
  assert.strictEqual(lerFalhaDaTroca(pasta), null);
  fs.writeFileSync(path.join(pasta, 'atualizacao-falhou.txt'), 'deu ruim\n');
  assert.strictEqual(lerFalhaDaTroca(pasta), 'deu ruim');
  assert.strictEqual(lerFalhaDaTroca(pasta), null);
}));

function prepararCenarioDoScript(pasta, { comNovo = true, nomeAtual = 'Nova AI.app', nomeNovo = 'Nova AI.app' } = {}) {
  const appAtual = criarApp(pasta, nomeAtual, 'antiga');
  const trabalho = path.join(pasta, '.nova-atualizacao-1.2.0');
  const appNovo = path.join(trabalho, 'extraido', nomeNovo);
  if (comNovo) criarApp(path.join(trabalho, 'extraido'), nomeNovo, 'nova');
  else fs.mkdirSync(trabalho, { recursive: true });
  const ferramentas = path.join(pasta, 'ferramentas');
  fs.mkdirSync(ferramentas);
  const registro = path.join(pasta, 'registro.txt');
  for (const nome of ['open', 'xattr', 'launchctl']) {
    fs.writeFileSync(path.join(ferramentas, nome), `#!/bin/sh\necho "${nome} $@ :: $(cat "${appAtual}/Contents/versao.txt")" >> "${registro}"\n`, { mode: 0o755 });
  }
  return { appAtual, appNovo, trabalho, ferramentas, registro, arquivoDeFalha: path.join(pasta, 'falha.txt') };
}

const ROTULO = 'com.nova.atualizacao.troca.teste';

function rodarOScript({ appAtual, appNovo, trabalho, ferramentas, arquivoDeFalha }) {
  const terminado = spawnSync(process.execPath, ['-e', '']);
  return spawnSync('/bin/sh', [SCRIPT, String(terminado.pid || 99999999), appAtual, appNovo, trabalho, arquivoDeFalha, ROTULO], {
    env: { ...process.env, PATH: `${ferramentas}:${process.env.PATH}` },
    encoding: 'utf8',
    timeout: 20000,
  });
}

test('o script troca o app depois que o processo fechou, tira a quarentena, reabre a versão nova e limpa', comPastaTemporaria(async (pasta) => {
  const cenario = prepararCenarioDoScript(pasta);
  const resultado = rodarOScript(cenario);
  assert.strictEqual(resultado.status, 0, resultado.stderr);
  assert.strictEqual(lerVersao(cenario.appAtual), 'nova');
  assert.strictEqual(fs.existsSync(cenario.trabalho), false);
  assert.strictEqual(fs.existsSync(cenario.arquivoDeFalha), false);
  assert.deepStrictEqual(fs.readFileSync(cenario.registro, 'utf8').trim().split('\n'), [
    `xattr -dr com.apple.quarantine ${cenario.appAtual} :: nova`,
    `open ${cenario.appAtual} :: nova`,
    `launchctl remove ${ROTULO} :: nova`,
  ]);
}));

test('o pacote do Encenario.app atualiza o Nova AI Mac.app no mesmo caminho, sem renomear e sem deixar o Encenario.app ao lado', comPastaTemporaria(async (pasta) => {
  const cenario = prepararCenarioDoScript(pasta, { nomeAtual: 'Nova AI Mac.app', nomeNovo: 'Encenario.app' });
  const resultado = rodarOScript(cenario);
  assert.strictEqual(resultado.status, 0, resultado.stderr);
  assert.strictEqual(cenario.appAtual, path.join(pasta, 'Nova AI Mac.app'));
  assert.strictEqual(lerVersao(cenario.appAtual), 'nova');
  assert.deepStrictEqual(fs.readdirSync(pasta).filter((nome) => nome.endsWith('.app')), ['Nova AI Mac.app']);
}));

test('o script espera o processo do app fechar antes de trocar', comPastaTemporaria(async (pasta) => {
  const cenario = prepararCenarioDoScript(pasta);
  const vivo = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 2500)'], { stdio: 'ignore' });
  const inicio = Date.now();
  const resultado = await new Promise((resolver) => {
    const filho = spawn('/bin/sh', [SCRIPT, String(vivo.pid), cenario.appAtual, cenario.appNovo, cenario.trabalho, cenario.arquivoDeFalha, ROTULO], {
      env: { ...process.env, PATH: `${cenario.ferramentas}:${process.env.PATH}` },
      stdio: 'ignore',
    });
    filho.on('exit', resolver);
  });
  assert.strictEqual(resultado, 0);
  assert.ok(Date.now() - inicio >= 2000, 'trocou antes de o app fechar');
  assert.strictEqual(lerVersao(cenario.appAtual), 'nova');
}));

test('se a versão nova não está no lugar, o script volta a abrir a antiga e deixa a mensagem em português', comPastaTemporaria(async (pasta) => {
  const cenario = prepararCenarioDoScript(pasta, { comNovo: false });
  const resultado = rodarOScript(cenario);
  assert.strictEqual(resultado.status, 1);
  assert.strictEqual(lerVersao(cenario.appAtual), 'antiga');
  assert.strictEqual(fs.existsSync(cenario.trabalho), false);
  assert.strictEqual(fs.readFileSync(cenario.arquivoDeFalha, 'utf8').trim(), 'Não consegui colocar a versão nova no lugar. O app continua como estava.');
  assert.deepStrictEqual(fs.readFileSync(cenario.registro, 'utf8').trim().split('\n'), [`open ${cenario.appAtual} :: antiga`, `launchctl remove ${ROTULO} :: antiga`]);
}));

test('se o app não fecha em 120 s, o script desiste sem trocar e deixa a mensagem com o nome Encenario', comPastaTemporaria(async (pasta) => {
  const cenario = prepararCenarioDoScript(pasta);
  fs.writeFileSync(path.join(cenario.ferramentas, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const resultado = spawnSync('/bin/sh', [SCRIPT, String(process.pid), cenario.appAtual, cenario.appNovo, cenario.trabalho, cenario.arquivoDeFalha, ROTULO], {
    env: { ...process.env, PATH: `${cenario.ferramentas}:${process.env.PATH}` },
    encoding: 'utf8',
    timeout: 20000,
  });
  assert.strictEqual(resultado.status, 1);
  assert.strictEqual(lerVersao(cenario.appAtual), 'antiga');
  assert.strictEqual(fs.existsSync(cenario.trabalho), false);
  assert.strictEqual(fs.readFileSync(cenario.arquivoDeFalha, 'utf8').trim(), 'O Encenario não fechou a tempo e a atualização não foi instalada. O app continua como estava.');
  assert.deepStrictEqual(fs.readFileSync(cenario.registro, 'utf8').trim().split('\n'), [`launchctl remove ${ROTULO} :: antiga`]);
}));

test('se a versão nova não abre, o script devolve a antiga ao lugar', comPastaTemporaria(async (pasta) => {
  const cenario = prepararCenarioDoScript(pasta);
  fs.writeFileSync(path.join(cenario.ferramentas, 'open'), `#!/bin/sh\nif [ "$(cat "${cenario.appAtual}/Contents/versao.txt")" = nova ]; then exit 1; fi\necho "open $@ :: antiga" >> "${cenario.registro}"\n`, { mode: 0o755 });
  const resultado = rodarOScript(cenario);
  assert.strictEqual(resultado.status, 1);
  assert.strictEqual(lerVersao(cenario.appAtual), 'antiga');
  assert.strictEqual(fs.existsSync(cenario.trabalho), false);
  assert.strictEqual(fs.readFileSync(cenario.arquivoDeFalha, 'utf8').trim(), 'A versão nova não abriu. Voltei para a versão anterior.');
}));
