'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { carregarMain, comPlataforma } = require('./ajuda/carregar-main');
const { carregarComArranqueCompleto } = require('./ajuda/arranque-completo');

const CANAIS_HANDLE = [
  'focus-app', 'antigravity:prepare', 'antigravity:confirm', 'antigravity:cancel', 'antigravity:close', 'antigravity:minimize',
  'antigravity:maximize', 'execute-ui-command', 'trigger-swarm-status', 'trigger-swarm-log', 'trigger-swarm', 'studio:execute-edit',
  'studio:select-sd-path', 'studio:boot-engine', 'studio:get-engine-status', 'gemini-account:status', 'gemini-account:login',
  'gemini-account:logout', 'gemini-account:set-model', 'gemini-account:send-message',
];
const CANAIS_ON = ['nova-self', 'trigger-system-log', 'cancel-swarm', 'studio:open'];
const MOTOR_DO_GEMINI = './services/gemini-browser-engine';
const CONTROLADOR_DO_ENXAME = './services/agent-swarm-controller';
const ENDERECO_DO_ESTUDIO = 'http://127.0.0.1:7860/sdapi/v1/options';
const CASA_DE_TESTE = path.join(path.sep, 'casa', 'teste');
const SEM_CONTROLADOR = null;

function anotandoConsole(funcao) {
  const antes = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  const chamadas = [];
  console.log = console.info = (...partes) => chamadas.push(['saida', ...partes]);
  console.warn = console.error = (...partes) => chamadas.push(['erro', ...partes]);
  return Promise.resolve().then(funcao).then((resultado) => ({ resultado, chamadas })).finally(() => Object.assign(console, antes));
}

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

