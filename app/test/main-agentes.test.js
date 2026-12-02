'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { carregarMain, comPlataforma } = require('./ajuda/carregar-main');

const CANAIS_HANDLE = [
  'studio:execute-edit', 'studio:select-sd-path', 'studio:boot-engine', 'studio:get-engine-status', 'gemini-account:status', 'gemini-account:login',
  'gemini-account:logout', 'gemini-account:set-model', 'gemini-account:send-message',
];
const CANAIS_ON = ['studio:open'];
const MOTOR_DO_GEMINI = './services/gemini-browser-engine';
const ENDERECO_DO_ESTUDIO = 'http://127.0.0.1:7860/sdapi/v1/options';
const SEM_CONTROLADOR = null;

function controladorFalso(respostas = {}) {
  const chamadas = [];
  return new Proxy({ chamadas }, {
    get(alvo, chave) {
      if (chave in alvo) return alvo[chave];
      return (...argumentos) => {
        chamadas.push([chave, ...argumentos]);
        const resposta = respostas[chave];
        return typeof resposta === 'function' ? resposta(...argumentos) : resposta;
      };
    },
    set(alvo, chave, valor) {
      chamadas.push([`definir ${String(chave)}`, valor]);
      alvo[chave] = valor;
      return true;
    },
  });
}

function carregar(opcoes = {}) {
  const main = carregarMain(opcoes);
  main.janelaPrincipal.chamadas.length = 0;
  return main;
}

function motorDoGemini(respostas = {}) {
  const chamadas = [];
  const registrar = (nome, padrao) => (...argumentos) => {
    chamadas.push([nome, ...argumentos]);
    const resposta = nome in respostas ? respostas[nome] : padrao;
    if (resposta instanceof Error) throw resposta;
    return resposta;
  };
  return {
    chamadas,
    AVAILABLE_MODELS: ['modelo-a', 'modelo-b'],
    getAuthStatus: registrar('getAuthStatus', { isLoggedIn: true, email: 'conta@example.com' }),
    getSelectedModel: registrar('getSelectedModel', 'modelo-a'),
    setSelectedModel: registrar('setSelectedModel', undefined),
    openGoogleLoginWindow: registrar('openGoogleLoginWindow', { success: true }),
    logoutSession: registrar('logoutSession', { success: true }),
    sendMessage: registrar('sendMessage', { success: true, text: 'oi' }),
  };
}

test('os agentes registram os 9 canais handle e o canal on de hoje', () => {
  const main = carregar();
  for (const canal of CANAIS_HANDLE) assert.ok(main.canais.handle.has(canal), `handle ${canal}`);
  for (const canal of CANAIS_ON) assert.ok(main.canais.on.has(canal), `on ${canal}`);
  for (const canal of CANAIS_HANDLE) assert.ok(!main.canais.on.has(canal), `${canal} nao e on`);
  for (const canal of CANAIS_ON) assert.ok(!main.canais.handle.has(canal), `${canal} nao e handle`);
});

test('studio:execute-edit repassa o pedido ao controlador do estudio, ou diz que ele nao foi iniciado', async () => {
  const main = carregar();
  const controlador = controladorFalso({ executeEdit: { success: true, imagem: 'i.png' } });
  main.app.novaStudioController = controlador;
  assert.deepStrictEqual(await main.invocar('studio:execute-edit', { prompt: 'p' }), { success: true, imagem: 'i.png' });
  assert.deepStrictEqual(controlador.chamadas, [['executeEdit', { prompt: 'p' }]]);
  main.app.novaStudioController = SEM_CONTROLADOR;
  assert.deepStrictEqual(await main.invocar('studio:execute-edit', {}), { success: false, error: 'Studio Controller not initialized' });
});

