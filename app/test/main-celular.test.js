'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { carregarMain, comPlataforma } = require('./ajuda/carregar-main');

const CAMADA_DE_SETUP = './services/iphone-setup/setup';
const PONTE_DO_IPHONE = './services/ios-bridge';
const CAM_LIVE = './services/cam-live-service';
const ACESSO_A_CAMERA = './services/camera-acesso';
const PORTA_PADRAO = 8899;
const PORTA_PADRAO_DA_PONTE = 8778;
const MENSAGEM_JANELA_INDISPONIVEL = { success: false, error: 'Janela do Nova indisponível.' };
const MENSAGEM_SEM_IPHONE = { success: false, error: 'Selecione um iPhone conectado.' };
const MENSAGEM_DO_HOOK = { success: true, message: 'Hook de Hardware LSPosed Ativado!' };
const MENSAGEM_PONTE_NAO_INICIOU = { success: false, error: 'O controle do iPhone não iniciou. Feche e reabra o Nova.' };

const CELULAR = 'celular';
const PONTE = 'ponte';

const DELEGACOES = [
  [CELULAR, 'physical-mobile:get-status', [], 'getStatus', []],
  [CELULAR, 'physical-mobile:connect-wifi', ['192.0.2.7'], 'connectWifi', ['192.0.2.7']],
  [CELULAR, 'physical-mobile:disconnect', ['a1'], 'disconnectDevice', ['a1']],
  [CELULAR, 'physical-mobile:ios-console', ['ios-1'], 'iosStartStream', ['ios-1']],
  [CELULAR, 'physical-mobile:stop-stream', ['a1'], 'stopStream', ['a1']],
  [CELULAR, 'physical-mobile:toggle-setting', [{ id: 'a1', setting: 'wifi', enable: true }], 'toggleSetting', ['a1', 'wifi', true]],
  [CELULAR, 'physical-mobile:control-app', [{ id: 'a1', packageName: 'com.exemplo', action: 'open' }], 'controlApp', ['a1', 'com.exemplo', 'open']],
  [CELULAR, 'physical-mobile:automate-browser', [{ id: 'a1', url: 'https://example.com', searchText: 'nova' }], 'automateBrowser', ['a1', 'https://example.com', 'nova']],
  [CELULAR, 'iphone:proxy:set', [{ id: 'ios-1', proxy: 'proxy-de-teste' }], 'iosProxySet', ['ios-1', 'proxy-de-teste']],
  [CELULAR, 'iphone:proxy:clear', [{ id: 'ios-1' }], 'iosProxyClear', ['ios-1']],
  [CELULAR, 'iphone:proxy:status', [{ id: 'ios-1' }], 'iosProxyStatus', ['ios-1']],
  [CELULAR, 'iphone:proxy:check', [{ id: 'ios-1' }], 'iosProxyCheck', ['ios-1']],
  [CELULAR, 'spoofer:get-ios-models', [], 'getIosModels', []],
  [CELULAR, 'spoofer:apply-ios-model', [{ deviceId: 'ios-1', productType: 'iPhone10,2' }], 'applyIOSModel', ['ios-1', 'iPhone10,2']],
  [CELULAR, 'spoofer:clear-ios-model', [{ deviceId: 'ios-1' }], 'clearIOSModel', ['ios-1']],
  [CELULAR, 'spoofer:get-ios-model', [{ deviceId: 'ios-1' }], 'getIOSModel', ['ios-1']],
  [CELULAR, 'physical-mobile:auto-pair-wireless', [{ id: 'a1' }], 'autoPairUsbToWireless', ['a1']],
  [CELULAR, 'physical-mobile:scan-wifi-devices', [], 'scanWifiDevices', []],
  [CELULAR, 'physical-mobile:restart-adb', [], 'restartAdbServer', []],
  [CELULAR, 'physical-mobile:pair-wireless', [{ ip: '192.0.2.8', port: 37000, pairingCode: '123456' }], 'pairWirelessDevice', ['192.0.2.8', 37000, '123456']],
  [CELULAR, 'physical-mobile:ensure-tools', [true], 'ensureTools', [true]],
  [CELULAR, 'physical-mobile:ensure-tools', [], 'ensureTools', [undefined]],
  [CELULAR, 'physical-mobile:get-cam-spoof-status', [{ id: 'a1' }], 'getCamSpoofStatus', ['a1']],
  [CELULAR, 'physical-mobile:install-cam-spoofer', [{ id: 'a1' }], 'installCamSpoofer', ['a1']],
  [CELULAR, 'physical-mobile:start-cam-spoof', [{ id: 'a1', videoPath: '/videos/falso.mp4' }], 'startCamSpoof', ['a1', '/videos/falso.mp4']],
  [CELULAR, 'physical-mobile:stop-cam-spoof', [{ id: 'a1' }], 'stopCamSpoof', ['a1']],
  [CELULAR, 'physical-mobile:start-live-stream', [{ id: 'a1', port: 9100 }], 'startLiveStream', ['a1', 9100]],
  [CELULAR, 'physical-mobile:start-live-stream', [{ id: 'a1', port: 0 }], 'startLiveStream', ['a1', PORTA_PADRAO]],
  [CELULAR, 'physical-mobile:start-live-stream', [{ id: 'a1' }], 'startLiveStream', ['a1', PORTA_PADRAO]],
  [CELULAR, 'physical-mobile:stop-live-stream', [{ id: 'a1' }], 'stopLiveStream', ['a1']],
  [CELULAR, 'physical-mobile:frida-inject', [{ id: 'a1', app: 'com.exemplo' }], 'fridaInject', ['a1', 'com.exemplo']],
  [PONTE, 'live-cam-bridge:get-status', [], 'getStatus', []],
  [PONTE, 'live-cam-bridge:start-server', [9200], 'startServer', [9200]],
  [PONTE, 'live-cam-bridge:start-server', [], 'startServer', [PORTA_PADRAO]],
  [PONTE, 'live-cam-bridge:start-server', [0], 'startServer', [PORTA_PADRAO]],
  [PONTE, 'live-cam-bridge:stop-server', [], 'stopServer', []],
  [PONTE, 'live-cam-bridge:set-spoof-video', [{ filePath: '/videos/a.mp4', meta: { filename: 'a.mp4' } }], 'setSpoofVideo', ['/videos/a.mp4', { filename: 'a.mp4' }]],
  [PONTE, 'live-cam-bridge:set-spoof-video', [{ filePath: '/videos/a.mp4' }], 'setSpoofVideo', ['/videos/a.mp4', {}]],
  [PONTE, 'live-cam-bridge:set-spoof-video', [{ filePath: '/videos/a.mp4', meta: null }], 'setSpoofVideo', ['/videos/a.mp4', {}]],
  [PONTE, 'live-cam-bridge:set-selected-ip', ['192.0.2.9'], 'setSelectedIp', ['192.0.2.9']],
  [CELULAR, 'spoofer:get-models', [], 'getSpooferModels', []],
  [CELULAR, 'spoofer:apply-profile', [{ deviceId: 'a1', brand: 'marca', model: 'modelo', customImei: '350000000000000' }], 'applySpoofProfile', ['a1', 'marca', 'modelo', '350000000000000']],
  [CELULAR, 'spoofer:apply-profile', [{ deviceId: 'a1', brand: 'marca', model: 'modelo' }], 'applySpoofProfile', ['a1', 'marca', 'modelo', null]],
  [CELULAR, 'spoofer:apply-profile', [{ deviceId: 'a1', brand: 'marca', model: 'modelo', customImei: '' }], 'applySpoofProfile', ['a1', 'marca', 'modelo', null]],
  [CELULAR, 'spoofer:set-location', [{ deviceId: 'a1', latitude: -23.5, longitude: -46.6 }], 'setSpoofLocation', ['a1', -23.5, -46.6, undefined]],
  [CELULAR, 'spoofer:set-location', [{ deviceId: 'a1', latitude: -23.5, longitude: -46.6, countryCode: 'BR' }], 'setSpoofLocation', ['a1', -23.5, -46.6, 'BR']],
  [CELULAR, 'spoofer:stop-gps', [{ deviceId: 'a1' }], 'stopFakeGPS', ['a1']],
  [CELULAR, 'spoofer:geo-from-proxy', [{ deviceId: 'a1', proxy: 'proxy-de-teste' }], 'geoFromProxy', ['a1', 'proxy-de-teste']],
  [CELULAR, 'spoofer:apply-locale', [{ deviceId: 'ios-1', timezone: 'America/Sao_Paulo', countryCode: 'BR' }], 'iosApplyLocale', ['ios-1', 'America/Sao_Paulo', 'BR']],
  [CELULAR, 'spoofer:revert-locale', [{ deviceId: 'ios-1' }], 'iosRevertLocale', ['ios-1']],
  [CELULAR, 'spoofer:reboot-device', [{ deviceId: 'a1' }], 'rebootDevice', ['a1']],
  [CELULAR, 'spoofer:reset', [{ deviceId: 'a1' }], 'resetSpoof', ['a1']],
  [CELULAR, 'spoofer:get-gsf-id', [{ deviceId: 'a1' }], 'getGSFAndroidId', ['a1']],
  [CELULAR, 'spoofer:generate-random', [{ deviceId: 'a1', preferredBrand: 'marca' }], 'generateRandomProfile', ['a1', 'marca']],
  [CELULAR, 'spoofer:generate-random', [{ deviceId: 'a1' }], 'generateRandomProfile', ['a1', null]],
  [CELULAR, 'spoofer:apply-dual-imei', [{ deviceId: 'a1', imei1: '350000000000001', imei2: '350000000000002' }], 'applyDualIMEI', ['a1', '350000000000001', '350000000000002']],
  [CELULAR, 'spoofer:verify-profile', [{ deviceId: 'a1' }], 'verifyAppliedProfile', ['a1']],
];

