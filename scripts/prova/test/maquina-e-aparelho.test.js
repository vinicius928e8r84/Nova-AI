'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const { criarAparelho, mascarar } = require('../aparelho');
const { comandoRemoto, criarMaquina, programaNoWindows } = require('../maquina');

const pronto = { codigo: 0, saida: '', erro: '' };

test('comandoRemoto: cada argumento vai entre aspas simples, inclusive o que tem aspas e espaços', () => {
  const comando = comandoRemoto(['node', '-e', "console.log('a b')"], { cwd: '/tmp/pasta com espaço', env: { UM: "x'y" } });
  assert.equal(comando, `export PATH=/opt/homebrew/bin:$PATH; cd '/tmp/pasta com espaço' && env UM='x'\\''y' 'node' '-e' 'console.log('\\''a b'\\'')'`);
  assert.throws(() => comandoRemoto(['x'], { env: { 'A;B': '1' } }), /nome de variável inválido/);
});

test('mac: executar roda por ssh no fm-mac com o comando quoteado e a entrada pedida', async () => {
  const chamadas = [];
  const maquina = criarMaquina('mac', { rodarProcesso: async (...argumentos) => { chamadas.push(argumentos); return pronto; } });
  await maquina.executar(['git', 'status'], { cwd: '/tmp/x', entrada: 'dado\n' });
  assert.equal(chamadas[0][0], 'ssh');
  assert.equal(chamadas[0][1][0], 'fm-mac');
  assert.match(chamadas[0][1][1], /cd '\/tmp\/x' && env 'git' 'status'$/);
  assert.equal(chamadas[0][2].entrada, 'dado\n');
});

function iniciarFalso(linhas) {
  const filhos = [];
  const iniciar = (comando, args, opcoes) => {
    const filho = new EventEmitter();
    filho.opcoes = opcoes;
    filho.stdout = new EventEmitter();
    filho.stdin = { fechado: false, end() { this.fechado = true; } };
    filho.morto = false;
    filho.kill = () => { filho.morto = true; };
    filho.args = [comando, ...args];
    filhos.push(filho);
    setImmediate(() => linhas.forEach(linha => filho.stdout.emit('data', linha)));
    return filho;
  };
  return { filhos, iniciar };
}

test('mac: travar segura o lockf do lote por uma conexão só e destravar fecha a entrada dela', async () => {
  const { filhos, iniciar } = iniciarFalso(['TRAVA', 'DO\n']);
  const maquina = criarMaquina('mac', { iniciar, rodarProcesso: async () => pronto });
  await maquina.travar();
  assert.equal(filhos.length, 1);
  assert.match(filhos[0].args[2], /^lockf -t 3600 \/tmp\/fm-mac\.lock sh -c /);
  assert.equal(filhos[0].stdin.fechado, false);
  maquina.destravar();
  assert.equal(filhos[0].stdin.fechado, true);
});

test('mac: se o lockf desiste antes de travar, travar falha dizendo qual lock', async () => {
  const { filhos, iniciar } = iniciarFalso([]);
  const maquina = criarMaquina('mac', { iniciar, rodarProcesso: async () => pronto, espera: 1 });
  const espera = maquina.travar();
  setImmediate(() => filhos[0].emit('close', 75));
  await assert.rejects(espera, /lock \/tmp\/fm-mac\.lock do Mac não foi obtido em 1s/);
});

test('windows: travar pega a trava da VPS por ssh sem entrada em pipe, só segue depois do TRAVADO, e destravar mata a sessão', async () => {
  const { filhos, iniciar } = iniciarFalso(['TRAVA', 'DO\n']);
  const maquina = criarMaquina('windows', { iniciar, rodarProcesso: async () => pronto });
  await maquina.travar();
  assert.equal(filhos.length, 1);
  assert.deepEqual(filhos[0].args.slice(0, 2), ['ssh', 'vps']);
  assert.match(filhos[0].args[2], /^flock -w 3600 \/tmp\/iphone8-pc\.lock sh -c /);
  assert.equal(filhos[0].opcoes.stdio[0], 'ignore');
  assert.equal(filhos[0].morto, false);
  maquina.destravar();
  assert.equal(filhos[0].morto, true);
});

function sshDoWindowsFalso() {
  const filhos = [];
  const iniciar = (comando, args, opcoes = {}) => {
    const filho = new EventEmitter();
    filho.stdout = new EventEmitter();
    filho.kill = () => { filho.morto = true; };
    filho.remotoSolto = false;
    filhos.push(filho);
    const entradaEmPipe = (opcoes.stdio || [])[0] !== 'ignore';
    const remotoEsperaOFimDaEntrada = args[1].includes('cat >/dev/null');
    setImmediate(() => {
      if (entradaEmPipe) return;
      filho.stdout.emit('data', 'TRAVADO\n');
      filho.remotoSolto = remotoEsperaOFimDaEntrada;
    });
    return filho;
  };
  return { filhos, iniciar };
}

