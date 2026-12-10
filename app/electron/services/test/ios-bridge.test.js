'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const Module = require('module');
const net = require('net');
const path = require('path');
const { EventEmitter } = require('events');
const WebSocket = require('ws');

const CAMINHO_DA_PONTE = path.join(__dirname, '..', 'ios-bridge.js');
const PASTA_DO_NOVNC = path.join(__dirname, '..', '..', '..', 'node_modules', '@novnc', 'novnc');
const PREFIXO_DO_SSH = ['-p', '2222', 'OPCOES-DO-SSH', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'StrictHostKeyChecking=accept-new', 'mobile@127.0.0.1'];
const SHA256_DA_PAGINA = '9209eb2a9d4cf5585270e48b5d5de3186c29ea2f44ace6bcb21b9df5c29c4d1c';

const palco = {
  execucoes: [],
  processos: [],
  resposta: () => ({}),
  portasAbertas: new Set(),
  ferramentas: true,
  sem_openssh: null,
  tcp: [],
  logs: [],
};

function respostaDoExecFile(comando, argumentos, opcoes, aoTerminar) {
  palco.execucoes.push({ comando, argumentos, opcoes });
  const { erro = null, stdout = '', stderr = '' } = palco.resposta(comando, argumentos) || {};
  setImmediate(() => aoTerminar(erro ? new Error(erro) : null, stdout, stderr));
}

function processoFalso(comando, argumentos, opcoes) {
  const processo = Object.assign(new EventEmitter(), { comando, argumentos, opcoes, mortes: 0 });
  processo.kill = () => { processo.mortes++; };
  palco.processos.push(processo);
  return processo;
}

function soqueteFalso(opcoes) {
  const soquete = Object.assign(new EventEmitter(), { opcoes, escritos: [], destruido: false });
  soquete.write = (dados) => { soquete.escritos.push(Buffer.from(dados)); };
  soquete.destroy = () => {
    if (soquete.destruido) return;
    soquete.destruido = true;
    process.nextTick(() => soquete.emit('close'));
  };
  palco.tcp.push(soquete);
  if (opcoes.timeout === undefined) return soquete;
  process.nextTick(() => soquete.emit(palco.portasAbertas.has(opcoes.port) ? 'connect' : 'error', new Error('recusada')));
  return soquete;
}

const SUBSTITUTOS = {
  child_process: { execFile: respostaDoExecFile, spawn: processoFalso },
  net: { connect: soqueteFalso },
  './iphone-ssh': { sshOptions: () => ['OPCOES-DO-SSH'] },
  './ios-tools': { available: () => palco.ferramentas, tool: (nome) => `FERRAMENTA-${nome}` },
  './tool-paths': {
    exigirOpenssh: (nome) => {
      if (palco.sem_openssh) throw new Error(palco.sem_openssh);
      return `OPENSSH-${nome}`;
    },
  },
};

const carregarOriginal = Module._load;
const pedidoDaPonte = (pedido, pai) => pai?.filename === CAMINHO_DA_PONTE && Object.hasOwn(SUBSTITUTOS, pedido);
Module._load = function (pedido, pai, ...resto) {
  if (pedidoDaPonte(pedido, pai)) return SUBSTITUTOS[pedido];
  return carregarOriginal.call(this, pedido, pai, ...resto);
};

const registrarLog = (...argumentos) => palco.logs.push(argumentos.join(' '));
const logOriginal = { log: console.log, info: console.info };

function portaLivre() {
  return new Promise((resolver) => {
    const servidor = net.createServer();
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => resolver(port));
    });
  });
}

async function esperar(vezes = 6) {
  for (let i = 0; i < vezes; i++) await new Promise((resolver) => setImmediate(resolver));
}

async function esperarOIproxyDaTela(quantos = 1) {
  const limite = Date.now() + 2000;
  while (palco.processos.length < quantos && Date.now() < limite) await new Promise((resolver) => setTimeout(resolver, 5));
  return Number(palco.processos[quantos - 1].argumentos[0]);
}

const TCP_DA_PONTE = (portaDaTela) => (soquete) => soquete.opcoes.port === portaDaTela && soquete.opcoes.timeout === undefined;