const CANAIS_HANDLE = [
  'physical-mobile:get-status', 'physical-mobile:connect-wifi', 'physical-mobile:disconnect', 'physical-mobile:start-stream',
  'physical-mobile:iphone-prepare', 'physical-mobile:ios-console-open', 'physical-mobile:ios-console-url', 'physical-mobile:ios-console',
  'physical-mobile:stop-stream', 'physical-mobile:toggle-setting', 'physical-mobile:control-app', 'physical-mobile:automate-browser',
  'iphone:proxy:set', 'iphone:proxy:clear', 'iphone:proxy:status', 'iphone:proxy:check',
  'spoofer:get-ios-models', 'spoofer:apply-ios-model', 'spoofer:clear-ios-model', 'spoofer:get-ios-model',
  'physical-mobile:auto-pair-wireless', 'physical-mobile:scan-wifi-devices', 'physical-mobile:restart-adb', 'physical-mobile:pair-wireless',
  'physical-mobile:ensure-tools', 'physical-mobile:get-cam-spoof-status', 'physical-mobile:install-cam-spoofer',
  'physical-mobile:start-cam-spoof', 'physical-mobile:stop-cam-spoof', 'physical-mobile:start-live-stream', 'physical-mobile:stop-live-stream',
  'physical-mobile:frida-inject', 'physical-mobile:trigger-lsposed-broadcast',
  'live-cam-bridge:get-status', 'live-cam-bridge:start-server', 'live-cam-bridge:stop-server', 'live-cam-bridge:set-spoof-video',
  'live-cam-bridge:set-selected-ip', 'live-cam-bridge:broadcast-spoof-cmd', 'live-cam-bridge:select-spoof-video',
  'spoofer:get-models', 'spoofer:apply-profile', 'spoofer:set-location', 'spoofer:stop-gps', 'spoofer:geo-from-proxy',
  'spoofer:apply-locale', 'spoofer:revert-locale', 'spoofer:reboot-device', 'spoofer:reset', 'spoofer:get-gsf-id',
  'spoofer:generate-random', 'spoofer:apply-dual-imei', 'spoofer:verify-profile', 'enable-physical-cameras',
];
const CANAIS_ON = ['physical-mobile:push-live-frame', 'live-cam-bridge:push-pc-frame'];

