'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const {
  PASTA_DO_APP,
  carregarCompleto,
  esperarFila,
  chamadasDaJanela,
  recriarJanela,
} = require('./ajuda/ciclo-de-vida');

const PASTA_DO_DIST = path.join(PASTA_DO_APP, 'dist');
const AGENTE_DE_USUARIO = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:115.0) Gecko/20100101 Firefox/115.0';
const POLITICA_DE_CONTEUDO = "default-src * 'unsafe-inline' 'unsafe-eval' data: blob:; connect-src * ws: wss: data: blob:; media-src * data: blob:; frame-src *; img-src * data: blob:; script-src * 'unsafe-inline' 'unsafe-eval'; style-src * 'unsafe-inline'; font-src * data:;";
const PERMITIDAS = ['media', 'camera', 'microphone', 'videoCapture', 'audioCapture', 'desktopCapture'];
const NEGADAS = ['geolocation', 'notifications', 'clipboard-read', 'midi'];
const EXTRAS_DO_DESLIGAMENTO = ['ios-bridge.stop', 'cam-live.iphone.stop', 'cam-live.stop', 'ponte-da-camera.stopServer', 'rtmp.stopBroadcast', 'rtmp.stopRtmpServer', 'telegram.stopConnectionCheck'];

async function passar(t, milissegundos) {
  t.mock.timers.tick(milissegundos);
  await esperarFila();
}

function eventosDepois(estado, inicio) {
  return estado.eventos.slice(inicio);
}

function escutar(porta) {
  return new Promise((resolve, reject) => {
    const servidor = net.createServer();
    servidor.once('error', reject);
    servidor.listen(porta, '127.0.0.1', () => resolve(servidor));
  });
}

const fechar = (servidor) => new Promise((resolve) => servidor.close(resolve));

async function portaOcupadaComASeguinteLivre() {
  for (let tentativa = 0; tentativa < 20; tentativa++) {
    const bloqueio = await escutar(0);
    const { port } = bloqueio.address();
    try {
      await fechar(await escutar(port + 1));
      return { bloqueio, porta: port };
    } catch (erro) {
      await fechar(bloqueio);
    }
  }
  throw new Error('nao achei duas portas seguidas livres');
}

async function esperarAte(condicao) {
  for (let i = 0; i < 5000 && !condicao(); i++) await new Promise((resolve) => setImmediate(resolve));
  assert.ok(condicao(), 'a condicao nao se cumpriu a tempo');
}

function pedir(porta, caminho) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: porta, path: caminho, agent: false }, (resposta) => {
      const partes = [];
      resposta.on('data', (parte) => partes.push(parte));
      resposta.on('end', () => resolve({ status: resposta.statusCode, tipo: resposta.headers['content-type'], corpo: Buffer.concat(partes).toString() }));
    }).on('error', reject);
  });
}

function leituraFalsa(responder) {
  return { ...fs, readFile: (arquivo, retorno) => setImmediate(() => retorno(...responder(path.relative(PASTA_DO_DIST, arquivo)))) };
}

async function subirServidorReal(t, responder) {
  const { bloqueio, porta } = await portaOcupadaComASeguinteLivre();
  t.after(() => fechar(bloqueio));
  const modulos = { http };
  if (responder) modulos.fs = leituraFalsa(responder);
  const carregado = carregarCompleto(t, { ambiente: { NOVA_TEST_PORT: String(porta) }, modulos });
  await esperarAte(() => chamadasDaJanela(carregado.main.janelaPrincipal, 'loadURL').length > 0);
  return { ...carregado, porta, portaDoApp: porta + 1 };
}

test('com a porta 45678 ocupada por outro processo o app abre na seguinte', async (t) => {
  const { main, porta, portaDoApp } = await subirServidorReal(t);
  assert.deepStrictEqual(chamadasDaJanela(main.janelaPrincipal, 'loadURL'), [['loadURL', `http://localhost:${portaDoApp}/index.html`]]);
  const resposta = await pedir(portaDoApp, '/index.html');
  assert.strictEqual(resposta.status, 200);
  assert.strictEqual(resposta.tipo, 'text/html');
  assert.strictEqual(resposta.corpo, fs.readFileSync(path.join(PASTA_DO_DIST, 'index.html'), 'utf8'));
  assert.notStrictEqual(portaDoApp, porta);
});