async function abrirPonte(t, { relogio = false } = {}) {
  Object.assign(palco, { execucoes: [], processos: [], resposta: () => ({}), portasAbertas: new Set(), ferramentas: true, sem_openssh: null, tcp: [], logs: [] });
  const porta = await portaLivre();
  process.env.NOVA_IOS_PORT = String(porta);
  if (relogio) t.mock.timers.enable({ apis: ['setInterval'] });
  delete require.cache[CAMINHO_DA_PONTE];
  console.log = registrarLog;
  console.info = registrarLog;
  const ponte = require(CAMINHO_DA_PONTE);
  t.after(() => {
    ponte.stop();
    console.log = logOriginal.log;
    console.info = logOriginal.info;
    delete require.cache[CAMINHO_DA_PONTE];
  });
  return { ponte, porta };
}

test.after(() => { Module._load = carregarOriginal; delete process.env.NOVA_IOS_PORT; });

function pedir(porta, caminho, cabecalhos = {}) {
  return new Promise((resolver, rejeitar) => {
    http.get({ host: '127.0.0.1', port: porta, path: caminho, headers: cabecalhos }, (resposta) => {
      const pedacos = [];
      resposta.on('data', (pedaco) => pedacos.push(pedaco));
      resposta.on('end', () => resolver({ codigo: resposta.statusCode, tipo: resposta.headers['content-type'], cache: resposta.headers['cache-control'], corpo: Buffer.concat(pedacos) }));
    }).on('error', rejeitar);
  });
}

const comoJson = (resposta) => JSON.parse(resposta.corpo.toString('utf8'));
const SEGREDO_NA_PAGINA = /const SEGREDO = "([0-9a-f]{64})";/;
const comSegredo = (caminho, segredo) => `${caminho}${caminho.includes('?') ? '&' : '?'}segredo=${segredo}`;

async function segredoDaPagina(porta) {
  const pagina = (await pedir(porta, '/')).corpo.toString('utf8');
  return pagina.match(SEGREDO_NA_PAGINA)[1];
}

async function clienteDaApi(porta) {
  const segredo = await segredoDaPagina(porta);
  return (caminho) => pedir(porta, comSegredo(caminho, segredo));
}

test('start sem as ferramentas do iPhone nao sobe nada e diz o motivo', async (t) => {
  const { ponte } = await abrirPonte(t);
  palco.ferramentas = false;
  assert.deepStrictEqual(ponte.start(), { ok: false, error: 'Ferramentas do iPhone ausentes neste sistema.' });
  assert.strictEqual(ponte.isRunning(), false);
});

test('start sobe uma vez so, na porta do ambiente, e a segunda chamada diz que ja estava de pe', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  assert.strictEqual(ponte.PORT, porta);
  assert.deepStrictEqual(ponte.start(), { ok: true, port: porta });
  assert.strictEqual(ponte.isRunning(), true);
  assert.deepStrictEqual(ponte.start(), { ok: true, port: porta, already: true });
  await pedir(porta, '/');
  assert.deepStrictEqual(palco.logs, [`[iOSBridge] iPhone Console em http://127.0.0.1:${porta} (USB only)`]);
});

test('ao subir, abre o iproxy da tela numa porta livre, apontando para o 5900 do iPhone', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const portaDaTela = await esperarOIproxyDaTela();
  await pedir(porta, '/');
  assert.deepStrictEqual(palco.processos.map((p) => [p.comando, p.argumentos, p.opcoes]), [['FERRAMENTA-iproxy', [String(portaDaTela), '5900'], { stdio: 'ignore', windowsHide: true }]]);
  assert.notStrictEqual(portaDaTela, 5900);
  assert.ok(portaDaTela > 0 && portaDaTela < 65536);
  ponte.stop();
  assert.deepStrictEqual(palco.processos.map((p) => p.mortes), [1]);
});

test('com a 5900 do Mac (Compartilhamento de Tela) respondendo, a tela abre o iproxy dela do mesmo jeito e nao fala com a 5900', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  palco.portasAbertas.add(5900);
  ponte.start();
  const portaDaTela = await esperarOIproxyDaTela();
  await pedir(porta, '/');
  await esperar();
  assert.notStrictEqual(portaDaTela, 5900);
  assert.strictEqual(palco.processos.length, 1);
  assert.deepStrictEqual(palco.tcp.filter((s) => s.opcoes.port === 5900), []);
});