const naoEhMetodoDoServico = (chave) => typeof chave === 'symbol' || chave === 'then';

function servicoFalso(respostas = {}, propriedades = {}) {
  const chamadas = [];
  return new Proxy({ chamadas, ...propriedades }, {
    get(alvo, chave) {
      if (naoEhMetodoDoServico(chave) || chave in alvo) return alvo[chave];
      return (...argumentos) => {
        chamadas.push([chave, ...argumentos]);
        const resposta = respostas[chave];
        if (resposta instanceof Error) throw resposta;
        return typeof resposta === 'function' ? resposta(...argumentos) : resposta;
      };
    },
  });
}

function carregar(opcoes = {}) {
  const main = carregarMain(opcoes);
  main.janelaPrincipal.chamadas.length = 0;
  return main;
}

const comoAJanela = (main, canal, ...argumentos) => main.canais.handle.get(canal)({ sender: main.janelaPrincipal.webContents }, ...argumentos);
const aguardarOsPendentes = () => new Promise((resolver) => setImmediate(resolver));

function comRelogio(instantes, funcao) {
  const original = Date.now;
  const restantes = instantes.slice();
  Date.now = () => (restantes.length > 1 ? restantes.shift() : restantes[0]);
  const restaurar = () => { Date.now = original; };
  return Promise.resolve().then(funcao).finally(restaurar);
}

function redeFalsa(desfechos) {
  const tentativas = [];
  return {
    tentativas,
    connect: (opcoes) => {
      tentativas.push(opcoes);
      const ouvintes = {};
      const soquete = { once: (evento, ouvinte) => { ouvintes[evento] = ouvinte; return soquete; }, destroy: () => { soquete.destruido = true; } };
      const desfecho = desfechos.shift();
      setImmediate(() => ouvintes[desfecho] && ouvintes[desfecho]());
      return soquete;
    },
  };
}

test('o celular registra os 54 canais handle e os 2 canais on de hoje', () => {
  const main = carregar();
  assert.strictEqual(CANAIS_HANDLE.length, 54);
  for (const canal of CANAIS_HANDLE) assert.ok(main.canais.handle.has(canal), `handle ${canal}`);
  for (const canal of CANAIS_ON) assert.ok(main.canais.on.has(canal), `on ${canal}`);
  for (const canal of CANAIS_HANDLE) assert.ok(!main.canais.on.has(canal), `${canal} nao e on`);
  for (const canal of CANAIS_ON) assert.ok(!main.canais.handle.has(canal), `${canal} nao e handle`);
});

test('cada canal que so delega chama o metodo certo do servico, com os argumentos de hoje, e devolve a resposta dele', async () => {
  const main = carregar();
  for (const [servico, canal, entrada, metodo, esperado] of DELEGACOES) {
    const falso = servicoFalso({ [metodo]: `resposta de ${metodo}` });
    if (servico === CELULAR) main.app.physicalMobileService = falso;
    else main.app.liveCamBridgeService = falso;
    assert.strictEqual(await main.invocar(canal, ...entrada), `resposta de ${metodo}`, `${canal} ${JSON.stringify(entrada)}`);
    assert.deepStrictEqual(falso.chamadas, [[metodo, ...esperado]], `${canal} ${JSON.stringify(entrada)}`);
  }
});

test('o canal que desestrutura o pedido rejeita com TypeError quando vem sem pedido, e nao chama o servico', async () => {
  const main = carregar();
  const falso = servicoFalso();
  const ponte = servicoFalso();
  main.app.physicalMobileService = falso;
  main.app.liveCamBridgeService = ponte;
  const comPedido = [...new Set(DELEGACOES.filter(([, , entrada]) => entrada[0] && typeof entrada[0] === 'object').map(([, canal]) => canal))];
  comPedido.push('physical-mobile:trigger-lsposed-broadcast');
  assert.strictEqual(comPedido.length, 33);
  for (const canal of comPedido) await assert.rejects(() => main.invocar(canal), TypeError, canal);
  assert.deepStrictEqual(falso.chamadas, []);
  assert.deepStrictEqual(ponte.chamadas, []);
});

test('o canal que delega rejeita com o mesmo erro quando o servico falha', async () => {
  const main = carregar();
  const falha = new Error('adb nao respondeu');
  main.app.physicalMobileService = servicoFalso({ getStatus: falha, stopStream: falha });
  await assert.rejects(() => main.invocar('physical-mobile:get-status'), (erro) => erro === falha);
  await assert.rejects(() => main.invocar('physical-mobile:stop-stream', 'a1'), (erro) => erro === falha);
});