const TIPOS_DE_ARQUIVO = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
  '.JS': 'application/javascript',
  '.xyz': 'application/octet-stream',
  '': 'application/octet-stream',
};

test('o servidor local serve cada extensao com o tipo certo e a raiz como index.html', async (t) => {
  const { portaDoApp } = await subirServidorReal(t, (relativo) => [null, relativo === 'index.html' ? 'indice' : `conteudo de ${relativo}`]);
  const raiz = await pedir(portaDoApp, '/');
  assert.deepStrictEqual({ status: raiz.status, tipo: raiz.tipo, corpo: raiz.corpo }, { status: 200, tipo: 'text/html', corpo: 'indice' });
  for (const [extensao, tipo] of Object.entries(TIPOS_DE_ARQUIVO)) {
    const resposta = await pedir(portaDoApp, `/arquivo${extensao}`);
    assert.deepStrictEqual({ status: resposta.status, tipo: resposta.tipo, corpo: resposta.corpo }, { status: 200, tipo, corpo: `conteudo de arquivo${extensao}` }, extensao);
  }
});

test('o servidor local barra caminho fora do dist, cai no index.html quando falta o arquivo e responde 500 nos outros erros', async (t) => {
  const { portaDoApp } = await subirServidorReal(t, (relativo) => {
    if (relativo === 'falta.js') return [{ code: 'ENOENT' }];
    if (relativo === 'negado.js') return [{ code: 'EACCES' }];
    if (relativo === 'index.html') return [null, 'indice'];
    return [null, 'ok'];
  });
  const fora = await pedir(portaDoApp, '/../package.json');
  assert.deepStrictEqual({ status: fora.status, corpo: fora.corpo }, { status: 403, corpo: 'Forbidden' });
  const ausente = await pedir(portaDoApp, '/falta.js');
  assert.deepStrictEqual({ status: ausente.status, tipo: ausente.tipo, corpo: ausente.corpo }, { status: 200, tipo: 'text/html', corpo: 'indice' });
  const negado = await pedir(portaDoApp, '/negado.js');
  assert.deepStrictEqual({ status: negado.status, corpo: negado.corpo }, { status: 500, corpo: 'Server Error: EACCES' });
});

test('se nem o index.html existe, o servidor local responde 500', async (t) => {
  const { portaDoApp } = await subirServidorReal(t, () => [{ code: 'ENOENT' }]);
  const resposta = await pedir(portaDoApp, '/qualquer.js');
  assert.deepStrictEqual({ status: resposta.status, corpo: resposta.corpo }, { status: 500, corpo: 'Server Error' });
});

test('as permissoes liberam camera, microfone e captura e negam o resto', (t) => {
  const { estado } = carregarCompleto(t);
  const pedido = (permissao) => {
    let resposta;
    estado.permissoes.pedido({}, permissao, (valor) => { resposta = valor; });
    return resposta;
  };
  assert.deepStrictEqual(PERMITIDAS.map(pedido), PERMITIDAS.map(() => true));
  assert.deepStrictEqual(NEGADAS.map(pedido), NEGADAS.map(() => false));
  assert.deepStrictEqual(PERMITIDAS.map((p) => estado.permissoes.checagem({}, p, 'origem', {})), PERMITIDAS.map(() => true));
  assert.deepStrictEqual(NEGADAS.map((p) => estado.permissoes.checagem({}, p, 'origem', {})), NEGADAS.map(() => false));
});

test('no teste de fumaca todas as permissoes sao negadas', (t) => {
  const { estado } = carregarCompleto(t, { ambiente: { NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'nova-fumaca-')) } });
  const pedido = (permissao) => {
    let resposta = 'sem resposta';
    estado.permissoes.pedido({}, permissao, (valor) => { resposta = valor; });
    return resposta;
  };
  assert.deepStrictEqual(PERMITIDAS.map(pedido), PERMITIDAS.map(() => false));
  assert.deepStrictEqual(PERMITIDAS.map((p) => estado.permissoes.checagem({}, p, 'origem', {})), PERMITIDAS.map(() => false));
});