test('o tunel da tela so conta de pe com o iproxy dele rodando: se ele sai, o proximo ciclo abre outro numa porta livre', async (t) => {
  const { ponte } = await abrirPonte(t, { relogio: true });
  const iproxysDaTela = () => palco.processos.filter((p) => p.argumentos[1] === '5900');
  ponte.start();
  await esperarOIproxyDaTela();
  t.mock.timers.tick(15000);
  await esperar();
  assert.strictEqual(iproxysDaTela().length, 1);
  iproxysDaTela()[0].emit('exit');
  t.mock.timers.tick(15000);
  const limite = Date.now() + 2000;
  while (iproxysDaTela().length < 2 && Date.now() < limite) await new Promise((resolver) => setTimeout(resolver, 5));
  assert.strictEqual(iproxysDaTela().length, 2);
  assert.notStrictEqual(iproxysDaTela()[1].argumentos[0], '5900');
});

test('a cada 15 s confere o VNC e o SSH do USB e abre um iproxy para cada porta que nao responde, sem repetir', async (t) => {
  const { ponte } = await abrirPonte(t, { relogio: true });
  t.mock.timers.tick(15000);
  await esperar();
  assert.deepStrictEqual(palco.processos, []);
  ponte.start();
  await esperar(20);
  const antes = palco.processos.length;
  t.mock.timers.tick(15000);
  await esperar();
  const comandos = palco.processos.slice(antes).map((p) => p.argumentos.join(' '));
  assert.deepStrictEqual(comandos, ['2222 22']);
  t.mock.timers.tick(15000);
  await esperar();
  assert.strictEqual(palco.processos.length, antes + 1);
  palco.processos[antes].emit('exit');
  t.mock.timers.tick(15000);
  await esperar();
  assert.deepStrictEqual(palco.processos.slice(antes + 1).map((p) => p.argumentos.join(' ')), ['2222 22']);
});

test('a pagina do console sai com o mesmo texto, em HTML e sem cache, na raiz e em /index.html', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  for (const caminho of ['/', '/index.html']) {
    const resposta = await pedir(porta, caminho);
    assert.strictEqual(resposta.codigo, 200);
    assert.strictEqual(resposta.tipo, 'text/html; charset=utf-8');
    assert.strictEqual(resposta.cache, 'no-store');
    const pagina = resposta.corpo.toString('utf8');
    assert.deepStrictEqual([...pagina.matchAll(/<title>([^<]*)<\/title>/g)].map(([, titulo]) => titulo), ['Encenario — iPhone Console (USB)']);
    const segredo = pagina.match(SEGREDO_NA_PAGINA)[1];
    const semOSegredo = pagina.replace(segredo, 'SEGREDO-DO-TESTE');
    assert.strictEqual(crypto.createHash('sha256').update(semOSegredo).digest('hex'), SHA256_DA_PAGINA);
  }
});

test('a pagina traz o segredo do start, o mesmo nas duas chamadas, e um start depois do stop troca o segredo', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const primeiro = await segredoDaPagina(porta);
  assert.strictEqual(await segredoDaPagina(porta), primeiro);
  ponte.stop();
  await new Promise((resolver) => setTimeout(resolver, 20));
  ponte.start();
  const segundo = await segredoDaPagina(porta);
  assert.notStrictEqual(segundo, primeiro);
  palco.resposta = () => ({});
  assert.strictEqual((await pedir(porta, comSegredo('/api/launch?id=a.b', primeiro))).codigo, 403);
  assert.deepStrictEqual(palco.execucoes, []);
  assert.deepStrictEqual(comoJson(await pedir(porta, comSegredo('/api/launch?id=a.b', segundo))), { ok: true, error: null });
});

const PEDIDOS_DA_API = ['/api/info', '/api/apps', '/api/open?url=https%3A%2F%2Fexemplo.test', '/api/launch?id=com.apple.mobilesafari'];
const RECUSA_DA_API = { ok: false, error: 'pedido recusado' };

test('/api sem segredo, com segredo vazio ou errado recebe 403 e nao chama o ssh nem as ferramentas do iPhone', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const certo = await segredoDaPagina(porta);
  const errados = ['', 'a'.repeat(64), certo.slice(0, -1), certo + '0', certo.toUpperCase()];
  for (const caminho of PEDIDOS_DA_API) {
    const semSegredo = await pedir(porta, caminho);
    assert.deepStrictEqual([caminho, semSegredo.codigo, comoJson(semSegredo)], [caminho, 403, RECUSA_DA_API]);
    for (const errado of errados) {
      const resposta = await pedir(porta, comSegredo(caminho, errado));
      assert.deepStrictEqual([caminho, errado, resposta.codigo, comoJson(resposta)], [caminho, errado, 403, RECUSA_DA_API]);
    }
  }
  assert.deepStrictEqual(palco.execucoes, []);
});