test('os canais on repassam o quadro ao servico sem responder nada', () => {
  const main = carregar();
  const celular = servicoFalso();
  const ponte = servicoFalso();
  main.app.physicalMobileService = celular;
  main.app.liveCamBridgeService = ponte;
  assert.strictEqual(main.emitir('physical-mobile:push-live-frame', { frame: 'quadro-1' }).returnValue, undefined);
  assert.strictEqual(main.emitir('live-cam-bridge:push-pc-frame', 'quadro-2').returnValue, undefined);
  assert.deepStrictEqual(celular.chamadas, [['pushLiveFrame', 'quadro-1']]);
  assert.deepStrictEqual(ponte.chamadas, [['pushPcFrame', 'quadro-2']]);
  assert.throws(() => main.emitir('physical-mobile:push-live-frame'), TypeError);
});

test('live-cam-bridge:broadcast-spoof-cmd manda o comando e responde success true, sem esperar a resposta do servico', async () => {
  const main = carregar();
  const ponte = servicoFalso({ broadcastSpoofCommand: 'ignorado' });
  main.app.liveCamBridgeService = ponte;
  assert.deepStrictEqual(await main.invocar('live-cam-bridge:broadcast-spoof-cmd', { acao: 'pausar' }), { success: true });
  assert.deepStrictEqual(ponte.chamadas, [['broadcastSpoofCommand', { acao: 'pausar' }]]);
});

test('o servico e lido na hora da chamada: trocar o servico muda quem responde', async () => {
  const main = carregar();
  main.app.physicalMobileService = servicoFalso({ getStatus: 'primeiro' });
  assert.strictEqual(await main.invocar('physical-mobile:get-status'), 'primeiro');
  main.app.physicalMobileService = servicoFalso({ getStatus: 'segundo' });
  assert.strictEqual(await main.invocar('physical-mobile:get-status'), 'segundo');
});

function prepararSetup(respostas = {}) {
  const chamadas = [];
  return {
    chamadas,
    prompt: (...argumentos) => { chamadas.push(['prompt', ...argumentos]); return respostas.prompt; },
    prepare: async (...argumentos) => {
      chamadas.push(['prepare', ...argumentos]);
      if (respostas.prepare instanceof Error) throw respostas.prepare;
      return respostas.prepare;
    },
  };
}

test('start-stream de iPhone abre o pedido de instalacao sobre a janela e devolve o resultado dele', async () => {
  const setup = prepararSetup({ prompt: { success: true, aberto: 'modal' } });
  const main = carregar({ modulos: { [CAMADA_DE_SETUP]: setup } });
  const celular = servicoFalso({ getStatus: Promise.resolve({ devices: [{ id: 'ios-1', name: 'iPhone de Teste' }] }), startStream: 'nao deve ser chamado' });
  main.app.physicalMobileService = celular;
  assert.deepStrictEqual(await main.invocar('physical-mobile:start-stream', 'ios-1'), { success: true, aberto: 'modal' });
  assert.strictEqual(setup.chamadas.length, 1);
  assert.strictEqual(setup.chamadas[0][1], main.janelaPrincipal);
  assert.deepStrictEqual(setup.chamadas[0][2], { id: 'ios-1' });
  assert.deepStrictEqual(celular.chamadas, [['getStatus']]);
});

test('start-stream de iPhone manda o nome do aparelho a interface depois, so quando o aparelho tem nome e a janela esta viva', async () => {
  const setup = prepararSetup({ prompt: 'pedido' });
  const main = carregar({ modulos: { [CAMADA_DE_SETUP]: setup } });
  const janela = main.janelaPrincipal;
  const status = (devices) => servicoFalso({ getStatus: () => Promise.resolve({ devices }) });
  main.app.physicalMobileService = status([{ id: 'ios-1', name: 'iPhone de Teste' }, { id: 'ios-2', name: 'Outro' }]);
  await main.invocar('physical-mobile:start-stream', 'ios-1');
  await aguardarOsPendentes();
  assert.deepStrictEqual(janela.enviados, [['nova:iphone-setup-open', { id: 'ios-1', name: 'iPhone de Teste' }]]);
  janela.enviados.length = 0;
  main.app.physicalMobileService = status([{ id: 'ios-1', name: '' }]);
  await main.invocar('physical-mobile:start-stream', 'ios-1');
  main.app.physicalMobileService = status([{ id: 'ios-9', name: 'Outro' }]);
  await main.invocar('physical-mobile:start-stream', 'ios-1');
  main.app.physicalMobileService = status(undefined);
  await main.invocar('physical-mobile:start-stream', 'ios-1');
  await aguardarOsPendentes();
  assert.deepStrictEqual(janela.enviados, []);
  main.app.physicalMobileService = status([{ id: 'ios-1', name: 'iPhone de Teste' }]);
  janela.destruida = true;
  await main.invocar('physical-mobile:start-stream', 'ios-1');
  await aguardarOsPendentes();
  assert.deepStrictEqual(janela.enviados, []);
});

test('start-stream de iPhone engole a falha de quem lista os aparelhos e ainda devolve o pedido', async () => {
  const setup = prepararSetup({ prompt: 'pedido' });
  const main = carregar({ modulos: { [CAMADA_DE_SETUP]: setup } });
  main.app.physicalMobileService = servicoFalso({ getStatus: () => Promise.reject(new Error('sem adb')) });
  assert.strictEqual(await main.invocar('physical-mobile:start-stream', 'ios-1'), 'pedido');
  await aguardarOsPendentes();
  assert.deepStrictEqual(main.janelaPrincipal.enviados, []);
});