test('as tres sessoes trocam o agente de usuario do Google e do YouTube e tiram as dicas de cliente', (t) => {
  const { estado } = carregarCompleto(t);
  assert.deepStrictEqual(estado.cabecalhosEnviados.map(({ sessao }) => sessao), ['padrao', 'persist:gemini_session', 'persist:nova_global_brain']);
  for (const { filtro, tratador } of estado.cabecalhosEnviados) {
    assert.deepStrictEqual(filtro, { urls: ['*://*.google.com/*', '*://*.youtube.com/*'] });
    const detalhes = { requestHeaders: { 'User-Agent': 'outro', 'sec-ch-ua': 'a', 'sec-ch-ua-mobile': 'b', 'sec-ch-ua-platform': 'c', Accept: '*/*' } };
    let resposta;
    tratador(detalhes, (valor) => { resposta = valor; });
    assert.deepStrictEqual(resposta, { cancel: false, requestHeaders: { 'User-Agent': AGENTE_DE_USUARIO, Accept: '*/*' } });
  }
});

test('as respostas de http ganham a politica de conteudo aberta e as de arquivo perdem a politica que tiverem', (t) => {
  const { estado } = carregarCompleto(t);
  assert.strictEqual(estado.cabecalhosRecebidos.length, 2);
  const [[tratadorDaWeb], [filtro, tratadorDeArquivo]] = estado.cabecalhosRecebidos;
  let resposta;
  tratadorDaWeb({ responseHeaders: { 'X-Outro': ['1'] } }, (valor) => { resposta = valor; });
  assert.deepStrictEqual(resposta, { responseHeaders: { 'X-Outro': ['1'], 'Content-Security-Policy': [POLITICA_DE_CONTEUDO] } });
  assert.deepStrictEqual(filtro, { urls: ['file://*'] });
  const original = { 'X-Outro': ['1'], 'Content-Security-Policy': ['a'], 'content-security-policy': ['b'] };
  tratadorDeArquivo({ responseHeaders: original }, (valor) => { resposta = valor; });
  assert.deepStrictEqual(resposta, { responseHeaders: { 'X-Outro': ['1'] } });
  assert.deepStrictEqual(Object.keys(original), ['X-Outro', 'Content-Security-Policy', 'content-security-policy']);
});

test('ao ficar pronto o app sobe o RTMP, a ponte do iOS, o acesso remoto e so entao a janela, e a palavra de ativacao', (t) => {
  const { main, estado } = carregarCompleto(t);
  const marcos = ['rtmp.start', 'ios-bridge.start', 'acesso-remoto.novo', 'acesso-remoto.setDesktopCallback', 'acesso-remoto.start', 'ytdlp.novo'];
  assert.deepStrictEqual(estado.eventos.filter((evento) => marcos.includes(evento)), marcos);
  const [acesso] = estado.criados['acesso-remoto'];
  assert.deepStrictEqual(acesso.argumentos, [main.app]);
  const janela = main.janelaPrincipal;
  acesso.chamadas[0][1]('chegou', { numero: 1 });
  assert.deepStrictEqual(janela.enviados, [['remote-mobile-event', { event: 'chegou', data: { numero: 1 } }]]);
  assert.strictEqual(estado.processosDaPalavra.length, 1);
  assert.strictEqual(estado.processosDaPalavra[0].comando, 'python-teste');
});

test('um servico que falha ao subir nao impede a janela de abrir', (t) => {
  const quebrado = () => { throw new Error('nao subiu'); };
  const { main, estado } = carregarCompleto(t, {
    modulos: {
      './services/rtmp-server': { startRtmpServer: quebrado, stopBroadcast() {}, stopRtmpServer() {} },
      './services/ios-bridge': { PORT: 4321, start: quebrado, stop() {} },
    },
  });
  assert.strictEqual(main.janelas.length, 1);
  assert.strictEqual(estado.criados.ytdlp.length, 1);
});