test('studio:select-sd-path abre a janela de escolher pasta sobre a janela principal e devolve a primeira escolhida, ou null', async () => {
  const chamadas = [];
  let escolha = ['/jogos/sd', '/jogos/outra'];
  const dialog = { showOpenDialogSync: (...argumentos) => { chamadas.push(argumentos); return escolha; } };
  const main = carregar({ electron: { dialog } });
  assert.strictEqual(await main.invocar('studio:select-sd-path'), '/jogos/sd');
  escolha = undefined;
  assert.strictEqual(await main.invocar('studio:select-sd-path'), null);
  assert.strictEqual(chamadas[0][0], main.janelaPrincipal);
  assert.deepStrictEqual(chamadas[0][1], { title: 'Selecionar Pasta do Stable Diffusion', properties: ['openDirectory'] });
});

function pastaDoStable(main, arquivos) {
  const pasta = main.pasta('stable-diffusion');
  fs.mkdirSync(pasta, { recursive: true });
  for (const arquivo of arquivos) fs.writeFileSync(path.join(pasta, arquivo), '');
  return pasta;
}

test('studio:boot-engine recusa pasta vazia, pasta que nao existe e pasta sem o script de subida', async () => {
  const main = carregar();
  assert.deepStrictEqual(await main.invocar('studio:boot-engine'), { success: false, error: 'Invalid Stable Diffusion path' });
  assert.deepStrictEqual(await main.invocar('studio:boot-engine', main.pasta('nao-existe')), { success: false, error: 'Invalid Stable Diffusion path' });
  const semScript = pastaDoStable(main, ['outro.txt']);
  const naoAcha = { success: false, error: 'webui-user.bat not found in selected folder' };
  assert.deepStrictEqual(await comPlataforma('win32', () => main.invocar('studio:boot-engine', semScript)), naoAcha);
  assert.deepStrictEqual(await comPlataforma('darwin', () => main.invocar('studio:boot-engine', semScript)), naoAcha);
  const soComOBat = pastaDoStable(main, ['webui-user.bat']);
  assert.deepStrictEqual(await comPlataforma('darwin', () => main.invocar('studio:boot-engine', soComOBat)), naoAcha);
});

function comTemporizadores(funcao) {
  const originais = { setInterval: global.setInterval, clearInterval: global.clearInterval };
  const intervalos = [];
  const limpos = [];
  global.setInterval = (acao, espera) => { intervalos.push({ acao, espera }); return intervalos.length; };
  global.clearInterval = (id) => { limpos.push(id); };
  return Promise.resolve().then(() => funcao({ intervalos, limpos })).finally(() => Object.assign(global, originais));
}

function cenarioDoEstudio(respostasDoAxios = []) {
  const processos = [];
  const pedidos = [];
  const filaDeRespostas = [...respostasDoAxios];
  const spawn = (...argumentos) => {
    const processo = { unrefs: 0, unref() { this.unrefs++; } };
    processos.push({ argumentos, processo });
    return processo;
  };
  const axios = {
    get: async (...argumentos) => {
      pedidos.push(argumentos);
      const resposta = filaDeRespostas.length ? filaDeRespostas.shift() : new Error('sem resposta');
      if (resposta instanceof Error) throw resposta;
      return resposta;
    },
  };
  const main = carregar({ modulos: { child_process: { spawn }, axios } });
  return { main, processos, pedidos };
}

test('studio:boot-engine sobe o webui-user.bat pelo cmd no Windows, solto do app, e confere a porta a cada 3 segundos', async () => {
  const { main, processos, pedidos } = cenarioDoEstudio([{ status: 200 }]);
  const pasta = pastaDoStable(main, ['webui-user.bat']);
  await comTemporizadores(async ({ intervalos, limpos }) => {
    assert.deepStrictEqual(await comPlataforma('win32', () => main.invocar('studio:boot-engine', pasta)), { success: true });
    assert.deepStrictEqual(processos.map(({ argumentos }) => argumentos), [
      ['cmd.exe', ['/c', 'webui-user.bat', '--api', '--xformers'], { cwd: pasta, detached: true, stdio: 'ignore' }],
    ]);
    assert.strictEqual(processos[0].processo.unrefs, 1);
    assert.deepStrictEqual(intervalos.map(({ espera }) => espera), [3000]);
    assert.deepStrictEqual(pedidos, []);
    await intervalos[0].acao();
    assert.deepStrictEqual(pedidos, [[ENDERECO_DO_ESTUDIO, { timeout: 1000 }]]);
    assert.deepStrictEqual(limpos, [1]);
  });
  assert.deepStrictEqual(main.janelaPrincipal.enviados, [['studio:engine-status', { status: 'LIVE' }]]);
});