test('start-stream so trata como iPhone o id que comeca com ios-, e o resto vai para o servico como veio', async () => {
  const setup = prepararSetup({ prompt: 'pedido' });
  const main = carregar({ modulos: { [CAMADA_DE_SETUP]: setup } });
  const celular = servicoFalso({ startStream: 'transmitindo' });
  main.app.physicalMobileService = celular;
  assert.strictEqual(await main.invocar('physical-mobile:start-stream', 'emulator-5554'), 'transmitindo');
  assert.strictEqual(await main.invocar('physical-mobile:start-stream', 5), 'transmitindo');
  assert.strictEqual(await main.invocar('physical-mobile:start-stream'), 'transmitindo');
  assert.deepStrictEqual(celular.chamadas, [['startStream', 'emulator-5554'], ['startStream', 5], ['startStream', undefined]]);
  assert.deepStrictEqual(setup.chamadas, []);
});

test('o modulo de instalacao do iPhone so e carregado quando o iPhone e usado: sem ele o app abre e o Android segue', async () => {
  const main = carregar({ ausentes: [CAMADA_DE_SETUP, PONTE_DO_IPHONE] });
  main.app.physicalMobileService = servicoFalso({ startStream: 'transmitindo' });
  assert.strictEqual(await main.invocar('physical-mobile:start-stream', 'a1'), 'transmitindo');
  await assert.rejects(() => main.invocar('physical-mobile:start-stream', 'ios-1'), /Cannot find module/);
  assert.deepStrictEqual(await main.invocar('physical-mobile:iphone-prepare').catch(() => 'rejeitou'), MENSAGEM_JANELA_INDISPONIVEL);
  const erro = await comoAJanela(main, 'physical-mobile:iphone-prepare', { id: 'ios-1' });
  assert.strictEqual(erro.success, false);
  assert.match(erro.error, /Cannot find module/);
  const url = await main.invocar('physical-mobile:ios-console-url');
  assert.strictEqual(url.success, false);
  assert.match(url.error, /Cannot find module/);
});

test('iphone-prepare so atende a janela do Nova, e pede o iPhone quando falta o id', async () => {
  const setup = prepararSetup({ prepare: { success: true } });
  const main = carregar({ modulos: { [CAMADA_DE_SETUP]: setup } });
  assert.deepStrictEqual(await main.invocar('physical-mobile:iphone-prepare', { id: 'ios-1' }), MENSAGEM_JANELA_INDISPONIVEL);
  for (const pedido of [undefined, null, {}, { id: '' }, { id: 0 }, { password: 'x' }]) {
    assert.deepStrictEqual(await comoAJanela(main, 'physical-mobile:iphone-prepare', pedido), MENSAGEM_SEM_IPHONE, JSON.stringify(pedido));
  }
  assert.deepStrictEqual(setup.chamadas, []);
});

test('iphone-prepare prepara o aparelho com o id em texto, a senha e o servico, e avisa a interface quando deu certo', async () => {
  const setup = prepararSetup({ prepare: { success: true, passos: 3 } });
  const main = carregar({ modulos: { [CAMADA_DE_SETUP]: setup } });
  const celular = servicoFalso();
  main.app.physicalMobileService = celular;
  assert.deepStrictEqual(await comoAJanela(main, 'physical-mobile:iphone-prepare', { id: 77, password: 'senha-de-teste' }), { success: true, passos: 3 });
  assert.deepStrictEqual(setup.chamadas, [['prepare', '77', 'senha-de-teste', celular]]);
  assert.deepStrictEqual(main.janelaPrincipal.enviados, [['physical-mobile:status-updated', { deviceId: '77', streaming: true }]]);
});

test('iphone-prepare nao avisa a interface quando o preparo falha, nao devolve nada ou a janela foi destruida', async () => {
  const falhou = { success: false, error: 'sem confianca' };
  const main = carregar({ modulos: { [CAMADA_DE_SETUP]: prepararSetup({ prepare: falhou }) } });
  assert.deepStrictEqual(await comoAJanela(main, 'physical-mobile:iphone-prepare', { id: 'ios-1' }), falhou);
  const vazio = carregar({ modulos: { [CAMADA_DE_SETUP]: prepararSetup({ prepare: undefined }) } });
  assert.strictEqual(await comoAJanela(vazio, 'physical-mobile:iphone-prepare', { id: 'ios-1' }), undefined);
  const destruida = carregar({ modulos: { [CAMADA_DE_SETUP]: prepararSetup({ prepare: { success: true } }) } });
  destruida.janelaPrincipal.destruida = true;
  assert.deepStrictEqual(await comoAJanela(destruida, 'physical-mobile:iphone-prepare', { id: 'ios-1' }), { success: true });
  for (const m of [main, vazio, destruida]) assert.deepStrictEqual(m.janelaPrincipal.enviados, []);
});

test('iphone-prepare devolve a mensagem do erro quando o preparo lanca', async () => {
  const main = carregar({ modulos: { [CAMADA_DE_SETUP]: prepararSetup({ prepare: new Error('helper nao instalou') }) } });
  assert.deepStrictEqual(await comoAJanela(main, 'physical-mobile:iphone-prepare', { id: 'ios-1' }), { success: false, error: 'helper nao instalou' });
  assert.deepStrictEqual(main.janelaPrincipal.enviados, []);
});

test('ios-console-open so atende a janela do Nova, pede o iPhone sem id e manda a interface abrir o console', async () => {
  const main = carregar();
  assert.deepStrictEqual(await main.invocar('physical-mobile:ios-console-open', 'ios-1'), MENSAGEM_JANELA_INDISPONIVEL);
  assert.deepStrictEqual(await comoAJanela(main, 'physical-mobile:ios-console-open'), MENSAGEM_SEM_IPHONE);
  assert.deepStrictEqual(await comoAJanela(main, 'physical-mobile:ios-console-open', ''), MENSAGEM_SEM_IPHONE);
  assert.deepStrictEqual(main.janelaPrincipal.enviados, []);
  assert.deepStrictEqual(await comoAJanela(main, 'physical-mobile:ios-console-open', 42), { success: true });
  assert.deepStrictEqual(main.janelaPrincipal.enviados, [['nova:iphone-console-open', { id: '42' }]]);
});