test('uma segunda instancia traz a primeira para a frente, restaurando se estiver minimizada', (t) => {
  const { main } = carregarCompleto(t);
  const janela = main.janelaPrincipal;
  const [aoAbrirOutra] = main.ouvintesDoApp.get('second-instance');
  janela.chamadas.length = 0;
  aoAbrirOutra({}, [], '');
  assert.deepStrictEqual(janela.chamadas, [['focus']]);
  janela.isMinimized = () => true;
  janela.chamadas.length = 0;
  aoAbrirOutra({}, [], '');
  assert.deepStrictEqual(janela.chamadas, [['restore'], ['focus']]);
});

test('sem o travamento de instancia unica o app pede para sair e nao abre janela', (t) => {
  const { main, estado } = carregarCompleto(t, { instanciaUnica: false });
  assert.deepStrictEqual(main.chamadasDoApp, [['quit']]);
  assert.strictEqual(main.janelas.length, 0);
  assert.strictEqual(main.ouvintesDoApp.has('second-instance'), false);
  assert.strictEqual(main.ouvintesDoApp.has('activate'), false);
  assert.deepStrictEqual(estado.eventos, ['farm.novo', 'farm.loadProfiles']);
});

test('activate sem janela recria a janela, atualiza os gerentes e sobe a palavra de ativacao', async (t) => {
  const { main, estado } = carregarCompleto(t, { ambiente: { NODE_ENV: 'development' }, whatsapp: { autoConnect: true } });
  await passar(t, 6000);
  assert.strictEqual(estado.processosDaPalavra.length, 1);
  await main.invocar('wakeword:stop');
  const nova = recriarJanela(main);
  assert.strictEqual(main.janelas.length, 1);
  assert.deepStrictEqual(estado.criados.whatsapp[0].chamadas.filter(([metodo]) => metodo === 'updateMainWindow'), [['updateMainWindow', nova]]);
  assert.deepStrictEqual(estado.criados.telegram[0].chamadas.filter(([metodo]) => metodo === 'updateMainWindow'), [['updateMainWindow', nova]]);
  assert.strictEqual(estado.processosDaPalavra.length, 2);
});

test('activate com janela aberta ou durante o desligamento nao recria nada', (t) => {
  const { main, estado } = carregarCompleto(t, { ambiente: { NODE_ENV: 'development' } });
  main.emitirNoApp('activate');
  assert.strictEqual(main.janelas.length, 1);
  main.janelas.length = 0;
  estado.desligando = true;
  main.emitirNoApp('activate');
  assert.strictEqual(main.janelas.length, 0);
});

test('fechar a ultima janela encerra o app, menos durante o desligamento', (t) => {
  const { main, estado } = carregarCompleto(t);
  main.emitirNoApp('window-all-closed');
  assert.deepStrictEqual(main.chamadasDoApp, [['quit']]);
  estado.desligando = true;
  main.emitirNoApp('window-all-closed');
  assert.deepStrictEqual(main.chamadasDoApp, [['quit']]);
});

test('no Mac o desligamento usa a limpeza de processos do pacote e SIGTERM e SIGINT pedem para sair', (t) => {
  const sinais = [];
  t.mock.method(process, 'on', (evento, ouvinte) => { sinais.push([evento, ouvinte]); return process; });
  const { main, estado } = carregarCompleto(t, { plataforma: 'darwin' });
  assert.strictEqual(estado.encerramento.limpeza, `limpeza-do-mac:${path.join(main.raiz, '..', 'Frameworks')}${path.sep}`);
  assert.deepStrictEqual(sinais.map(([evento]) => evento), ['SIGTERM', 'SIGINT']);
  for (const [, ouvinte] of sinais) ouvinte();
  assert.deepStrictEqual(main.chamadasDoApp, [['quit'], ['quit']]);
});

