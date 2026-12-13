'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { montarPacote, ehExcluido, RAIZ_DO_APP } = require('../montar-pacote');
const { conferirPacote, violacoesDosArquivos, violacoesDosCanais, violacoesDaTela, canaisDoArranque } = require('../conferir-pacote');
const { lerAsTelasDoPacote } = require('../navegador-do-pacote');

const pastaDeTrabalho = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-pacote-sem-camera-'));
const pacote = path.join(pastaDeTrabalho, 'pacote');
test.after(() => fs.rmSync(pastaDeTrabalho, { recursive: true, force: true }));

const copiarPacote = (nome) => {
  const destino = path.join(pastaDeTrabalho, nome);
  fs.cpSync(pacote, destino, { recursive: true });
  return destino;
};

async function telasOuPular(t, pasta) {
  try {
    return await lerAsTelasDoPacote(pasta);
  } catch (erro) {
    if (process.env.CI) throw erro;
    t.skip(`sem navegador nesta máquina: ${erro.message.split('\n')[0]}`);
    return null;
  }
}

test('a lista cobre o spoof, o frida, o magisk, o apk, o idevicesetlocation, o geo-proxy, o GPS do celular e o fuso do aparelho', () => {
  const exemplos = [
    'electron/services/android-frida.js', 'electron/services/android-magisk.js', 'electron/services/android-spoof.js',
    'electron/services/global-spoof-service.js', 'electron/services/cam-live-service.js', 'electron/services/geo-proxy.js',
    'electron/services/celular-gps.js', 'electron/services/fuso-real-do-aparelho.js', 'resources/nova-cam-spoofer.apk',
    'bin/idevicesetlocation.exe', 'dist/cam-live-eventos.js', 'electron/main.celular.js', 'electron/services/live-cam-bridge.js',
  ];
  exemplos.forEach((exemplo) => assert.strictEqual(ehExcluido(exemplo), true, exemplo));
  ['electron/main.js', 'electron/services/browser-manager.js', 'dist/index.html'].forEach((exemplo) => assert.strictEqual(ehExcluido(exemplo), false, exemplo));
});

test('o pacote montado não leva ferramenta de câmera, abre sem canal dela e não mostra tela dela', async (t) => {
  const { removidos, inertes } = montarPacote({ destino: pacote, versao: '9.9.9' });
  assert.ok(removidos.length > 100);
  assert.ok(inertes.length > 0);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(pacote, 'package.json'), 'utf8')).version, '9.9.9');
  assert.deepStrictEqual(await conferirPacote(pacote, { telas: false }), []);
  const telas = await telasOuPular(t, pacote);
  if (telas) assert.deepStrictEqual(violacoesDaTela(telas), []);
});

test('o código das ferramentas em app/ não foi tocado pela montagem', () => {
  const antes = fs.readFileSync(path.join(RAIZ_DO_APP, 'electron', 'services', 'global-spoof-service.js'), 'utf8');
  assert.doesNotMatch(antes, /moduloInerte/);
  assert.strictEqual(fs.existsSync(path.join(RAIZ_DO_APP, 'dist', 'cam-live.js')), true);
});

test('a barreira recusa arquivo novo com nome de câmera, módulo de verdade no lugar do inerte, apk e a tag do CAM LIVE', () => {
  const sabotado = copiarPacote('sabotado');
  assert.deepStrictEqual(violacoesDosArquivos(sabotado), []);
  fs.writeFileSync(path.join(sabotado, 'electron', 'services', 'camera-nova.js'), 'module.exports = {};\n');
  fs.writeFileSync(path.join(sabotado, 'electron', 'services', 'global-spoof-service.js'), 'module.exports = class Spoof {};\n');
  fs.writeFileSync(path.join(sabotado, 'nova-cam-spoofer.apk'), 'apk');
  const index = path.join(sabotado, 'dist', 'index.html');
  fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace('</head>', '<script src="./cam-live.js" defer></script></head>'));
  const mensagens = violacoesDosArquivos(sabotado).join('\n');
  assert.match(mensagens, /camera-nova\.js/);
  assert.match(mensagens, /global-spoof-service\.js/);
  assert.match(mensagens, /nova-cam-spoofer\.apk/);
  assert.match(mensagens, /ainda carrega o CAM LIVE/);
});

test('o módulo inerte com fim de linha do Windows (CRLF) continua valendo como inerte', () => {
  const comCrlf = copiarPacote('com-crlf');
  const inerte = path.join(comCrlf, 'electron', 'services', 'rtmp-server.js');
  fs.writeFileSync(inerte, fs.readFileSync(inerte, 'utf8').replace(/\n/g, '\r\n'));
  assert.deepStrictEqual(violacoesDosArquivos(comCrlf), []);
});

test('a barreira recusa pacote que abre pelo main de sempre em vez do main da release', () => {
  const sabotado = copiarPacote('sabotado-main');
  const arquivo = path.join(sabotado, 'package.json');
  fs.writeFileSync(arquivo, fs.readFileSync(arquivo, 'utf8').replace('electron/main-de-release.js', 'electron/main.js'));
  assert.match(violacoesDosArquivos(sabotado).join('\n'), /main-de-release/);
});

test('a barreira recusa canal da câmera ou do GPS registrado e pacote que nem abriu', () => {
  const bons = ['handle check-for-update', 'handle get-app-version', 'handle farm:run'];
  assert.deepStrictEqual(violacoesDosCanais(bons), []);
  const ruins = ['handle camlive:start', 'on virtual-cam:control', 'handle physical-mobile:frida-inject', 'handle enable-physical-cameras', 'handle browser-set-geolocation', 'handle rtmp:start-broadcast', 'handle iphone:proxy:set'];
  ruins.forEach((canal) => assert.strictEqual(violacoesDosCanais([...bons, canal]).length, 1, canal));
  assert.strictEqual(violacoesDosCanais([]).length, 3);
});

test('o main da release não deixa o app registrar canal da câmera nem quando o código tenta', () => {
  const canais = canaisDoArranque(pacote);
  assert.deepStrictEqual(violacoesDosCanais(canais), []);
});

test('sem a guarda da release as entradas da câmera aparecem na tela e a barreira acusa', async (t) => {
  const sabotado = copiarPacote('sabotado-tela');
  const index = path.join(sabotado, 'dist', 'index.html');
  fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace('<script src="./guarda-de-release.js"></script>', ''));
  const telas = await telasOuPular(t, sabotado);
  if (!telas) return;
  const mensagens = violacoesDaTela(telas).join('\n');
  assert.match(mensagens, /Câmera Falsa/);
  assert.match(mensagens, /Controle do Celular/);
});