function ponteDoIphone({ rodando = false, inicio = undefined, porta = 8123 } = {}) {
  const chamadas = [];
  return {
    chamadas,
    PORT: porta,
    isRunning: () => rodando,
    start: () => { chamadas.push('start'); return inicio; },
  };
}

test('ios-console-url sobe a ponte do iPhone se ela nao roda e responde a URL quando a porta abre', async () => {
  const ponte = ponteDoIphone({ porta: 8123 });
  const rede = redeFalsa(['connect']);
  const main = carregar({ modulos: { [PONTE_DO_IPHONE]: ponte, net: rede } });
  ponte.chamadas.length = 0;
  assert.deepStrictEqual(await main.invocar('physical-mobile:ios-console-url'), { success: true, url: 'http://127.0.0.1:8123/' });
  assert.deepStrictEqual(ponte.chamadas, ['start']);
  assert.deepStrictEqual(rede.tentativas, [{ host: '127.0.0.1', port: 8123, timeout: 800 }]);
});

test('ios-console-url nao sobe de novo a ponte que ja roda, e usa a porta padrao sem PORT valida', async () => {
  const ponte = ponteDoIphone({ rodando: true });
  ponte.PORT = undefined;
  const rede = redeFalsa(['connect']);
  const main = carregar({ modulos: { [PONTE_DO_IPHONE]: ponte, net: rede } });
  ponte.chamadas.length = 0;
  assert.deepStrictEqual(await main.invocar('physical-mobile:ios-console-url'), { success: true, url: `http://127.0.0.1:${PORTA_PADRAO_DA_PONTE}/` });
  assert.deepStrictEqual(ponte.chamadas, []);
  assert.strictEqual(rede.tentativas[0].port, PORTA_PADRAO_DA_PONTE);
});

test('ios-console-url devolve o erro da ponte que nao subiu, sem esperar pela porta', async () => {
  const ponte = ponteDoIphone({ inicio: { ok: false, error: 'porta em uso' } });
  const rede = redeFalsa([]);
  const main = carregar({ modulos: { [PONTE_DO_IPHONE]: ponte, net: rede } });
  assert.deepStrictEqual(await main.invocar('physical-mobile:ios-console-url'), { success: false, error: 'porta em uso' });
  assert.deepStrictEqual(rede.tentativas, []);
  const semAviso = carregar({ modulos: { [PONTE_DO_IPHONE]: ponteDoIphone({ inicio: { ok: true } }), net: redeFalsa(['connect']) } });
  assert.strictEqual((await semAviso.invocar('physical-mobile:ios-console-url')).success, true);
});

test('ios-console-url tenta de novo a cada 150 ms enquanto a porta nao abre, e desiste depois de 4 segundos', async () => {
  const rede = redeFalsa(['error', 'timeout', 'connect']);
  const main = carregar({ modulos: { [PONTE_DO_IPHONE]: ponteDoIphone({ rodando: true }), net: rede } });
  assert.strictEqual((await comRelogio([0, 1000, 2000, 3000], () => main.invocar('physical-mobile:ios-console-url'))).success, true);
  assert.strictEqual(rede.tentativas.length, 3);
  const fechada = redeFalsa(['error', 'error']);
  const desistente = carregar({ modulos: { [PONTE_DO_IPHONE]: ponteDoIphone({ rodando: true }), net: fechada } });
  const resposta = await comRelogio([0, 1000, 2000, 4000], () => desistente.invocar('physical-mobile:ios-console-url'));
  assert.deepStrictEqual(resposta, MENSAGEM_PONTE_NAO_INICIOU);
  assert.strictEqual(fechada.tentativas.length, 2);
});

test('ios-console-url devolve a mensagem do erro quando a ponte lanca', async () => {
  const ponte = { isRunning: () => { throw new Error('ponte quebrada'); } };
  const main = carregar({ modulos: { [PONTE_DO_IPHONE]: ponte, net: redeFalsa([]) } });
  assert.deepStrictEqual(await main.invocar('physical-mobile:ios-console-url'), { success: false, error: 'ponte quebrada' });
});

function execFalso(erros) {
  const comandos = [];
  const exec = (comando, opcoes, aoTerminar) => {
    comandos.push([comando, opcoes]);
    aoTerminar(erros[comandos.length - 1]);
  };
  return { comandos, exec };
}

const ADB = '/ferramentas/adb';
const TRANSMISSAO = (porta) => `http://127.0.0.1:${porta}/stream`;

test('trigger-lsposed-broadcast manda o broadcast pelo adb e responde o hook ativado, sem tentar o su quando deu certo', async () => {
  const processos = execFalso([null]);
  const main = carregar({ modulos: { child_process: { exec: processos.exec } } });
  main.app.physicalMobileService = servicoFalso({}, { adbPath: ADB });
  assert.deepStrictEqual(await main.invocar('physical-mobile:trigger-lsposed-broadcast', { id: 'a1', port: 9100 }), MENSAGEM_DO_HOOK);
  assert.deepStrictEqual(processos.comandos, [[`"${ADB}" -s a1 shell am broadcast -a com.nova.action.START_LIVE_STREAM --es stream_url "${TRANSMISSAO(9100)}"`, { timeout: 10000 }]]);
});

