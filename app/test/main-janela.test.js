'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { menuTemplate } = require('../electron/services/nova-desktop-parity');
const {
  PASTA_DO_MAIN,
  PASTA_DO_APP,
  ICONE_EMPACOTADO,
  carregarCompleto,
  esperarFila,
  ouvinteDoWebContents,
  ouvinteUnicoDoWebContents,
  chamadasDaJanela,
  recriarJanela,
} = require('./ajuda/ciclo-de-vida');

const EM_DESENVOLVIMENTO = { NODE_ENV: 'development' };
const ROTULO_MOSTRAR = 'Nova AI — Mostrar Janela';
const PAGINA_DO_APP = path.join(PASTA_DO_APP, 'dist', 'index.html');

function rotulos(modelo) {
  return modelo.map((item) => item.label ?? item.type);
}

async function passar(t, milissegundos) {
  t.mock.timers.tick(milissegundos);
  await esperarFila();
}

function itemDaBandeja(estado, rotulo) {
  return estado.bandeja.menu.modelo.find((item) => item.label === rotulo);
}

test('a janela principal nasce com as opcoes de hoje, aparece, ganha foco e carrega o Vite em desenvolvimento', (t) => {
  const { main } = carregarCompleto(t, { ambiente: EM_DESENVOLVIMENTO });
  const janela = main.janelaPrincipal;
  const { icon, ...opcoes } = janela.opcoes;
  assert.deepStrictEqual(opcoes, {
    title: 'Nova AI',
    width: 1400,
    height: 900,
    show: true,
    frame: true,
    skipTaskbar: false,
    alwaysOnTop: true,
    backgroundColor: '#020406',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: true,
      preload: path.join(PASTA_DO_MAIN, 'preload.js'),
      webviewTag: true,
      webSecurity: false,
      allowRunningInsecureContent: true,
      backgroundThrottling: false,
    },
    autoHideMenuBar: true,
  });
  assert.strictEqual(icon.caminho, path.join(PASTA_DO_APP, 'public', 'nova.ico'));
  assert.deepStrictEqual(janela.chamadas.map(([nome]) => nome), ['on', 'setMenu', 'show', 'focus', 'loadURL']);
  assert.deepStrictEqual(chamadasDaJanela(janela, 'loadURL'), [['loadURL', 'http://localhost:5173']]);
  assert.ok(main.registro.some((r) => r.nome === 'app.setAppUserModelId' && r.args[0] === 'com.nova.ai'));
});

test('empacotado, o icone da janela vem da pasta de recursos', (t) => {
  const { main } = carregarCompleto(t);
  assert.strictEqual(main.janelaPrincipal.opcoes.icon.caminho, path.join(main.raiz, 'public', ICONE_EMPACOTADO));
});

test('em producao a janela carrega do servidor local na porta 45678', async (t) => {
  const { main, estado } = carregarCompleto(t);
  const [servidor] = estado.servidores;
  assert.deepStrictEqual(servidor.escutas[0].slice(0, 2), [45678, '127.0.0.1']);
  assert.deepStrictEqual(chamadasDaJanela(main.janelaPrincipal, 'loadURL'), []);
  servidor.escutas[0][2]();
  await esperarFila();
  assert.deepStrictEqual(chamadasDaJanela(main.janelaPrincipal, 'loadURL'), [['loadURL', 'http://localhost:45678/index.html']]);
});

test('com a porta ocupada o servidor tenta a seguinte e a janela carrega nela', async (t) => {
  const { main, estado } = carregarCompleto(t, { ambiente: { NOVA_TEST_PORT: '50000' } });
  const [servidor] = estado.servidores;
  assert.strictEqual(String(servidor.escutas[0][0]), '50000');
  servidor.ouvintes.error(Object.assign(new Error('porta ocupada'), { code: 'EADDRINUSE' }));
  assert.deepStrictEqual(servidor.escutas[1], [50001, '127.0.0.1']);
  servidor.escutas[0][2]();
  await esperarFila();
  assert.deepStrictEqual(chamadasDaJanela(main.janelaPrincipal, 'loadURL'), [['loadURL', 'http://localhost:50001/index.html']]);
});