test('studio:boot-engine sobe o webui.sh pelo bash no Mac', async () => {
  const { main, processos } = cenarioDoEstudio();
  const pasta = pastaDoStable(main, ['webui.sh']);
  await comTemporizadores(async () => {
    assert.deepStrictEqual(await comPlataforma('darwin', () => main.invocar('studio:boot-engine', pasta)), { success: true });
  });
  assert.deepStrictEqual(processos.map(({ argumentos }) => argumentos), [
    ['/bin/bash', ['webui.sh', '--api'], { cwd: pasta, detached: true, stdio: 'ignore' }],
  ]);
});

test('studio:boot-engine segue esperando enquanto a porta nao responde 200, e avisa TIMEOUT na 121a conferencia', async () => {
  const { main, pedidos } = cenarioDoEstudio([{ status: 204 }, new Error('recusou')]);
  const pasta = pastaDoStable(main, ['webui-user.bat']);
  await comTemporizadores(async ({ intervalos, limpos }) => {
    await comPlataforma('win32', () => main.invocar('studio:boot-engine', pasta));
    for (let conferencia = 1; conferencia <= 120; conferencia++) await intervalos[0].acao();
    assert.deepStrictEqual(limpos, []);
    assert.deepStrictEqual(main.janelaPrincipal.enviados, []);
    await intervalos[0].acao();
    assert.deepStrictEqual(limpos, [1]);
  });
  assert.strictEqual(pedidos.length, 121);
  assert.deepStrictEqual(main.janelaPrincipal.enviados, [['studio:engine-status', { status: 'TIMEOUT' }]]);
});

test('studio:boot-engine avisa LIVE e depois TIMEOUT quando a 121a conferencia e a que responde 200, e limpa o intervalo duas vezes', async () => {
  const { main } = cenarioDoEstudio([...Array(120).fill(new Error('recusou')), { status: 200 }]);
  const pasta = pastaDoStable(main, ['webui-user.bat']);
  await comTemporizadores(async ({ intervalos, limpos }) => {
    await comPlataforma('win32', () => main.invocar('studio:boot-engine', pasta));
    for (let conferencia = 1; conferencia <= 121; conferencia++) await intervalos[0].acao();
    assert.deepStrictEqual(limpos, [1, 1]);
  });
  assert.deepStrictEqual(main.janelaPrincipal.enviados, [['studio:engine-status', { status: 'LIVE' }], ['studio:engine-status', { status: 'TIMEOUT' }]]);
});

test('studio:boot-engine devolve o erro quando o processo nao sobe, e uma segunda subida cria outro processo', async () => {
  const falha = cenarioDoEstudio();
  const pasta = pastaDoStable(falha.main, ['webui-user.bat']);
  const semProcesso = carregar({ modulos: { child_process: { spawn: () => { throw new Error('cmd negado'); } } } });
  assert.deepStrictEqual(await comPlataforma('win32', () => semProcesso.invocar('studio:boot-engine', pasta)), { success: false, error: 'cmd negado' });
  await comTemporizadores(async () => {
    await comPlataforma('win32', () => falha.main.invocar('studio:boot-engine', pasta));
    await comPlataforma('win32', () => falha.main.invocar('studio:boot-engine', pasta));
  });
  assert.strictEqual(falha.processos.length, 2);
});