test('trigger-lsposed-broadcast tenta o su quando o broadcast falha e responde o hook ativado mesmo se o su falhar', async () => {
  const processos = execFalso([new Error('sem permissao'), new Error('su negado')]);
  const main = carregar({ modulos: { child_process: { exec: processos.exec } } });
  main.app.physicalMobileService = servicoFalso({}, { adbPath: ADB });
  assert.deepStrictEqual(await main.invocar('physical-mobile:trigger-lsposed-broadcast', { id: 'a1' }), MENSAGEM_DO_HOOK);
  assert.deepStrictEqual(processos.comandos, [
    [`"${ADB}" -s a1 shell am broadcast -a com.nova.action.START_LIVE_STREAM --es stream_url "${TRANSMISSAO(PORTA_PADRAO)}"`, { timeout: 10000 }],
    [`"${ADB}" -s a1 shell su -c "am broadcast -a com.nova.action.START_LIVE_STREAM --es stream_url '${TRANSMISSAO(PORTA_PADRAO)}'"`, { timeout: 10000 }],
  ]);
});

test('trigger-lsposed-broadcast le o caminho do adb na hora de cada comando', async () => {
  const comandos = [];
  const servico = servicoFalso({}, { adbPath: ADB });
  const exec = (comando, opcoes, aoTerminar) => {
    comandos.push(comando);
    servico.adbPath = '/outro/adb';
    aoTerminar(comandos.length === 1 ? new Error('falhou') : null);
  };
  const main = carregar({ modulos: { child_process: { exec } } });
  main.app.physicalMobileService = servico;
  await main.invocar('physical-mobile:trigger-lsposed-broadcast', { id: 'a1', port: 0 });
  assert.ok(comandos[0].startsWith(`"${ADB}" -s a1 shell am broadcast`));
  assert.ok(comandos[1].startsWith('"/outro/adb" -s a1 shell su -c'));
});

const FILTROS_DO_VIDEO = [
  { name: 'Video & Photo Files', extensions: ['mp4', 'webm', 'mov', 'avi', 'mkv', 'jpg', 'jpeg', 'png', 'bmp'] },
  { name: 'Video Files', extensions: ['mp4', 'webm', 'mov', 'avi', 'mkv'] },
  { name: 'Image / Photos', extensions: ['jpg', 'jpeg', 'png', 'bmp'] },
  { name: 'All Files', extensions: ['*'] },
];

function janelaDeEscolha(resposta) {
  const pedidos = [];
  return { pedidos, dialog: { showOpenDialog: async (...argumentos) => { pedidos.push(argumentos); return resposta; } } };
}

test('select-spoof-video abre a escolha de video ou foto sobre a janela principal, com os quatro filtros de hoje', async () => {
  const escolha = janelaDeEscolha({ canceled: true, filePaths: [] });
  const main = carregar({ electron: { dialog: escolha.dialog } });
  main.app.liveCamBridgeService = servicoFalso();
  assert.deepStrictEqual(await main.invocar('live-cam-bridge:select-spoof-video'), { canceled: true });
  assert.strictEqual(escolha.pedidos.length, 1);
  assert.strictEqual(escolha.pedidos[0][0], main.janelaPrincipal);
  assert.deepStrictEqual(escolha.pedidos[0][1], {
    title: 'Selecionar Vídeo ou Foto Falsa para Sequestro de Câmera Celular/PC',
    filters: FILTROS_DO_VIDEO,
    properties: ['openFile'],
  });
});

test('select-spoof-video responde canceled tambem quando a lista vem vazia, e rejeita quando a lista nem existe', async () => {
  const vazia = carregar({ electron: { dialog: janelaDeEscolha({ canceled: false, filePaths: [] }).dialog } });
  vazia.app.liveCamBridgeService = servicoFalso();
  assert.deepStrictEqual(await vazia.invocar('live-cam-bridge:select-spoof-video'), { canceled: true });
  const semLista = carregar({ electron: { dialog: janelaDeEscolha({}).dialog } });
  await assert.rejects(() => semLista.invocar('live-cam-bridge:select-spoof-video'), TypeError);
  assert.deepStrictEqual(vazia.app.liveCamBridgeService.chamadas, []);
});