test('pedido com Host alheio recebe 403 em toda rota, sem o segredo na resposta e sem rodar nada', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const segredo = await segredoDaPagina(porta);
  const hostsAlheios = [`atacante.example:${porta}`, 'atacante.example', `127.0.0.1:${porta + 1}`, `localhost:${porta + 1}`, '127.0.0.1', `127.0.0.1.atacante.example:${porta}`];
  const caminhos = ['/', '/index.html', '/novnc/core/rfb.js', ...PEDIDOS_DA_API.map((caminho) => comSegredo(caminho, segredo))];
  for (const host of hostsAlheios) {
    for (const caminho of caminhos) {
      const resposta = await pedir(porta, caminho, { Host: host });
      assert.deepStrictEqual([host, caminho, resposta.codigo, resposta.corpo.toString()], [host, caminho, 403, 'forbidden']);
    }
  }
  assert.deepStrictEqual(palco.execucoes, []);
});

test('Host localhost na porta da ponte vale como 127.0.0.1: pagina e /api com segredo respondem', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const pagina = await pedir(porta, '/', { Host: `localhost:${porta}` });
  assert.strictEqual(pagina.codigo, 200);
  const segredo = pagina.corpo.toString('utf8').match(SEGREDO_NA_PAGINA)[1];
  const resposta = await pedir(porta, comSegredo('/api/launch?id=com.apple.mobilesafari', segredo), { Host: `localhost:${porta}` });
  assert.deepStrictEqual(comoJson(resposta), { ok: true, error: null });
  assert.strictEqual(palco.execucoes.length, 1);
});

test('/novnc/ serve arquivo da biblioteca com o tipo pela extensao, e recusa o que falta, a pasta e a rota desconhecida', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const rfb = await pedir(porta, '/novnc/core/rfb.js');
  assert.deepStrictEqual([rfb.codigo, rfb.tipo, rfb.cache], [200, 'application/javascript', 'no-store']);
  assert.deepStrictEqual(rfb.corpo, fs.readFileSync(path.join(PASTA_DO_NOVNC, 'core', 'rfb.js')));
  const pacote = await pedir(porta, '/novnc/package.json');
  assert.deepStrictEqual([pacote.codigo, pacote.tipo], [200, 'application/octet-stream']);
  for (const caminho of ['/novnc/core/nao-existe.js', '/novnc/core', '/novnc/', '/outra-rota', '/api/nao-existe']) {
    const resposta = await pedir(porta, caminho);
    assert.deepStrictEqual([caminho, resposta.codigo, resposta.tipo, resposta.corpo.toString()], [caminho, 404, 'text/plain', 'not found']);
  }
});

const INFO_DO_APARELHO = [
  'ActivationState: Activated',
  'DeviceName: iPhone do Teste',
  'ModelNumber: MQ8Q2',
  'ProductType: iPhone10,2',
  'ProductVersion: 16.7.2',
  'SIMStatus: kCTSIMSupportSIMStatusReady',
  'Nota: com: dois-pontos',
].join('\n');

function aparelhoLigado(comando, argumentos) {
  if (comando === 'FERRAMENTA-idevice_id') return { stdout: 'UDID-UM\nUDID-DOIS\n' };
  if (argumentos.includes('com.apple.mobile.battery')) return { stdout: ' 87\n' };
  return { stdout: INFO_DO_APARELHO };
}

test('/api/info junta nome, modelo, versao, SIM e bateria do primeiro aparelho, e guarda o UDID para a proxima chamada', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const api = await clienteDaApi(porta);
  palco.resposta = aparelhoLigado;
  const esperado = { connected: true, DeviceName: 'iPhone do Teste', ProductType: 'iPhone10,2', ProductVersion: '16.7.2', ModelNumber: 'MQ8Q2', SIMStatus: 'kCTSIMSupportSIMStatusReady', battery: '87' };
  assert.deepStrictEqual(comoJson(await api('/api/info')), esperado);
  assert.deepStrictEqual(comoJson(await api('/api/info')), esperado);
  assert.deepStrictEqual(palco.execucoes.map((e) => [e.comando, e.argumentos, e.opcoes.timeout]), [
    ['FERRAMENTA-idevice_id', ['-l'], 8000],
    ['FERRAMENTA-ideviceinfo', ['-u', 'UDID-UM'], 10000],
    ['FERRAMENTA-ideviceinfo', ['-q', 'com.apple.mobile.battery', '-k', 'BatteryCurrentCapacity'], 8000],
    ['FERRAMENTA-ideviceinfo', ['-u', 'UDID-UM'], 10000],
    ['FERRAMENTA-ideviceinfo', ['-q', 'com.apple.mobile.battery', '-k', 'BatteryCurrentCapacity'], 8000],
  ]);
  assert.deepStrictEqual(palco.execucoes[0].opcoes, { timeout: 8000, maxBuffer: 4194304, windowsHide: true });
});