test('studio:get-engine-status responde LIVE so com 200, e OFFLINE nos outros casos e no erro', async () => {
  const { main, pedidos } = cenarioDoEstudio([{ status: 200 }, { status: 503 }, new Error('recusou')]);
  assert.deepStrictEqual(await main.invocar('studio:get-engine-status'), { status: 'LIVE' });
  assert.deepStrictEqual(await main.invocar('studio:get-engine-status'), { status: 'OFFLINE' });
  assert.deepStrictEqual(await main.invocar('studio:get-engine-status'), { status: 'OFFLINE' });
  assert.deepStrictEqual(pedidos, Array(3).fill([ENDERECO_DO_ESTUDIO, { timeout: 500 }]));
});

test('studio:open manda a janela viva abrir o estudio com o valor recebido', () => {
  const main = carregar();
  main.emitir('studio:open', 'imagem');
  main.emitir('studio:open');
  main.janelaPrincipal.destruida = true;
  main.emitir('studio:open', 'depois');
  assert.deepStrictEqual(main.janelaPrincipal.enviados, [['open-studio', 'imagem'], ['open-studio', undefined]]);
});

test('gemini-account sem o motor responde o estado vazio, o erro, false e nao toca a janela', async () => {
  const main = carregar({ ausentes: [MOTOR_DO_GEMINI] });
  assert.deepStrictEqual(await main.invocar('gemini-account:status'), { isLoggedIn: false, email: null, models: [], selectedModel: null });
  assert.deepStrictEqual(await main.invocar('gemini-account:login'), { success: false, error: 'Engine not available' });
  assert.deepStrictEqual(await main.invocar('gemini-account:logout'), { success: false, error: 'Engine not available' });
  assert.strictEqual(await main.invocar('gemini-account:set-model', 'modelo-b'), false);
  assert.deepStrictEqual(await main.invocar('gemini-account:send-message', { texto: 'oi' }), { success: false, error: 'Engine not available' });
  assert.deepStrictEqual(main.janelaPrincipal.enviados, []);
});

test('gemini-account:status junta o estado do login com os modelos e o modelo escolhido', async () => {
  const motor = motorDoGemini();
  const main = carregar({ modulos: { [MOTOR_DO_GEMINI]: motor } });
  assert.deepStrictEqual(await main.invocar('gemini-account:status'), {
    isLoggedIn: true, email: 'conta@example.com', models: ['modelo-a', 'modelo-b'], selectedModel: 'modelo-a',
  });
});

test('gemini-account:login abre a janela do Google com a janela principal e avisa a interface do novo estado', async () => {
  const motor = motorDoGemini({ openGoogleLoginWindow: { success: true, email: 'conta@example.com' } });
  const main = carregar({ modulos: { [MOTOR_DO_GEMINI]: motor } });
  assert.deepStrictEqual(await main.invocar('gemini-account:login'), { success: true, email: 'conta@example.com' });
  assert.strictEqual(motor.chamadas[0][1], main.janelaPrincipal);
  assert.deepStrictEqual(main.janelaPrincipal.enviados, [[
    'gemini-account:status-changed',
    { isLoggedIn: true, email: 'conta@example.com', models: ['modelo-a', 'modelo-b'], selectedModel: 'modelo-a' },
  ]]);
});

test('gemini-account:login com a janela destruida nao avisa a interface, e com erro do motor devolve o erro', async () => {
  const motor = motorDoGemini();
  const main = carregar({ modulos: { [MOTOR_DO_GEMINI]: motor } });
  main.janelaPrincipal.destruida = true;
  assert.deepStrictEqual(await main.invocar('gemini-account:login'), { success: true });
  assert.deepStrictEqual(main.janelaPrincipal.enviados, []);
  const quebrado = carregar({ modulos: { [MOTOR_DO_GEMINI]: motorDoGemini({ openGoogleLoginWindow: new Error('janela fechada') }) } });
  assert.deepStrictEqual(await quebrado.invocar('gemini-account:login'), { success: false, error: 'janela fechada' });
  assert.deepStrictEqual(quebrado.janelaPrincipal.enviados, []);
});