function carregarComEnxame(controlador, modulos = {}) {
  function Enxame() { return controlador; }
  return carregarComArranqueCompleto({ modulos: { [CONTROLADOR_DO_ENXAME]: Enxame, ...modulos } }).main;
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

const arquivoDoUsuario = (main, nome) => path.join(main.pasta('userData'), nome);
const escreverJson = (main, nome, valor) => fs.writeFileSync(arquivoDoUsuario(main, nome), JSON.stringify(valor));

test('os agentes registram os 20 canais handle e os 4 canais on de hoje', () => {
  const main = carregar();
  for (const canal of CANAIS_HANDLE) assert.ok(main.canais.handle.has(canal), `handle ${canal}`);
  for (const canal of CANAIS_ON) assert.ok(main.canais.on.has(canal), `on ${canal}`);
  for (const canal of CANAIS_HANDLE) assert.ok(!main.canais.on.has(canal), `${canal} nao e on`);
  for (const canal of CANAIS_ON) assert.ok(!main.canais.handle.has(canal), `${canal} nao e handle`);
});

test('focus-app mostra e foca a janela viva e nao faz nada com a janela destruida', async () => {
  const main = carregar();
  const janela = main.janelaPrincipal;
  assert.strictEqual(await main.invocar('focus-app'), undefined);
  assert.deepStrictEqual(janela.chamadas, [['show'], ['focus']]);
  janela.chamadas.length = 0;
  janela.destruida = true;
  assert.strictEqual(await main.invocar('focus-app'), undefined);
  assert.deepStrictEqual(janela.chamadas, []);
});

test('antigravity:prepare entrega o pedido ao controlador, ou diz que ele nao foi iniciado', async () => {
  const main = carregar();
  const controlador = controladorFalso({ preparePrompt: { success: true, plano: 'p' } });
  main.app.antigravityController = controlador;
  assert.deepStrictEqual(await main.invocar('antigravity:prepare', { prompt: 'abrir o editor' }), { success: true, plano: 'p' });
  assert.deepStrictEqual(controlador.chamadas, [['preparePrompt', 'abrir o editor']]);
  main.app.antigravityController = SEM_CONTROLADOR;
  assert.deepStrictEqual(await main.invocar('antigravity:prepare', { prompt: 'x' }), { success: false, error: 'Antigravity Controller not initialized' });
  await assert.rejects(() => main.invocar('antigravity:prepare'), TypeError);
});

test('antigravity:confirm devolve o sucesso do controlador sem converter, ou o erro sem controlador', async () => {
  const main = carregar();
  const controlador = controladorFalso({ confirmAndExecute: 'feito' });
  main.app.antigravityController = controlador;
  assert.deepStrictEqual(await main.invocar('antigravity:confirm'), { success: 'feito' });
  assert.deepStrictEqual(controlador.chamadas, [['confirmAndExecute']]);
  main.app.antigravityController = SEM_CONTROLADOR;
  assert.deepStrictEqual(await main.invocar('antigravity:confirm'), { success: false, error: 'Antigravity Controller not initialized' });
});

test('antigravity:cancel limpa o pedido, para o monitor, avisa, restaura a janela e minimiza o editor, nessa ordem', async () => {
  const main = carregar();
  const controlador = controladorFalso({ minimizeEditor: true });
  main.app.antigravityController = controlador;
  assert.deepStrictEqual(await main.invocar('antigravity:cancel'), { success: true });
  assert.deepStrictEqual(controlador.chamadas, [
    ['definir pendingPrompt', null], ['stopMonitoring'], ['log', 'Pending prompt cancelled by user.'], ['restoreWindow'], ['minimizeEditor'],
  ]);
  main.app.antigravityController = SEM_CONTROLADOR;
  assert.deepStrictEqual(await main.invocar('antigravity:cancel'), { success: false });
});

test('antigravity:close e antigravity:maximize devolvem o resultado do editor, ou success false sem controlador', async () => {
  const main = carregar();
  const controlador = controladorFalso({ closeEditor: 'fechou', maximizeEditor: 0 });
  main.app.antigravityController = controlador;
  assert.deepStrictEqual(await main.invocar('antigravity:close'), { success: 'fechou' });
  assert.deepStrictEqual(await main.invocar('antigravity:maximize'), { success: 0 });
  assert.deepStrictEqual(controlador.chamadas, [['closeEditor'], ['maximizeEditor']]);
  main.app.antigravityController = SEM_CONTROLADOR;
  assert.deepStrictEqual(await main.invocar('antigravity:close'), { success: false });
  assert.deepStrictEqual(await main.invocar('antigravity:maximize'), { success: false });
});

test('antigravity:minimize para o monitor, restaura a janela e minimiza o editor, ou success false sem controlador', async () => {
  const main = carregar();
  const controlador = controladorFalso({ minimizeEditor: 'minimizou' });
  main.app.antigravityController = controlador;
  assert.deepStrictEqual(await main.invocar('antigravity:minimize'), { success: 'minimizou' });
  assert.deepStrictEqual(controlador.chamadas, [['stopMonitoring'], ['restoreWindow'], ['minimizeEditor']]);
  main.app.antigravityController = SEM_CONTROLADOR;
  assert.deepStrictEqual(await main.invocar('antigravity:minimize'), { success: false });
});

const ENVIOS_DO_NOVA_SELF = [
  ['mic-on', 'ui-command-trigger', { component: 'sensors', type: 'mic', action: 'turn_on' }],
  ['mic-off', 'ui-command-trigger', { component: 'sensors', type: 'mic', action: 'turn_off' }],
  ['camera-on', 'ui-command-trigger', { component: 'sensors', type: 'camera', action: 'turn_on' }],
  ['camera-off', 'ui-command-trigger', { component: 'sensors', type: 'camera', action: 'turn_off' }],
  ['camera-snapshot', 'ui-command-trigger', { component: 'camera', action: 'snapshot' }],
  ['mood-detect-on', 'ui-command-trigger', { component: 'camera', action: 'mood-detect' }],
  ['screen-mirror-on', 'ui-command-trigger', { component: 'sensors', type: 'screen', action: 'turn_on' }],
  ['screen-mirror-off', 'ui-command-trigger', { component: 'sensors', type: 'screen', action: 'turn_off' }],
  ['downloader-open', 'ui-command-trigger', { component: 'downloader', action: 'open' }],
  ['downloader-close', 'ui-command-trigger', { component: 'downloader', action: 'close' }],
  ['chat-open', 'ui-command-trigger', { component: 'window', action: 'chat_open' }],
  ['chat-close', 'ui-command-trigger', { component: 'window', action: 'chat_close' }],
  ['chat-clear', 'nova-action', { component: 'chat', action: 'clear' }],
  ['agentic-mode-on', 'nova-action', { component: 'agentic', action: 'on' }],
  ['agentic-mode-off', 'nova-action', { component: 'agentic', action: 'off' }],
  ['voice-male', 'nova-action', { component: 'voice', action: 'male' }],
  ['voice-female', 'nova-action', { component: 'voice', action: 'female' }],
  ['analytics-open', 'nova-action', { component: 'analytics', action: 'open' }],
  ['history-open', 'nova-action', { component: 'history', action: 'open' }],
];

test('nova-self manda a janela o aviso de cada acao da interface, e nada mais', () => {
  for (const [acao, canal, dados] of ENVIOS_DO_NOVA_SELF) {
    const main = carregar();
    main.emitir('nova-self', { action: acao });
    assert.deepStrictEqual(main.janelaPrincipal.enviados, [[canal, dados]], acao);
    assert.deepStrictEqual(main.janelaPrincipal.chamadas, [], acao);
  }
});

test('nova-self minimiza, restaura e alterna o maximizar da janela sem mandar aviso', () => {
  const main = carregar();
  const janela = main.janelaPrincipal;
  for (const acao of ['window-minimize', 'window-restore', 'window-maximize']) main.emitir('nova-self', { action: acao });
  janela.maximizada = true;
  main.emitir('nova-self', { action: 'window-maximize' });
  assert.deepStrictEqual(janela.chamadas, [['minimize'], ['restore'], ['maximize'], ['unmaximize']]);
  assert.deepStrictEqual(janela.enviados, []);
});

test('nova-self abre a pasta Nova Downloads da casa do usuario com o shell', () => {
  const abertos = [];
  const shell = { openPath: (caminho) => { abertos.push(caminho); } };
  const main = carregar({ electron: { shell }, modulos: { os: { ...os, homedir: () => CASA_DE_TESTE } } });
  main.emitir('nova-self', { action: 'downloader-folder' });
  assert.deepStrictEqual(abertos, [path.join(CASA_DE_TESTE, 'Downloads', 'Nova Downloads')]);
  assert.deepStrictEqual(main.janelaPrincipal.enviados, []);
});

test('nova-self toca o video do YouTube so quando a acao traz o videoId', () => {
  const main = carregar();
  main.emitir('nova-self', { action: 'youtube-play' });
  assert.deepStrictEqual(main.janelaPrincipal.enviados, []);
  main.emitir('nova-self', { action: 'youtube-play', videoId: 'abc123' });
  assert.deepStrictEqual(main.janelaPrincipal.enviados, [['ui-command-trigger', { component: 'youtube', action: 'play', videoId: 'abc123' }]]);
});

test('nova-self ignora acao desconhecida e janela destruida, e so le o pedido com a janela viva', () => {
  const main = carregar();
  main.emitir('nova-self', { action: 'nao-existe' });
  assert.deepStrictEqual(main.janelaPrincipal.enviados, []);
  assert.deepStrictEqual(main.janelaPrincipal.chamadas, []);
  assert.throws(() => main.emitir('nova-self'), TypeError);
  main.janelaPrincipal.destruida = true;
  main.emitir('nova-self', { action: 'mic-on' });
  main.emitir('nova-self');
  assert.deepStrictEqual(main.janelaPrincipal.enviados, []);
});

test('nova-self escreve no console o video tocado', async () => {
  const main = carregar();
  const { chamadas } = await anotandoConsole(() => main.canais.on.get('nova-self')({ sender: {} }, { action: 'youtube-play', videoId: 'v9' }));
  assert.deepStrictEqual(chamadas, [['saida', '[Main] Nova Player: Playing videoId:', 'v9']]);
});

test('execute-ui-command repassa o pedido a interface e responde true', async () => {
  const main = carregar();
  const pedido = { component: 'chat', action: 'open' };
  assert.strictEqual(await main.invocar('execute-ui-command', pedido), true);
  assert.strictEqual(main.janelaPrincipal.enviados.length, 1);
  assert.strictEqual(main.janelaPrincipal.enviados[0][0], 'ui-command-trigger');
  assert.strictEqual(main.janelaPrincipal.enviados[0][1], pedido);
  assert.deepStrictEqual(main.janelaPrincipal.chamadas, []);
});

test('execute-ui-command age na janela antes de avisar a interface, para cada acao da janela', async () => {
  const esperado = [
    ['minimize', [['minimize']]], ['fullscreen', [['setFullScreen', true]]], ['restore', [['show'], ['restore']]],
    ['close', [['close']]], ['maximize', [['maximize']]], ['desconhecida', []],
  ];
  for (const [acao, chamadas] of esperado) {
    const main = carregar();
    const pedido = { component: 'window', action: acao };
    assert.strictEqual(await main.invocar('execute-ui-command', pedido), true, acao);
    assert.deepStrictEqual(main.janelaPrincipal.chamadas, chamadas, acao);
    assert.deepStrictEqual(main.janelaPrincipal.enviados, [['ui-command-trigger', pedido]], acao);
  }
});

test('execute-ui-command desfaz o maximizar e a tela cheia da janela que ja esta assim', async () => {
  const main = carregar();
  const janela = main.janelaPrincipal;
  janela.maximizada = true;
  janela.telaCheia = true;
  await main.invocar('execute-ui-command', { component: 'window', action: 'maximize' });
  await main.invocar('execute-ui-command', { component: 'window', action: 'fullscreen' });
  assert.deepStrictEqual(janela.chamadas, [['unmaximize'], ['setFullScreen', false]]);
});

test('execute-ui-command responde false sem avisar a interface quando a janela foi destruida', async () => {
  const main = carregar();
  main.janelaPrincipal.destruida = true;
  assert.strictEqual(await main.invocar('execute-ui-command', { component: 'window', action: 'close' }), false);
  assert.strictEqual(await main.invocar('execute-ui-command'), false);
  assert.deepStrictEqual(main.janelaPrincipal.enviados, []);
  assert.deepStrictEqual(main.janelaPrincipal.chamadas, []);
});

test('execute-ui-command sem pedido, com a janela viva, rejeita', async () => {
  const main = carregar();
  await assert.rejects(() => main.invocar('execute-ui-command'), TypeError);
});

test('trigger-swarm-status e trigger-swarm-log passam os argumentos ao controlador e respondem true, ou false sem controlador', async () => {
  const main = carregar();
  const controlador = controladorFalso();
  main.app.agentSwarmController = controlador;
  assert.strictEqual(await main.invocar('trigger-swarm-status', { agentId: 'a1', status: 'busy', progress: 40 }), true);
  assert.strictEqual(await main.invocar('trigger-swarm-log', { agent: 'a1', text: 'rodando' }), true);
  assert.deepStrictEqual(controlador.chamadas, [['setStatus', 'a1', 'busy', 40], ['log', 'a1', 'rodando']]);
  main.app.agentSwarmController = SEM_CONTROLADOR;
  assert.strictEqual(await main.invocar('trigger-swarm-status', { agentId: 'a1', status: 'busy', progress: 40 }), false);
  assert.strictEqual(await main.invocar('trigger-swarm-log', { agent: 'a1', text: 'rodando' }), false);
});

test('trigger-swarm sem controlador criado responde handled false e avisa no console', async () => {
  const main = carregar();
  const { resultado, chamadas } = await anotandoConsole(() => main.canais.handle.get('trigger-swarm')({ sender: {} }, { command: 'x', apiKey: 'k', isDelegated: false }));
  assert.deepStrictEqual(resultado, { handled: false });
  assert.deepStrictEqual(chamadas, [['erro', '[Swarm] Controller not initialized yet.']]);
});

test('trigger-swarm sem arquivos de configuracao usa o modelo padrao, a chave do pedido e nenhuma chave da Groq', async () => {
  const controlador = controladorFalso({ executeWorkflow: { handled: true, passos: 3 } });
  const main = carregarComEnxame(controlador);
  assert.deepStrictEqual(await main.invocar('trigger-swarm', { command: 'pesquisar', apiKey: 'chave-do-pedido', isDelegated: true }), { handled: true, passos: 3 });
  assert.deepStrictEqual(controlador.chamadas.filter(([nome]) => nome === 'executeWorkflow'), [
    ['executeWorkflow', 'pesquisar', 'chave-do-pedido', true, { model: 'gemini-3.8-flash', groqKey: '' }],
  ]);
});

test('trigger-swarm le o modelo do agente filho, e o modelo ausente no arquivo volta ao padrao', async () => {
  const controlador = controladorFalso();
  const main = carregarComEnxame(controlador);
  escreverJson(main, 'child_agent_model.json', { model: 'modelo-do-filho' });
  await main.invocar('trigger-swarm', { command: 'c', apiKey: 'k', isDelegated: false });
  escreverJson(main, 'child_agent_model.json', {});
  await main.invocar('trigger-swarm', { command: 'c', apiKey: 'k', isDelegated: false });
  const pedidos = controlador.chamadas.filter(([nome]) => nome === 'executeWorkflow');
  assert.deepStrictEqual(pedidos.map((pedido) => pedido[4]), [{ model: 'modelo-do-filho', groqKey: '' }, { model: 'gemini-3.8-flash', groqKey: '' }]);
});

test('trigger-swarm so troca a chave pela do agente filho quando ela tem mais de 20 caracteres', async () => {
  const controlador = controladorFalso();
  const main = carregarComEnxame(controlador);
  const vinte = 'k'.repeat(20);
  const vinteEUma = 'c'.repeat(21);
  escreverJson(main, 'child_agent_key.json', { apiKey: vinte });
  await main.invocar('trigger-swarm', { command: 'c', apiKey: 'do-pedido', isDelegated: false });
  escreverJson(main, 'child_agent_key.json', { apiKey: vinteEUma });
  await main.invocar('trigger-swarm', { command: 'c', apiKey: 'do-pedido', isDelegated: false });
  escreverJson(main, 'child_agent_key.json', { chave: vinteEUma });
  await main.invocar('trigger-swarm', { command: 'c', apiKey: 'do-pedido', isDelegated: false });
  const pedidos = controlador.chamadas.filter(([nome]) => nome === 'executeWorkflow');
  assert.deepStrictEqual(pedidos.map((pedido) => pedido[2]), ['do-pedido', vinteEUma, 'do-pedido']);
});

test('trigger-swarm le a chave da Groq de apiKey, groqKey ou key, nessa ordem', async () => {
  const controlador = controladorFalso();
  const main = carregarComEnxame(controlador);
  const gravacoes = [{ apiKey: 'a', groqKey: 'g', key: 'k' }, { groqKey: 'g', key: 'k' }, { key: 'k' }, {}];
  for (const conteudo of gravacoes) {
    escreverJson(main, 'groq_key.json', conteudo);
    await main.invocar('trigger-swarm', { command: 'c', apiKey: 'k', isDelegated: false });
  }
  const pedidos = controlador.chamadas.filter(([nome]) => nome === 'executeWorkflow');
  assert.deepStrictEqual(pedidos.map((pedido) => pedido[4].groqKey), ['a', 'g', 'k', '']);
});

test('trigger-swarm com o arquivo da chave quebrado guarda o modelo ja lido e nao chega a ler a Groq', async () => {
  const controlador = controladorFalso();
  const main = carregarComEnxame(controlador);
  escreverJson(main, 'child_agent_model.json', { model: 'modelo-do-filho' });
  fs.writeFileSync(arquivoDoUsuario(main, 'child_agent_key.json'), '{quebrado');
  escreverJson(main, 'groq_key.json', { apiKey: 'groq-de-teste' });
  await main.invocar('trigger-swarm', { command: 'c', apiKey: 'do-pedido', isDelegated: false });
  const pedidos = controlador.chamadas.filter(([nome]) => nome === 'executeWorkflow');
  assert.deepStrictEqual(pedidos, [['executeWorkflow', 'c', 'do-pedido', false, { model: 'modelo-do-filho', groqKey: '' }]]);
});

test('trigger-swarm devolve o erro do fluxo com handled false e registra no console', async () => {
  const controlador = controladorFalso({ executeWorkflow: () => { throw new Error('fluxo caiu'); } });
  const main = carregarComEnxame(controlador);
  const { resultado, chamadas } = await anotandoConsole(() => main.canais.handle.get('trigger-swarm')({ sender: {} }, { command: 'c', apiKey: 'k', isDelegated: false }));
  assert.deepStrictEqual(resultado, { handled: false, error: 'fluxo caiu' });
  assert.strictEqual(chamadas[0][0], 'erro');
  assert.strictEqual(chamadas[0][1], '[Swarm] Error:');
  assert.strictEqual(chamadas[0][2].message, 'fluxo caiu');
});

test('trigger-swarm avisa no console quando usa a chave do agente filho e a da Groq', async () => {
  const main = carregarComEnxame(controladorFalso());
  escreverJson(main, 'child_agent_key.json', { apiKey: 'c'.repeat(21) });
  escreverJson(main, 'groq_key.json', { apiKey: 'groq-de-teste' });
  const { chamadas } = await anotandoConsole(() => main.canais.handle.get('trigger-swarm')({ sender: {} }, { command: 'c', apiKey: 'k', isDelegated: false }));
  assert.deepStrictEqual(chamadas, [['saida', '[Swarm] Using dedicated child-agent API key.'], ['saida', '[Swarm] Groq fallback key loaded.']]);
});

test('cancel-swarm cancela o controlador criado e nao faz nada sem ele', () => {
  const sem = carregar();
  sem.emitir('cancel-swarm');
  const controlador = controladorFalso();
  const main = carregarComEnxame(controlador);
  main.emitir('cancel-swarm');
  assert.deepStrictEqual(controlador.chamadas, [['cancel']]);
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