test('se o servidor local falha por outro motivo, a janela abre o dist/index.html direto', async (t) => {
  const { main, estado } = carregarCompleto(t);
  const erro = Object.assign(new Error('sem permissao'), { code: 'EACCES' });
  estado.servidores[0].ouvintes.error(erro);
  await esperarFila();
  assert.deepStrictEqual(chamadasDaJanela(main.janelaPrincipal, 'loadFile'), [['loadFile', PAGINA_DO_APP]]);
  assert.deepStrictEqual(chamadasDaJanela(main.janelaPrincipal, 'loadURL'), []);
  assert.deepStrictEqual(estado.erros, [['Failed to start production server:', erro]]);
});

test('se a pagina do servidor local nao carrega, a janela fica nela e nao troca para o dist/index.html', async (t) => {
  const { main, estado } = carregarCompleto(t);
  const janela = main.janelaPrincipal;
  const carregamentoQueFalha = Promise.reject(new Error('ERR_ABORTED (-3) loading http://localhost:45678/index.html'));
  carregamentoQueFalha.catch(() => {});
  janela.loadURL = (endereco) => {
    janela.chamadas.push(['loadURL', endereco]);
    return carregamentoQueFalha;
  };
  estado.servidores[0].escutas[0][2]();
  await esperarFila();
  assert.deepStrictEqual(chamadasDaJanela(janela, 'loadURL'), [['loadURL', 'http://localhost:45678/index.html']]);
  assert.deepStrictEqual(chamadasDaJanela(janela, 'loadFile'), []);
  assert.deepStrictEqual(estado.erros, []);
});

test('a bandeja tem as acoes da janela e o Console do iPhone quando as ferramentas do iOS existem', (t) => {
  const { main, estado } = carregarCompleto(t);
  const janela = main.janelaPrincipal;
  assert.deepStrictEqual(estado.bandeja.imagem, { caminho: path.join(main.raiz, 'public', ICONE_EMPACOTADO), tamanho: { width: 18, height: 18 } });
  assert.strictEqual(estado.bandeja.dica, 'Nova AI');
  assert.deepStrictEqual(rotulos(estado.bandeja.menu.modelo), ['Console do iPhone', 'separator', ROTULO_MOSTRAR, 'Ocultar Janela', 'separator', 'Sair do Nova']);
  janela.chamadas.length = 0;
  itemDaBandeja(estado, ROTULO_MOSTRAR).click();
  estado.bandeja.ouvintes.click();
  assert.deepStrictEqual(janela.chamadas, [['show'], ['maximize'], ['focus'], ['show'], ['maximize'], ['focus']]);
  janela.chamadas.length = 0;
  itemDaBandeja(estado, 'Ocultar Janela').click();
  assert.deepStrictEqual(janela.chamadas, [['hide']]);
  itemDaBandeja(estado, 'Sair do Nova').click();
  assert.deepStrictEqual(main.chamadasDoApp, [['quit']]);
});