test('gemini-account:logout sai da sessao e avisa a interface que ninguem esta logado, sem capturar erro do motor', async () => {
  const motor = motorDoGemini({ logoutSession: { success: true, saiu: true } });
  const main = carregar({ modulos: { [MOTOR_DO_GEMINI]: motor } });
  assert.deepStrictEqual(await main.invocar('gemini-account:logout'), { success: true, saiu: true });
  assert.deepStrictEqual(main.janelaPrincipal.enviados, [[
    'gemini-account:status-changed',
    { isLoggedIn: false, email: null, models: ['modelo-a', 'modelo-b'], selectedModel: 'modelo-a' },
  ]]);
  const quebrado = carregar({ modulos: { [MOTOR_DO_GEMINI]: motorDoGemini({ logoutSession: new Error('sem sessao') }) } });
  await assert.rejects(() => quebrado.invocar('gemini-account:logout'), { message: 'sem sessao' });
});

test('gemini-account:set-model grava o modelo no motor e responde true; send-message devolve a resposta ou o erro', async () => {
  const motor = motorDoGemini();
  const main = carregar({ modulos: { [MOTOR_DO_GEMINI]: motor } });
  assert.strictEqual(await main.invocar('gemini-account:set-model', 'modelo-b'), true);
  assert.deepStrictEqual(await main.invocar('gemini-account:send-message', { texto: 'oi' }), { success: true, text: 'oi' });
  assert.deepStrictEqual(motor.chamadas, [['setSelectedModel', 'modelo-b'], ['sendMessage', { texto: 'oi' }]]);
  const quebrado = carregar({ modulos: { [MOTOR_DO_GEMINI]: motorDoGemini({ sendMessage: new Error('rede caiu') }) } });
  assert.deepStrictEqual(await quebrado.invocar('gemini-account:send-message', {}), { success: false, error: 'rede caiu' });
});

function marcandoRequire(pedido, marca, funcao) {
  const original = Module._load;
  Module._load = function carregarMarcando(solicitado, ...resto) {
    if (solicitado === pedido) marca('gemini');
    return original.call(this, solicitado, ...resto);
  };
  try {
    return funcao();
  } finally {
    Module._load = original;
  }
}

test('os registros com efeito na hora andam na ordem de hoje: CAM LIVE, servico do Kling, primeira leitura da CPU, navegador, CDP, motor do Gemini e farm', () => {
  const linhaDoTempo = [];
  const marca = (nome) => linhaDoTempo.push(nome);
  class KlingMarcado { constructor() { marca('kling'); } }
  class FarmMarcado { loadProfiles() {} registerIPC() { marca('farm'); } }
  const modulos = {
    './services/cam-live-service': { register: () => { marca('cam-live'); } },
    './services/kling-video-service': KlingMarcado,
    './services/browser-manager': { registerBrowserHandlers: () => marca('navegador') },
    './services/cdp-shim': { startCdpShim: () => { marca('cdp'); return Promise.resolve(); } },
    './services/browserFarmService': FarmMarcado,
    [MOTOR_DO_GEMINI]: motorDoGemini(),
    os: { ...os, cpus: () => { marca('cpu'); return os.cpus(); } },
  };
  marcandoRequire(MOTOR_DO_GEMINI, marca, () => carregarMain({ modulos }));
  assert.deepStrictEqual(linhaDoTempo.filter((nome, i) => nome !== 'cpu' || linhaDoTempo.indexOf('cpu') === i), ['cam-live', 'kling', 'cpu', 'navegador', 'cdp', 'gemini', 'farm']);
});

test('o motor do Gemini carrega uma vez so no registro, e um motor que falha ao carregar deixa o app abrir', () => {
  const carregados = [];
  marcandoRequire(MOTOR_DO_GEMINI, (nome) => carregados.push(nome), () => carregarMain({ modulos: { [MOTOR_DO_GEMINI]: motorDoGemini() } }));
  assert.deepStrictEqual(carregados, ['gemini']);
  assert.doesNotThrow(() => carregarMain({ ausentes: [MOTOR_DO_GEMINI] }));
});