test('/api/info sem aparelho diz connected false, e sem bateria deixa o campo de fora', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const api = await clienteDaApi(porta);
  palco.resposta = (comando) => (comando === 'FERRAMENTA-ideviceinfo' ? { erro: 'No device found' } : { stdout: '' });
  assert.deepStrictEqual(comoJson(await api('/api/info')), { connected: false });
  palco.resposta = (comando, argumentos) => {
    if (comando === 'FERRAMENTA-idevice_id') return { stdout: 'U1\n' };
    return argumentos.includes('com.apple.mobile.battery') ? { erro: 'sem bateria' } : { stdout: 'DeviceName: Sem Bateria\n' };
  };
  assert.deepStrictEqual(comoJson(await api('/api/info')), { connected: true, DeviceName: 'Sem Bateria' });
});

test('/api/apps lista os apps do CSV do ideviceinstaller, ignora o cabecalho e linhas vazias e cai no id sem nome', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const api = await clienteDaApi(porta);
  palco.resposta = () => ({ stdout: ['CFBundleIdentifier, CFBundleVersion, CFBundleDisplayName', '"com.apple.mobilesafari", "1.0", "Safari"', '', '"com.exemplo.sem-nome", "2", ""', '   ', ', "x", "y"'].join('\n') });
  assert.deepStrictEqual(comoJson(await api('/api/apps')), { ok: true, apps: [{ bundleId: 'com.apple.mobilesafari', name: 'Safari' }, { bundleId: 'com.exemplo.sem-nome', name: 'com.exemplo.sem-nome' }] });
  assert.deepStrictEqual(palco.execucoes.map((e) => [e.comando, e.argumentos, e.opcoes.timeout]), [['FERRAMENTA-ideviceinstaller', ['list'], 25000]]);
});

test('/api/apps com falha sem saida devolve o erro, e com falha mas com saida ainda lista', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const api = await clienteDaApi(porta);
  palco.resposta = () => ({ erro: 'quebrou', stderr: 'detalhe' });
  assert.deepStrictEqual(comoJson(await api('/api/apps')), { ok: false, error: 'quebrou', apps: [] });
  palco.resposta = () => ({ erro: 'quebrou', stdout: '"a.b", "1", "Ab"\n' });
  assert.deepStrictEqual(comoJson(await api('/api/apps')), { ok: true, apps: [{ bundleId: 'a.b', name: 'Ab' }] });
});

test('/api/open so aceita esquema://, manda o uiopen pelo ssh do USB e devolve o erro do aparelho', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const api = await clienteDaApi(porta);
  const invalidos = ['', 'sem-esquema', 'https:/falta', 'https://com espaco', '1http://x'];
  for (const url of invalidos) {
    assert.deepStrictEqual(comoJson(await api(`/api/open?url=${encodeURIComponent(url)}`)), { ok: false, error: 'URL invalida (use esquema://...)' }, url);
  }
  assert.deepStrictEqual(comoJson(await api('/api/open')), { ok: false, error: 'URL invalida (use esquema://...)' });
  assert.deepStrictEqual(palco.execucoes, []);
  assert.deepStrictEqual(comoJson(await api(`/api/open?url=${encodeURIComponent('https://exemplo.test/a?b="c"')}`)), { ok: true, error: null });
  assert.deepStrictEqual([palco.execucoes[0].comando, palco.execucoes[0].argumentos, palco.execucoes[0].opcoes.timeout], ['OPENSSH-ssh', [...PREFIXO_DO_SSH, 'uiopen \'https://exemplo.test/a?b="c"\''], 12000]);
  palco.resposta = () => ({ erro: 'falhou', stderr: 'permissao negada' });
  assert.deepStrictEqual(comoJson(await api('/api/open?url=app%3A%2F%2Fx')), { ok: false, error: 'permissao negada' });
  palco.resposta = () => ({ erro: 'falhou' });
  assert.deepStrictEqual(comoJson(await api('/api/open?url=app%3A%2F%2Fx')), { ok: false, error: 'falhou' });
});