test('o item Console do iPhone abre uma segunda janela na ponte do iPhone', (t) => {
  const { main, estado } = carregarCompleto(t);
  itemDaBandeja(estado, 'Console do iPhone').click();
  assert.strictEqual(main.janelas.length, 2);
  assert.deepStrictEqual(main.janelas[1].opcoes, {
    width: 1080,
    height: 800,
    title: 'Console do iPhone',
    backgroundColor: '#050a10',
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  assert.deepStrictEqual(main.janelas[1].chamadas, [['loadURL', 'http://127.0.0.1:4321/']]);
});

test('sem as ferramentas do iOS a bandeja nao tem o Console do iPhone', (t) => {
  const { estado } = carregarCompleto(t, { iosDisponivel: false });
  assert.deepStrictEqual(rotulos(estado.bandeja.menu.modelo), [ROTULO_MOSTRAR, 'Ocultar Janela', 'separator', 'Sair do Nova']);
});

test('sem o arquivo do icone nao ha bandeja, e a janela abre do mesmo jeito', (t) => {
  const { main, estado } = carregarCompleto(t, { semIcone: true });
  assert.strictEqual(estado.bandeja, null);
  assert.strictEqual(main.janelas.length, 1);
  assert.deepStrictEqual(chamadasDaJanela(main.janelaPrincipal, 'show'), [['show']]);
});

test('se criar a bandeja falha, o erro vai para o log e a janela abre do mesmo jeito', (t) => {
  const falha = new Error('bandeja recusada');
  const { main, estado } = carregarCompleto(t, { falhas: { bandeja: falha } });
  assert.strictEqual(estado.bandeja, null);
  assert.strictEqual(main.janelas.length, 1);
  assert.deepStrictEqual(chamadasDaJanela(main.janelaPrincipal, 'show'), [['show']]);
});

for (const [plataforma, menusDoApp, definiuMenuDaJanela] of [['darwin', 4, true], ['win32', 3, false], ['linux', 0, true]]) {
  test(`${plataforma}: o menu do app e o menu da janela seguem a plataforma`, (t) => {
    const { main, estado } = carregarCompleto(t, { plataforma });
    const modelo = menuTemplate(plataforma);
    assert.deepStrictEqual(estado.menusDoApp.map((menu) => menu.modelo), modelo ? [modelo] : []);
    assert.strictEqual(modelo ? modelo.length : 0, menusDoApp);
    assert.deepStrictEqual(chamadasDaJanela(main.janelaPrincipal, 'setMenu'), definiuMenuDaJanela ? [['setMenu', null]] : []);
  });
}

test('no Mac, fechar a janela pede para sair do app, e durante o desligamento deixa fechar', (t) => {
  const { main, estado } = carregarCompleto(t, { plataforma: 'darwin' });
  const fechar = chamadasDaJanela(main.janelaPrincipal, 'on').find(([, evento]) => evento === 'close')[2];
  const impedido = { preventDefault: t.mock.fn() };
  fechar(impedido);
  assert.strictEqual(impedido.preventDefault.mock.callCount(), 1);
  assert.deepStrictEqual(main.chamadasDoApp, [['quit']]);
  estado.desligando = true;
  const liberado = { preventDefault: t.mock.fn() };
  fechar(liberado);
  assert.strictEqual(liberado.preventDefault.mock.callCount(), 0);
  assert.deepStrictEqual(main.chamadasDoApp, [['quit']]);
});

for (const plataforma of ['win32', 'linux']) {
  test(`${plataforma}: fechar a janela nao e interceptado`, (t) => {
    const { main } = carregarCompleto(t, { plataforma });
    assert.deepStrictEqual(chamadasDaJanela(main.janelaPrincipal, 'on'), []);
  });
}

test('dois segundos depois de abrir, a janela maximiza, foca e deixa de ficar sempre no topo', (t) => {
  const { main } = carregarCompleto(t, { ambiente: EM_DESENVOLVIMENTO });
  const janela = main.janelaPrincipal;
  janela.chamadas.length = 0;
  t.mock.timers.tick(1999);
  assert.deepStrictEqual(janela.chamadas, []);
  t.mock.timers.tick(1);
  assert.deepStrictEqual(janela.chamadas, [['maximize'], ['focus'], ['setAlwaysOnTop', false]]);
});

test('se a janela ja foi destruida, os dois segundos nao mexem nela', (t) => {
  const { main } = carregarCompleto(t, { ambiente: EM_DESENVOLVIMENTO });
  const janela = main.janelaPrincipal;
  janela.destruida = true;
  janela.chamadas.length = 0;
  t.mock.timers.tick(2000);
  assert.deepStrictEqual(janela.chamadas, []);
});

test('ao terminar de carregar a pagina, a janela vai para o topo e ganha foco, se ainda existe', (t) => {
  const { main } = carregarCompleto(t, { ambiente: EM_DESENVOLVIMENTO });
  const janela = main.janelaPrincipal;
  const aoCarregar = ouvinteUnicoDoWebContents(main, 'did-finish-load');
  janela.chamadas.length = 0;
  aoCarregar();
  assert.deepStrictEqual(janela.chamadas, [['focus'], ['moveTop']]);
  janela.destruida = true;
  janela.chamadas.length = 0;
  aoCarregar();
  assert.deepStrictEqual(janela.chamadas, []);
});

function recargas(janela) {
  return janela.chamadas.filter(([nome]) => nome === 'loadFile' || nome === 'loadURL');
}

test('se o renderizador cai, a janela recarrega depois de 2 s; saida limpa e janela destruida ficam como estao', async (t) => {
  const { main } = carregarCompleto(t);
  const janela = main.janelaPrincipal;
  const aoCair = ouvinteDoWebContents(main, 'render-process-gone');
  aoCair({}, { reason: 'clean-exit', exitCode: 0 });
  await passar(t, 2000);
  assert.deepStrictEqual(recargas(janela), []);
  aoCair({}, { reason: 'crashed', exitCode: 139 });
  await passar(t, 1999);
  assert.deepStrictEqual(recargas(janela), []);
  await passar(t, 1);
  assert.deepStrictEqual(recargas(janela), [['loadFile', PAGINA_DO_APP]]);
  aoCair({}, { reason: 'oom', exitCode: 1 });
  janela.destruida = true;
  await passar(t, 2000);
  assert.deepStrictEqual(recargas(janela), [['loadFile', PAGINA_DO_APP]]);
});

test('em desenvolvimento o renderizador que caiu recarrega o Vite', async (t) => {
  const { main } = carregarCompleto(t, { ambiente: EM_DESENVOLVIMENTO });
  const janela = main.janelaPrincipal;
  janela.chamadas.length = 0;
  ouvinteDoWebContents(main, 'render-process-gone')({}, { reason: 'killed', exitCode: 9 });
  await passar(t, 2000);
  assert.deepStrictEqual(recargas(janela), [['loadURL', 'http://localhost:5173']]);
});

const CONTROLADORES = [
  ['ytdlp', 'ytdlpManager'],
  ['camera-virtual', 'virtualCamInjector'],
  ['enxame', 'agentSwarmController'],
  ['humano', 'novaHumanController'],
  ['antigravity', 'antigravityController'],
  ['estudio', 'novaStudioController'],
  ['celular-fisico', 'physicalMobileService'],
  ['ponte-da-camera', 'liveCamBridgeService'],
];

test('os controladores nascem com a janela, ficam no app e ganham a janela nova numa recriacao', (t) => {
  const { main, estado } = carregarCompleto(t, { ambiente: EM_DESENVOLVIMENTO });
  const primeira = main.janelaPrincipal;
  for (const [nome, propriedade] of CONTROLADORES) {
    assert.strictEqual(estado.criados[nome].length, 1, nome);
    assert.strictEqual(estado.criados[nome][0].argumentos[0], primeira, nome);
    assert.strictEqual(estado.criados[nome][0].argumentos[1], main.app, nome);
    assert.strictEqual(main.app[propriedade], estado.criados[nome][0], nome);
  }
  const [farm] = estado.criados.farm;
  const [celular] = estado.criados['celular-fisico'];
  assert.strictEqual(estado.criados['camera-virtual'][0].argumentos[2], farm);
  assert.strictEqual(estado.criados['ponte-da-camera'][0].argumentos[2], celular);
  assert.strictEqual(celular.camLiveIphone, main.app.camLiveService.iphone);
  assert.strictEqual(farm.mainWindow, primeira);
  const segunda = recriarJanela(main);
  assert.notStrictEqual(segunda, primeira);
  for (const [nome] of CONTROLADORES) {
    assert.strictEqual(estado.criados[nome].length, 1, nome);
    assert.strictEqual(estado.criados[nome][0].mainWindow, segunda, nome);
  }
  assert.strictEqual(farm.mainWindow, segunda);
  assert.strictEqual(estado.criados.farm.length, 1);
});

function acontecimentosDasMensagens(estado) {
  return estado.eventos.filter((evento) => /^(whatsapp|telegram)\./.test(evento));
}

test('o Telegram conecta sozinho aos 6 s e o WhatsApp nao conecta sem arquivo de configuracao', async (t) => {
  const { main, estado } = carregarCompleto(t);
  await passar(t, 5000);
  assert.deepStrictEqual(acontecimentosDasMensagens(estado), []);
  await passar(t, 1000);
  assert.deepStrictEqual(acontecimentosDasMensagens(estado), ['telegram.novo', 'telegram.autoConnect']);
  assert.deepStrictEqual(estado.criados.telegram[0].argumentos, [main.janelaPrincipal, main.app]);
});

test('o WhatsApp so conecta aos 5 s quando a configuracao pede autoConnect', async (t) => {
  const { main, estado } = carregarCompleto(t, { whatsapp: { autoConnect: true } });
  await passar(t, 4999);
  assert.deepStrictEqual(acontecimentosDasMensagens(estado), []);
  await passar(t, 1);
  assert.deepStrictEqual(acontecimentosDasMensagens(estado), ['whatsapp.novo', 'whatsapp.initialize']);
  assert.deepStrictEqual(estado.criados.whatsapp[0].argumentos, [main.janelaPrincipal, main.app]);
  await passar(t, 1000);
  assert.deepStrictEqual(acontecimentosDasMensagens(estado), ['whatsapp.novo', 'whatsapp.initialize', 'telegram.novo', 'telegram.autoConnect']);
});

test('com autoConnect desligado o WhatsApp nao conecta', async (t) => {
  const { estado } = carregarCompleto(t, { whatsapp: { autoConnect: false } });
  await passar(t, 6000);
  assert.strictEqual(estado.criados.whatsapp, undefined);
});

test('configuracao do WhatsApp ilegivel vai para o log e nao derruba o app', async (t) => {
  const { estado } = carregarCompleto(t, { whatsapp: '{quebrado' });
  await passar(t, 6000);
  assert.strictEqual(estado.criados.whatsapp, undefined);
  assert.strictEqual(estado.erros.length, 1);
  assert.strictEqual(estado.erros[0][0], '[WhatsApp] Auto-connect failed:');
  assert.ok(estado.erros[0][1] instanceof SyntaxError);
});

test('durante o desligamento nenhuma conexao automatica acontece', async (t) => {
  const { estado } = carregarCompleto(t, { whatsapp: { autoConnect: true } });
  estado.desligando = true;
  await passar(t, 6000);
  assert.deepStrictEqual(acontecimentosDasMensagens(estado), []);
});

test('a conexao automatica que falha vai para o log e a outra segue', async (t) => {
  const { estado } = carregarCompleto(t, { whatsapp: { autoConnect: true } });
  const erroDoZap = new Error('zap fora');
  const erroDoTelegram = new Error('telegram fora');
  estado.falhas['whatsapp.initialize'] = erroDoZap;
  estado.falhas['telegram.autoConnect'] = erroDoTelegram;
  await passar(t, 6000);
  assert.deepStrictEqual(estado.erros, [['[WhatsApp] Auto-connect failed:', erroDoZap], ['[Telegram] Auto-connect failed:', erroDoTelegram]]);
});

test('numa recriacao os gerentes de mensagem existentes ganham a janela nova, sem nascer de novo', async (t) => {
  const { main, estado } = carregarCompleto(t, { ambiente: EM_DESENVOLVIMENTO, whatsapp: { autoConnect: true } });
  await passar(t, 6000);
  const segunda = recriarJanela(main);
  assert.deepStrictEqual(estado.criados.whatsapp[0].chamadas.filter(([metodo]) => metodo === 'updateMainWindow'), [['updateMainWindow', segunda]]);
  assert.deepStrictEqual(estado.criados.telegram[0].chamadas.filter(([metodo]) => metodo === 'updateMainWindow'), [['updateMainWindow', segunda]]);
  await passar(t, 6000);
  assert.strictEqual(estado.criados.whatsapp.length, 1);
  assert.strictEqual(estado.criados.telegram.length, 1);
  assert.strictEqual(estado.criados.whatsapp[0].chamadas.filter(([metodo]) => metodo === 'initialize').length, 2);
});