test('select-spoof-video responde canceled sem avisar a ponte quando a escolha foi cancelada, mesmo com arquivo na lista', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-celular-'));
  try {
    const arquivo = path.join(pasta, 'falso.mp4');
    fs.writeFileSync(arquivo, 'conteudo de teste');
    const main = carregar({ electron: { dialog: janelaDeEscolha({ canceled: true, filePaths: [arquivo] }).dialog } });
    const ponte = servicoFalso();
    main.app.liveCamBridgeService = ponte;
    assert.deepStrictEqual(await main.invocar('live-cam-bridge:select-spoof-video'), { canceled: true });
    assert.deepStrictEqual(ponte.chamadas, []);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('select-spoof-video entrega a primeira escolha a ponte com nome, tamanho e data, e responde o arquivo', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-celular-'));
  try {
    const arquivo = path.join(pasta, 'falso.mp4');
    fs.writeFileSync(arquivo, 'conteudo de teste');
    const escolha = janelaDeEscolha({ canceled: false, filePaths: [arquivo, path.join(pasta, 'outro.mp4')] });
    const main = carregar({ electron: { dialog: escolha.dialog } });
    const ponte = servicoFalso({ setSpoofVideo: new Promise(() => {}) });
    main.app.liveCamBridgeService = ponte;
    const resposta = await main.invocar('live-cam-bridge:select-spoof-video');
    const estatisticas = fs.statSync(arquivo);
    assert.deepStrictEqual(resposta, { success: true, filePath: arquivo, filename: 'falso.mp4', size: 17 });
    assert.deepStrictEqual(ponte.chamadas, [['setSpoofVideo', arquivo, { filename: 'falso.mp4', size: 17, lastModified: estatisticas.mtimeMs }]]);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('select-spoof-video rejeita quando o arquivo escolhido nao existe, sem avisar a ponte', async () => {
  const escolha = janelaDeEscolha({ canceled: false, filePaths: [path.join(os.tmpdir(), 'nova-celular-que-nao-existe.mp4')] });
  const main = carregar({ electron: { dialog: escolha.dialog } });
  const ponte = servicoFalso();
  main.app.liveCamBridgeService = ponte;
  await assert.rejects(() => main.invocar('live-cam-bridge:select-spoof-video'), { code: 'ENOENT' });
  assert.deepStrictEqual(ponte.chamadas, []);
});

test('enable-physical-cameras pede ao acesso a camera com os ajustes do sistema e o sistema de hoje, e devolve o que ele devolve', async () => {
  const aberturas = [];
  const sistema = { getMediaAccessStatus: (tipo) => (tipo === 'camera' ? 'denied' : 'outro') };
  const shell = { openExternal: async (endereco) => { aberturas.push(endereco); } };
  const main = carregar({ electron: { shell, systemPreferences: sistema }, modulos: { [ACESSO_A_CAMERA]: require('../electron/services/camera-acesso') } });
  assert.deepStrictEqual(await comPlataforma('win32', () => main.invocar('enable-physical-cameras')), { success: false, estado: 'denied' });
  assert.deepStrictEqual(aberturas, ['ms-settings:privacy-webcam']);
  assert.deepStrictEqual(await comPlataforma('darwin', () => main.invocar('enable-physical-cameras')), { success: false, estado: 'denied' });
  assert.deepStrictEqual(aberturas, ['ms-settings:privacy-webcam', 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera']);
});

test('enable-physical-cameras entrega ao acesso a camera o systemPreferences, o shell e a plataforma, e responde sem criar promessa propria', () => {
  const recebidos = [];
  const resposta = { success: true };
  const acesso = { liberar: (argumentos) => { recebidos.push(argumentos); return resposta; } };
  const sistema = { getMediaAccessStatus: () => 'granted' };
  const shell = { openExternal: () => 'aberto' };
  const main = carregar({ electron: { shell, systemPreferences: sistema }, modulos: { [ACESSO_A_CAMERA]: acesso } });
  const devolvido = comPlataforma('darwin', () => main.canais.handle.get('enable-physical-cameras')({ sender: {} }));
  assert.strictEqual(devolvido, resposta);
  assert.deepStrictEqual(Object.keys(recebidos[0]), ['systemPreferences', 'shell', 'platform']);
  assert.strictEqual(recebidos[0].platform, 'darwin');
  assert.strictEqual(recebidos[0].systemPreferences.getMediaAccessStatus('camera'), 'granted');
  assert.strictEqual(recebidos[0].shell.openExternal('x'), 'aberto');
});

function camLiveMarcado(linhaDoTempo, resposta) {
  return { register: (opcoes) => { linhaDoTempo.push(['cam-live', opcoes]); if (resposta instanceof Error) throw resposta; return resposta; } };
}

test('o CAM LIVE se registra com a janela, a pasta do usuario e o servico do celular lidos na hora, e o app guarda o que ele devolve', () => {
  const linhaDoTempo = [];
  const registrado = { iphone: 'camLiveIphone' };
  const main = carregar({ modulos: { [CAM_LIVE]: camLiveMarcado(linhaDoTempo, registrado) } });
  assert.strictEqual(linhaDoTempo.length, 1);
  const opcoes = linhaDoTempo[0][1];
  assert.deepStrictEqual(Object.keys(opcoes).sort(), ['getMobileService', 'getWindow', 'ipcMain', 'userDataDir']);
  assert.strictEqual(opcoes.userDataDir, main.pasta('userData'));
  assert.strictEqual(opcoes.getWindow(), main.janelaPrincipal);
  const celular = servicoFalso();
  main.app.physicalMobileService = celular;
  assert.strictEqual(opcoes.getMobileService(), celular);
  assert.strictEqual(main.app.camLiveService, registrado);
});

test('um CAM LIVE que falha ao se registrar nao impede o app de abrir nem os canais do celular', async () => {
  const linhaDoTempo = [];
  const main = carregar({ modulos: { [CAM_LIVE]: camLiveMarcado(linhaDoTempo, new Error('cam live quebrou')) } });
  assert.strictEqual(linhaDoTempo.length, 1);
  main.app.physicalMobileService = servicoFalso({ getStatus: 'vivo' });
  assert.strictEqual(await main.invocar('physical-mobile:get-status'), 'vivo');
  for (const canal of CANAIS_HANDLE) assert.ok(main.canais.handle.has(canal), canal);
});

test('o CAM LIVE se registra antes de qualquer canal do celular', () => {
  const linhaDoTempo = [];
  const canais = { handle: [], on: [] };
  const ipcMain = { handle: (canal) => canais.handle.push([canal, linhaDoTempo.length]), on: (canal) => canais.on.push([canal, linhaDoTempo.length]) };
  carregar({ electron: { ipcMain }, modulos: { [CAM_LIVE]: camLiveMarcado(linhaDoTempo) } });
  assert.strictEqual(linhaDoTempo.length, 1);
  for (const canal of [...CANAIS_HANDLE]) {
    const registro = canais.handle.find(([nome]) => nome === canal);
    assert.ok(registro, canal);
    assert.strictEqual(registro[1], 1, `${canal} depois do CAM LIVE`);
  }
  for (const canal of CANAIS_ON) assert.strictEqual(canais.on.find(([nome]) => nome === canal)[1], 1, `${canal} depois do CAM LIVE`);
});