test('/api/launch so aceita bundle id com letras, numeros, ponto e hifen, e abre pelo uiopen --bundleid', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const api = await clienteDaApi(porta);
  for (const id of ['', 'com espaco', 'com_sublinhado', 'a;b']) {
    assert.deepStrictEqual(comoJson(await api(`/api/launch?id=${encodeURIComponent(id)}`)), { ok: false, error: 'bundle id invalido' }, id);
  }
  assert.deepStrictEqual(palco.execucoes, []);
  assert.deepStrictEqual(comoJson(await api('/api/launch?id=com.apple.mobilesafari')), { ok: true, error: null });
  assert.deepStrictEqual(palco.execucoes[0].argumentos, [...PREFIXO_DO_SSH, "uiopen --bundleid 'com.apple.mobilesafari'"]);
});

test('/api/open manda a URL entre aspas simples, sem o shell do aparelho expandir $(...), crase, $HOME nem quebrar no apostrofo', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const api = await clienteDaApi(porta);
  const enderecos = [
    'https://x.test/$(touch${IFS}/tmp/pwn)',
    'https://x.test/?a=`id`&h=$HOME&preco=$5',
    "https://x.test/d'agua?q='",
  ];
  for (const endereco of enderecos) {
    assert.deepStrictEqual(comoJson(await api(`/api/open?url=${encodeURIComponent(endereco)}`)), { ok: true, error: null }, endereco);
  }
  assert.deepStrictEqual(palco.execucoes.map((execucao) => execucao.argumentos.at(-1)), [
    "uiopen 'https://x.test/$(touch${IFS}/tmp/pwn)'",
    "uiopen 'https://x.test/?a=`id`&h=$HOME&preco=$5'",
    "uiopen 'https://x.test/d'\\''agua?q='\\'''",
  ]);
});

test('sem o OpenSSH do Windows, /api/open e /api/launch devolvem o aviso da ferramenta e nao rodam nada', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const api = await clienteDaApi(porta);
  palco.sem_openssh = 'OpenSSH nao encontrado';
  assert.deepStrictEqual(comoJson(await api('/api/open?url=app%3A%2F%2Fx')), { ok: false, error: 'OpenSSH nao encontrado' });
  assert.deepStrictEqual(comoJson(await api('/api/launch?id=a.b')), { ok: false, error: 'OpenSSH nao encontrado' });
  assert.deepStrictEqual(palco.execucoes, []);
});

const ORIGEM_DA_PONTE = (porta) => `http://127.0.0.1:${porta}`;

async function conectarAoVnc(porta) {
  const segredo = await segredoDaPagina(porta);
  return abrirWebsocket(`ws://127.0.0.1:${porta}${comSegredo('/vnc', segredo)}`, { origin: ORIGEM_DA_PONTE(porta) });
}

function abrirWebsocket(endereco, opcoes) {
  return new Promise((resolver, rejeitar) => {
    const cliente = new WebSocket(endereco, opcoes);
    cliente.recebidos = [];
    cliente.on('message', (dados, binario) => cliente.recebidos.push({ dados: Buffer.from(dados), binario }));
    cliente.once('open', () => resolver(cliente));
    cliente.once('error', rejeitar);
  });
}

test('a ponte do VNC liga o websocket em /vnc ao TCP da porta do iproxy da tela: bytes de ida e volta, e fecha os dois lados', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const portaDaTela = await esperarOIproxyDaTela();
  palco.portasAbertas.add(portaDaTela);
  const cliente = await conectarAoVnc(porta);
  await esperar();
  const tcp = palco.tcp.find(TCP_DA_PONTE(portaDaTela));
  assert.deepStrictEqual(tcp.opcoes, { host: '127.0.0.1', port: portaDaTela });
  tcp.emit('data', Buffer.from([1, 2, 3]));
  cliente.send(Buffer.from([9, 8]));
  await esperar(10);
  assert.deepStrictEqual(cliente.recebidos, [{ dados: Buffer.from([1, 2, 3]), binario: true }]);
  assert.deepStrictEqual(tcp.escritos, [Buffer.from([9, 8])]);
  const fechou = new Promise((resolver) => cliente.once('close', resolver));
  cliente.close();
  await fechou;
  await esperar(10);
  assert.strictEqual(tcp.destruido, true);
});