test('no Windows o desligamento usa a limpeza de processos do Windows e nao escuta sinais', (t) => {
  const sinais = [];
  t.mock.method(process, 'on', (evento) => { sinais.push(evento); return process; });
  const { estado } = carregarCompleto(t, { plataforma: 'win32' });
  assert.strictEqual(estado.encerramento.limpeza, 'limpeza-do-windows');
  assert.deepStrictEqual(sinais, []);
});

async function carregarComTudoLigado(t, opcoes = {}) {
  const carregado = carregarCompleto(t, { whatsapp: { autoConnect: true }, ...opcoes });
  await passar(t, 6000);
  return carregado;
}

test('o desligamento fecha servidor, acesso remoto, palavra e WhatsApp e depois os extras, nessa ordem', async (t) => {
  const { estado } = await carregarComTudoLigado(t);
  const inicio = estado.eventos.length;
  await estado.encerramento.executar();
  assert.deepStrictEqual(eventosDepois(estado, inicio), ['servidor.close', 'acesso-remoto.stop', 'palavra.kill', 'whatsapp.shutdown', ...EXTRAS_DO_DESLIGAMENTO]);
  assert.strictEqual(estado.processosDaPalavra[0].processo.mortes, 1);
});

test('um segundo desligamento so repete os extras', async (t) => {
  const { estado } = await carregarComTudoLigado(t);
  await estado.encerramento.executar();
  const inicio = estado.eventos.length;
  await estado.encerramento.executar();
  assert.deepStrictEqual(eventosDepois(estado, inicio), EXTRAS_DO_DESLIGAMENTO);
  assert.strictEqual(estado.processosDaPalavra[0].processo.mortes, 1);
});

test('uma etapa do desligamento que falha vai para o log e as outras seguem', async (t) => {
  const { estado } = await carregarComTudoLigado(t);
  const erroDoAcesso = new Error('acesso travou');
  const erroDoZap = new Error('zap travou');
  const erroDaPonte = new Error('ponte travou');
  estado.falhas['acesso-remoto.stop'] = erroDoAcesso;
  estado.falhas['whatsapp.shutdown'] = erroDoZap;
  estado.falhas['ios-bridge.stop'] = erroDaPonte;
  const inicio = estado.eventos.length;
  await estado.encerramento.executar();
  assert.deepStrictEqual(eventosDepois(estado, inicio), ['servidor.close', 'acesso-remoto.stop', 'palavra.kill', 'whatsapp.shutdown', ...EXTRAS_DO_DESLIGAMENTO]);
  assert.deepStrictEqual(estado.erros, [['[Shutdown]', erroDoAcesso], ['[Shutdown]', erroDoZap], ['[Shutdown]', erroDaPonte]]);
});

test('no Linux o before-quit segura a saida, desliga e depois sai; depois disso deixa passar', async (t) => {
  const { main, estado } = await carregarComTudoLigado(t, { plataforma: 'linux' });
  assert.strictEqual(estado.encerramento, null);
  const primeiro = { preventDefault: t.mock.fn() };
  main.emitirNoApp('before-quit', primeiro);
  main.emitirNoApp('before-quit', { preventDefault: t.mock.fn() });
  await esperarFila();
  assert.strictEqual(primeiro.preventDefault.mock.callCount(), 1);
  assert.deepStrictEqual(main.chamadasDoApp, [['quit']]);
  assert.deepStrictEqual(estado.eventos.filter((evento) => evento === 'whatsapp.shutdown'), ['whatsapp.shutdown']);
  const depois = { preventDefault: t.mock.fn() };
  main.emitirNoApp('before-quit', depois);
  assert.strictEqual(depois.preventDefault.mock.callCount(), 0);
});

test('no Linux, se o desligamento trava, a saida acontece em 2 s', async (t) => {
  const { main } = carregarCompleto(t, {
    plataforma: 'linux',
    modulos: { './services/ios-bridge': { PORT: 4321, start() {}, stop: () => new Promise(() => {}) } },
  });
  main.emitirNoApp('before-quit', { preventDefault() {} });
  await passar(t, 1999);
  assert.deepStrictEqual(main.chamadasDoApp, []);
  await passar(t, 1);
  assert.deepStrictEqual(main.chamadasDoApp, [['quit']]);
});