test('windows: com o ssh do Windows (sem saída se a entrada é pipe) e o remoto que solta a trava no fim da entrada, a trava vem e segue presa até destravar', async () => {
  const { filhos, iniciar } = sshDoWindowsFalso();
  const maquina = criarMaquina('windows', { iniciar, rodarProcesso: async () => pronto, margem: 0.2 });
  await maquina.travar();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(filhos[0].remotoSolto, false);
  maquina.destravar();
  assert.equal(filhos[0].morto, true);
});

test('windows: se o ssh não diz nada dentro do tempo limite, travar mata o ssh e falha em português dizendo o tempo', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { filhos, iniciar } = iniciarFalso([]);
  const maquina = criarMaquina('windows', { iniciar, rodarProcesso: async () => pronto });
  const espera = maquina.travar();
  t.mock.timers.tick(3630 * 1000);
  await assert.rejects(espera, /trava \/tmp\/iphone8-pc\.lock da VPS não foi obtida: nada chegou em 3630s \(3600s de espera mais 30s para conectar\)/);
  assert.equal(filhos[0].morto, true);
});

test('windows: se o flock desiste antes de travar, travar falha dizendo qual trava, e destravar sem trava não faz nada', async () => {
  const { filhos, iniciar } = iniciarFalso([]);
  const maquina = criarMaquina('windows', { iniciar, rodarProcesso: async () => pronto, espera: 1 });
  const espera = maquina.travar();
  setImmediate(() => filhos[0].emit('close', 1));
  await assert.rejects(espera, /trava \/tmp\/iphone8-pc\.lock da VPS não foi obtida em 1s/);
  maquina.destravar();
  assert.equal(filhos[0].morto, false);
});

test('windows: executar roda local com o ambiente isolado por cima do atual, e a plataforma desconhecida falha', async () => {
  const chamadas = [];
  const maquina = criarMaquina('windows', { rodarProcesso: async (...argumentos) => { chamadas.push(argumentos); return pronto; }, ambiente: { APPDATA: 'C:\\temporario\\Roaming' }, perfilDoUsuario: () => 'C:\\Users\\usuario' });
  await maquina.executar(['node', '-v'], { cwd: 'C:\\x', env: { NOVA: '1' } });
  assert.deepEqual(chamadas[0].slice(0, 2), ['node', ['-v']]);
  assert.equal(chamadas[0][2].env.NOVA, '1');
  assert.equal(chamadas[0][2].env.APPDATA, 'C:\\temporario\\Roaming');
  assert.equal(maquina.dadosDoDono(), 'C:\\Users\\usuario\\AppData\\Roaming\\nova_dsktp');
  assert.throws(() => criarMaquina('linux'), /plataforma desconhecida/);
});

test('windows: npm e npx rodam pelo node, porque o spawn sem shell não acha o npm.cmd', () => {
  const node = 'C:\\Program Files\\nodejs\\node.exe';
  assert.deepEqual(programaNoWindows(['npm', 'ci'], node), [node, 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js', 'ci']);
  assert.deepEqual(programaNoWindows(['npx', 'x'], node)[1], 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npx-cli.js');
  assert.deepEqual(programaNoWindows(['node', '-v'], node), ['node', '-v']);
});

test('mascarar tira a senha, o upstream e a URL do proxy do que sai do aparelho', () => {
  const texto = 'on upstream=host.exemplo:1002 uid=0 socks5://host.exemplo:1002:usuario:segredo senha=abc123';
  assert.equal(mascarar(texto, ['abc123']), 'on upstream=*** uid=0 socks://*** senha=***');
});

test('aparelho: a senha do sudo vai só na entrada do ssh, nunca nos argumentos, e a resposta sai mascarada', async () => {
  const chamadas = [];
  const maquina = { iphone: { porta: 2222, identidade: '.ssh/id', conhecidos: '.ssh/conhecidos', sudo: '.config/sudo' }, executar: async (argv, opcoes) => { chamadas.push({ argv, opcoes }); return { codigo: 0, saida: 'eco: s3gredo', erro: '' }; } };
  const aparelho = criarAparelho({ maquina, home: '/casa/mac', arquivoDaSenha: '/qualquer', leitor: () => 's3gredo\n' });
  const resposta = await aparelho.ssh(['dpkg', '-i', '/var/mobile/x.deb'], { sudo: true });
  assert.equal(chamadas[0].opcoes.entrada, 's3gredo\n');
  assert.ok(!chamadas[0].argv.join(' ').includes('s3gredo'));
  assert.match(chamadas[0].argv.at(-1), /^PATH=\S+ \/var\/jb\/usr\/bin\/sudo -S -p '' 'dpkg' '-i' '\/var\/mobile\/x\.deb'$/);
  assert.deepEqual(chamadas[0].argv.slice(0, 5), ['ssh', '-p', '2222', '-i', '/casa/mac/.ssh/id']);
  assert.equal(resposta.saida, 'eco: ***');
  await aparelho.ssh(['uname', '-m']);
  assert.equal(chamadas[1].opcoes.entrada, '');
  assert.doesNotMatch(chamadas[1].argv.at(-1), /sudo/);
});