test('quando o TCP do VNC fecha, o websocket e fechado; quando da erro, o TCP e destruido', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const portaDaTela = await esperarOIproxyDaTela();
  palco.portasAbertas.add(portaDaTela);
  const primeiro = await conectarAoVnc(porta);
  await esperar();
  const tcpPrimeiro = palco.tcp.find(TCP_DA_PONTE(portaDaTela));
  const fechou = new Promise((resolver) => primeiro.once('close', resolver));
  tcpPrimeiro.emit('close');
  await fechou;
  const segundo = await conectarAoVnc(porta);
  await esperar();
  const tcpSegundo = palco.tcp.filter(TCP_DA_PONTE(portaDaTela)).pop();
  assert.notStrictEqual(tcpSegundo, tcpPrimeiro);
  tcpSegundo.emit('error', new Error('caiu'));
  assert.strictEqual(tcpSegundo.destruido, true);
  segundo.terminate();
});

function recusaDoWebsocket(endereco, opcoes) {
  return new Promise((resolver, rejeitar) => {
    const cliente = new WebSocket(endereco, opcoes);
    cliente.once('open', () => { cliente.terminate(); rejeitar(new Error('websocket aberto')); });
    cliente.once('unexpected-response', (pedido, resposta) => { resolver(resposta.statusCode); pedido.destroy(); });
    cliente.once('error', () => {});
  });
}

test('websocket /vnc com Origin alheio, sem Origin, sem segredo, com segredo errado ou com Host alheio e recusado com 403 e nao abre o tunel da tela', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const portaDaTela = await esperarOIproxyDaTela();
  palco.portasAbertas.add(portaDaTela);
  const segredo = await segredoDaPagina(porta);
  const vnc = `ws://127.0.0.1:${porta}`;
  const origem = ORIGEM_DA_PONTE(porta);
  const tentativas = [
    ['Origin alheio', comSegredo('/vnc', segredo), { origin: 'https://site-qualquer.example' }],
    ['Origin de outra porta', comSegredo('/vnc', segredo), { origin: `http://127.0.0.1:${porta + 1}` }],
    ['Origin null', comSegredo('/vnc', segredo), { origin: 'null' }],
    ['sem Origin', comSegredo('/vnc', segredo), {}],
    ['sem segredo', '/vnc', { origin: origem }],
    ['segredo errado', comSegredo('/vnc', 'b'.repeat(64)), { origin: origem }],
    ['Host alheio', comSegredo('/vnc', segredo), { origin: origem, headers: { Host: `atacante.example:${porta}` } }],
  ];
  for (const [caso, caminho, opcoes] of tentativas) {
    assert.deepStrictEqual([caso, await recusaDoWebsocket(vnc + caminho, opcoes)], [caso, 403]);
  }
  await esperar(10);
  assert.deepStrictEqual(palco.tcp.filter(TCP_DA_PONTE(portaDaTela)), []);
});

test('websocket /vnc com Origin localhost da propria porta e o segredo abre o tunel da tela', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const portaDaTela = await esperarOIproxyDaTela();
  palco.portasAbertas.add(portaDaTela);
  const segredo = await segredoDaPagina(porta);
  const cliente = await abrirWebsocket(`ws://localhost:${porta}${comSegredo('/vnc', segredo)}`, { origin: `http://localhost:${porta}` });
  await esperar();
  assert.strictEqual(palco.tcp.filter(TCP_DA_PONTE(portaDaTela)).length, 1);
  cliente.terminate();
});

test('stop derruba os clientes do VNC, fecha o servidor, mata os iproxy e pode ser chamado de novo', async (t) => {
  const { ponte, porta } = await abrirPonte(t);
  ponte.start();
  const portaDaTela = await esperarOIproxyDaTela();
  palco.portasAbertas.add(portaDaTela);
  const cliente = await conectarAoVnc(porta);
  const fechou = new Promise((resolver) => cliente.once('close', resolver));
  ponte.stop();
  assert.strictEqual(ponte.isRunning(), false);
  await fechou;
  assert.doesNotThrow(() => ponte.stop());
  await assert.rejects(pedir(porta, '/'), { code: 'ECONNREFUSED' });
  assert.deepStrictEqual(ponte.start(), { ok: true, port: porta });
});