test('na instancia de teste os dados do usuario vao para uma pasta temporaria propria', (t) => {
  const { main } = carregarCompleto(t, { ambiente: { NOVA_TEST_INSTANCE: '1' } });
  const pasta = path.join(os.tmpdir(), 'nova-test-instance');
  assert.deepStrictEqual(main.chamadasDoApp, [['setPath', 'userData', pasta]]);
  assert.ok(fs.statSync(main.app.getPath('userData')).isDirectory());
});

function conteudoFalso({ tipo = 'window', resultado = '{"titulo":"Nova AI"}', falha = null } = {}) {
  const ouvintes = {};
  return {
    ouvintes,
    getType: () => tipo,
    on: (evento, ouvinte) => { ouvintes[evento] = ouvinte; },
    executeJavaScript: async () => {
      if (falha) throw falha;
      return resultado;
    },
    capturePage: async () => ({ toPNG: () => Buffer.from('imagem') }),
  };
}

function carregarFumaca(t) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-fumaca-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const carregado = carregarCompleto(t, { ambiente: { NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: pasta } });
  return { ...carregado, pasta };
}

test('no teste de fumaca o app usa uma pasta de rascunho, nao sobe RTMP nem palavra de ativacao', (t) => {
  const { main, estado, pasta } = carregarFumaca(t);
  assert.deepStrictEqual(main.chamadasDoApp, [['setPath', 'userData', pasta], ['setPath', 'documents', pasta], ['setPath', 'downloads', pasta]]);
  assert.strictEqual(estado.eventos.includes('rtmp.start'), false);
  assert.deepStrictEqual(estado.processosDaPalavra, []);
});

test('no teste de fumaca, 8 s depois de a janela carregar o app grava a tela e o resultado e sai com 0', async (t) => {
  const { main, pasta } = carregarFumaca(t);
  const conteudo = conteudoFalso();
  main.emitirNoApp('web-contents-created', {}, conteudo);
  conteudo.ouvintes['did-finish-load']();
  await passar(t, 7999);
  assert.deepStrictEqual(main.chamadasDoApp.filter(([nome]) => nome === 'exit'), []);
  await passar(t, 1);
  assert.deepStrictEqual(main.chamadasDoApp.filter(([nome]) => nome === 'exit'), [['exit', 0]]);
  assert.strictEqual(fs.readFileSync(path.join(pasta, 'result.json'), 'utf8'), '{"titulo":"Nova AI"}');
  assert.strictEqual(fs.readFileSync(path.join(pasta, 'screen.png'), 'utf8'), 'imagem');
});

test('no teste de fumaca, se ler a pagina falha o app sai com 2; conteudos que nao sao janela sao ignorados', async (t) => {
  const { main, estado } = carregarFumaca(t);
  const outro = conteudoFalso({ tipo: 'webview' });
  main.emitirNoApp('web-contents-created', {}, outro);
  assert.deepStrictEqual(outro.ouvintes, {});
  const falha = new Error('pagina nao respondeu');
  const conteudo = conteudoFalso({ falha });
  main.emitirNoApp('web-contents-created', {}, conteudo);
  conteudo.ouvintes['did-finish-load']();
  await passar(t, 8000);
  assert.deepStrictEqual(main.chamadasDoApp.filter(([nome]) => nome === 'exit'), [['exit', 2]]);
  assert.deepStrictEqual(estado.erros, [['[SMOKE-FAIL]', falha]]);
});

test('no teste de fumaca, se nada acontece em 45 s o app sai com 3', async (t) => {
  const { main } = carregarFumaca(t);
  await passar(t, 44999);
  assert.deepStrictEqual(main.chamadasDoApp.filter(([nome]) => nome === 'exit'), []);
  await passar(t, 1);
  assert.deepStrictEqual(main.chamadasDoApp.filter(([nome]) => nome === 'exit'), [['exit', 3]]);
});
