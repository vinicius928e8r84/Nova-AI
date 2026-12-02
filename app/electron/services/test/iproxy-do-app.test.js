'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const path = require('path');
const { EventEmitter } = require('events');
const { criarIproxyDoApp } = require('../iproxy-do-app');

const CAMINHO_DO_SETUP_SSH = path.join(__dirname, '..', 'iphone-setup', 'setup-ssh.js');
const palcoDoSetupSsh = { substitutos: {} };
const carregadorOriginal = Module._load;
Module._load = function (pedido, pai, ...resto) {
  const { substitutos } = palcoDoSetupSsh;
  if (pai?.filename === CAMINHO_DO_SETUP_SSH && Object.hasOwn(substitutos, pedido)) return substitutos[pedido];
  return carregadorOriginal.call(this, pedido, pai, ...resto);
};

function processoFalso(pid) {
  const processo = Object.assign(new EventEmitter(), { pid, mortes: 0, unref() {} });
  processo.kill = () => { processo.mortes++; };
  return processo;
}

function noWindows() {
  const arvoresMortas = [];
  const registro = criarIproxyDoApp({ plataforma: 'win32', matarArvore: pid => arvoresMortas.push(pid) });
  return { registro, arvoresMortas };
}

test('no Windows encerra com taskkill da árvore só os iproxy que o app abriu e que ainda estão vivos', () => {
  const { registro, arvoresMortas } = noWindows();
  const tela = registro.lembrar(processoFalso(4100));
  const ssh = registro.lembrar(processoFalso(4200));
  const jaSaiu = registro.lembrar(processoFalso(4300));
  jaSaiu.emit('exit', 0);
  registro.encerrarTodos();
  assert.deepStrictEqual(arvoresMortas, [4100, 4200]);
  assert.deepStrictEqual([tela.mortes, ssh.mortes, jaSaiu.mortes], [0, 0, 0]);
  assert.deepStrictEqual(registro.abertos(), []);
});

test('no Mac encerra cada iproxy do app pelo próprio processo, sem taskkill', () => {
  const arvoresMortas = [];
  const registro = criarIproxyDoApp({ plataforma: 'darwin', matarArvore: pid => arvoresMortas.push(pid) });
  const iproxy = registro.lembrar(processoFalso(5100));
  registro.encerrarTodos();
  assert.strictEqual(iproxy.mortes, 1);
  assert.deepStrictEqual(arvoresMortas, []);
});

test('o iproxy que nem chegou a nascer não entra na lista e não vira pid para matar', () => {
  const { registro, arvoresMortas } = noWindows();
  registro.lembrar(processoFalso(undefined));
  registro.encerrarTodos();
  assert.deepStrictEqual(arvoresMortas, []);
});

test('a falha ao encerrar um iproxy não impede os outros, e encerrar de novo não mata nada', () => {
  const mortos = [];
  const registro = criarIproxyDoApp({
    plataforma: 'win32',
    matarArvore: pid => { if (pid === 6100) throw new Error('acesso negado'); mortos.push(pid); },
  });
  registro.lembrar(processoFalso(6100));
  registro.lembrar(processoFalso(6200));
  const erroOriginal = console.error;
  const erros = [];
  console.error = (...argumentos) => erros.push(argumentos.join(' '));
  try { registro.encerrarTodos(); } finally { console.error = erroOriginal; }
  assert.deepStrictEqual(mortos, [6200]);
  assert.deepStrictEqual(erros, ['[iproxy] encerrar 6100 acesso negado']);
  registro.encerrarTodos();
  assert.deepStrictEqual(mortos, [6200]);
});

test('o fim da sessão do Windows numa janela do app encerra os iproxy do app', () => {
  const { registro, arvoresMortas } = noWindows();
  const app = new EventEmitter();
  registro.ligarAoFimDaSessao(app);
  const janela = new EventEmitter();
  app.emit('browser-window-created', {}, janela);
  registro.lembrar(processoFalso(7100));
  janela.emit('session-end');
  assert.deepStrictEqual(arvoresMortas, [7100]);
});

function carregarSetupSsh(registro) {
  const portas = { aberta: false };
  const lancados = [];
  palcoDoSetupSsh.substitutos = {
    './node_modules/ssh2': { Client: class {} },
    '../ios-tools': { tool: nome => `FERRAMENTA-${nome}` },
    '../iproxy-do-app': registro,
    child_process: {
      execFile() {},
      spawn: (arquivo, argumentos, opcoes) => {
        const processo = processoFalso(8000 + lancados.length);
        lancados.push({ arquivo, argumentos, detached: Boolean(opcoes.detached) });
        portas.aberta = true;
        return processo;
      },
    },
    net: {
      connect: () => {
        const soquete = Object.assign(new EventEmitter(), { destroy() {} });
        process.nextTick(() => soquete.emit(portas.aberta ? 'connect' : 'error', new Error('recusada')));
        return soquete;
      },
    },
  };
  delete require.cache[CAMINHO_DO_SETUP_SSH];
  return { setupSsh: require(CAMINHO_DO_SETUP_SSH), portas, lancados };
}

test('os túneis que a preparação do iPhone abre, inclusive o destacado, são encerrados ao fechar o app no Windows', async () => {
  const { registro, arvoresMortas } = noWindows();
  const { setupSsh, portas, lancados } = carregarSetupSsh(registro);
  assert.strictEqual(await setupSsh.garantirTunelDoAparelho(), true);
  portas.aberta = false;
  await setupSsh.abrirTunelDoAparelho('a'.repeat(40));
  assert.deepStrictEqual(lancados, [
    { arquivo: 'FERRAMENTA-iproxy', argumentos: ['2222', '22'], detached: true },
    { arquivo: 'FERRAMENTA-iproxy', argumentos: ['-u', 'a'.repeat(40), '2222', '22'], detached: false },
  ]);
  registro.encerrarTodos();
  assert.deepStrictEqual(arvoresMortas, [8000, 8001]);
});

test('com a porta 2222 já aberta por outro iproxy, a preparação não abre nenhum e o fechar do app não mata nada', async () => {
  const { registro, arvoresMortas } = noWindows();
  const { setupSsh, portas, lancados } = carregarSetupSsh(registro);
  portas.aberta = true;
  assert.strictEqual(await setupSsh.garantirTunelDoAparelho(), true);
  await setupSsh.abrirTunelDoAparelho('a'.repeat(40));
  registro.encerrarTodos();
  assert.deepStrictEqual(lancados, []);
  assert.deepStrictEqual(arvoresMortas, []);
});
