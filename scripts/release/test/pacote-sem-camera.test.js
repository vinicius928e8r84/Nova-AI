'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { montarPacote, ehExcluido, RAIZ_DO_APP, LISTA } = require('../montar-pacote');
const { aplicarCortes } = require('../cortar-codigo');
const { conferirPacote, violacoesDosArquivos, violacoesDosCanais, violacoesDaTela, violacoesDoInstalado, canaisDoArranque } = require('../conferir-pacote');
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

const BUNDLE = path.join('dist', 'assets', 'index-Dun7lr2S.js');
const TABELA_DO_BUNDLE = path.join(__dirname, '..', '..', '..', 'interface', 'sem-ferramentas-de-camera', 'cortes_da_release.py');

const escrever = (pasta, relativo, conteudo) => {
  fs.mkdirSync(path.dirname(path.join(pasta, relativo)), { recursive: true });
  fs.writeFileSync(path.join(pasta, relativo), conteudo);
};

test('o pacote montado não leva ferramenta de câmera, abre sem canal dela, sem erro e sem tela dela', async (t) => {
  const { removidos } = montarPacote({ destino: pacote, versao: '9.9.9' });
  assert.ok(removidos.length > 100);
  const dados = JSON.parse(fs.readFileSync(path.join(pacote, 'package.json'), 'utf8'));
  assert.strictEqual(dados.version, '9.9.9');
  assert.strictEqual(dados.main, 'electron/main.js');
  assert.strictEqual(fs.existsSync(path.join(pacote, 'requirements.txt')), true);
  LISTA.dependenciasQueNaoPodemEntrar.forEach((nome) => assert.strictEqual(dados.dependencies[nome], undefined, nome));
  assert.deepStrictEqual(await conferirPacote(pacote, { telas: false }), []);
  const telas = await telasOuPular(t, pacote);
  if (telas) assert.deepStrictEqual(violacoesDaTela(telas), []);
});

test('nenhum arquivo do pacote leva o nome, o texto ou o canal de uma ferramenta de câmera da lista em JSON', () => {
  assert.ok(LISTA.textosQueNaoPodemEstarNoPacote.length > 20);
  assert.deepStrictEqual(violacoesDosArquivos(pacote), []);
  const bundle = fs.readFileSync(path.join(pacote, BUNDLE), 'utf8');
  LISTA.textosQueNaoPodemEstarNoPacote.forEach((texto) => assert.strictEqual(bundle.includes(texto), false, texto));
});

test('nenhum canal que o app da release chama fica sem registro no processo principal', () => {
  const registrados = new Set(canaisDoArranque(pacote).map((canal) => canal.split(' ').slice(1).join(' ')));
  const bundle = fs.readFileSync(path.join(pacote, BUNDLE), 'utf8');
  const chamados = [...bundle.matchAll(/\.invoke\(\s*["']([a-zA-Z0-9:_-]+)["']/g)].map((achado) => achado[1]);
  assert.ok(chamados.length > 10);
  assert.deepStrictEqual(chamados.filter((canal) => !registrados.has(canal)), []);
});

test('o código das ferramentas em app/ não foi tocado pela montagem', () => {
  const origem = fs.readFileSync(path.join(RAIZ_DO_APP, 'electron', 'services', 'global-spoof-service.js'), 'utf8');
  assert.match(origem, /class|function/);
  assert.strictEqual(fs.existsSync(path.join(RAIZ_DO_APP, 'dist', 'cam-live.js')), true);
  assert.match(fs.readFileSync(path.join(RAIZ_DO_APP, BUNDLE), 'utf8'), /virtualCam/);
  assert.match(fs.readFileSync(path.join(RAIZ_DO_APP, 'electron', 'preload.js'), 'utf8'), /virtualCam/);
  const mudados = execFileSync('git', ['status', '--porcelain', '--', 'app'], { cwd: path.join(RAIZ_DO_APP, '..'), encoding: 'utf8' });
  assert.strictEqual(mudados.trim(), '');
});

test('a barreira recusa arquivo novo com nome de câmera, apk, texto da câmera e dependência dela', () => {
  const sabotado = copiarPacote('sabotado');
  assert.deepStrictEqual(violacoesDosArquivos(sabotado), []);
  escrever(sabotado, 'electron/services/camera-nova.js', 'module.exports = {};\n');
  escrever(sabotado, 'electron/services/global-spoof-service.js', 'module.exports = class Spoof {};\n');
  escrever(sabotado, 'nova-cam-spoofer.apk', 'apk');
  escrever(sabotado, 'electron/services/qualquer.js', "ipcMain.handle('x', () => api.virtualCam.control());\n");
  const index = path.join(sabotado, 'dist', 'index.html');
  fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace('</head>', '<script src="./cam-live.js" defer></script></head>'));
  const arquivoDoPacote = path.join(sabotado, 'package.json');
  const dados = JSON.parse(fs.readFileSync(arquivoDoPacote, 'utf8'));
  dados.dependencies['node-media-server'] = '^4.2.8';
  fs.writeFileSync(arquivoDoPacote, JSON.stringify(dados));
  const mensagens = violacoesDosArquivos(sabotado).join('\n');
  assert.match(mensagens, /camera-nova\.js/);
  assert.match(mensagens, /global-spoof-service\.js/);
  assert.match(mensagens, /nova-cam-spoofer\.apk/);
  assert.match(mensagens, /qualquer\.js do pacote traz "virtualCam"/);
  assert.match(mensagens, /index\.html do pacote traz "cam-live"/);
  assert.match(mensagens, /dependência node-media-server/);
});

test('a barreira olha dentro do asar: nome e texto de câmera escondidos lá dentro são recusados', async () => {
  const asar = require(path.join(RAIZ_DO_APP, 'node_modules', '@electron', 'asar'));
  const conteudo = path.join(pastaDeTrabalho, 'conteudo-do-asar');
  escrever(conteudo, 'electron/main.js', "const camera = api.virtualCam;\n");
  escrever(conteudo, 'electron/services/rtmp-server.js', 'x\n');
  escrever(conteudo, 'package.json', '{}');
  const instalado = path.join(pastaDeTrabalho, 'recursos');
  fs.mkdirSync(instalado, { recursive: true });
  await asar.createPackage(conteudo, path.join(instalado, 'app.asar'));
  const mensagens = violacoesDoInstalado(instalado).join('\n');
  assert.match(mensagens, /dentro de app\.asar.*rtmp-server\.js/);
  assert.match(mensagens, /app\.asar:electron\/main\.js dentro de app\.asar traz "virtualCam"/);
});

test('a barreira recusa pacote que abre por outro main', () => {
  const sabotado = copiarPacote('sabotado-main');
  const arquivo = path.join(sabotado, 'package.json');
  fs.writeFileSync(arquivo, fs.readFileSync(arquivo, 'utf8').replace('electron/main.js', 'electron/main-de-release.js'));
  assert.match(violacoesDosArquivos(sabotado).join('\n'), /main-de-release/);
});

test('a barreira recusa canal da câmera ou do GPS registrado e pacote que nem abriu', () => {
  const bons = ['handle check-for-update', 'handle get-app-version', 'handle farm:run'];
  assert.deepStrictEqual(violacoesDosCanais(bons), []);
  const ruins = ['handle camlive:start', 'on virtual-cam:control', 'handle physical-mobile:frida-inject', 'handle enable-physical-cameras', 'handle browser-set-geolocation', 'handle rtmp:start-broadcast', 'handle iphone:proxy:set'];
  ruins.forEach((canal) => assert.strictEqual(violacoesDosCanais([...bons, canal]).length, 1, canal));
  assert.strictEqual(violacoesDosCanais([]).length, 3);
});

test('um main que registra canal de câmera é pego pelo arranque do pacote', () => {
  const sabotado = copiarPacote('sabotado-canal');
  const arquivo = path.join(sabotado, 'electron', 'main.midia.js');
  fs.writeFileSync(arquivo, fs.readFileSync(arquivo, 'utf8').replace("ipcMain.on('get-stealth-preload-path'", "ipcMain.handle('virtual-cam:control', () => null);\n  ipcMain.on('get-stealth-preload-path'"));
  assert.match(violacoesDosCanais(canaisDoArranque(sabotado)).join('\n'), /virtual-cam:control/);
});

test('com o bundle de desenvolvimento (sem o corte) a barreira acusa o texto da câmera', () => {
  const sabotado = copiarPacote('sabotado-bundle');
  fs.copyFileSync(path.join(RAIZ_DO_APP, BUNDLE), path.join(sabotado, BUNDLE));
  const mensagens = violacoesDosArquivos(sabotado).join('\n');
  assert.match(mensagens, /index-Dun7lr2S\.js do pacote traz "virtualCam"/);
  assert.match(mensagens, /index-Dun7lr2S\.js do pacote traz "Sequestro de Câmera"/);
});

test('a barreira da tela recusa texto de câmera, entrada dela e erro novo', () => {
  const limpa = { texto: 'Criar vídeo', entradas: ['Criar vídeo'], erros: [] };
  assert.deepStrictEqual(violacoesDaTela({ computador: limpa }), []);
  assert.match(violacoesDaTela({ computador: { ...limpa, texto: 'Câmera Falsa' } }).join(), /Câmera Falsa/);
  assert.match(violacoesDaTela({ computador: { ...limpa, entradas: ['Controle do Celular'] } }).join(), /Controle do Celular/);
  assert.match(violacoesDaTela({ computador: { ...limpa, erros: ['canal ausente'] } }).join(), /deu erro: canal ausente/);
  assert.deepStrictEqual(violacoesDaTela({ ajustes: { ...limpa, erros: ['Minified React error #185; visit'] } }), []);
});

test('se uma âncora do corte não casar, o corte falha em vez de entregar saída parcial', () => {
  assert.strictEqual(aplicarCortes('um dois três', [{ de: 'dois ', para: '' }], 'a.js'), 'um três');
  assert.throws(() => aplicarCortes('um dois três', [{ de: 'quatro' }], 'a.js'), /não aparece exatamente uma vez/);
  assert.throws(() => aplicarCortes('um um', [{ de: 'um' }], 'a.js'), /não aparece exatamente uma vez/);
  assert.throws(() => aplicarCortes('abc def', [{ entre: ['abc', 'def'], tamanho: 99 }], 'a.js'), /não tem 99 caracteres/);
});

test('o corte do bundle recusa um bundle em que a âncora mudou e não reescreve o arquivo', () => {
  const alterado = path.join(pastaDeTrabalho, 'bundle-alterado.js');
  const texto = fs.readFileSync(path.join(RAIZ_DO_APP, BUNDLE), 'utf8').replace('virtualCam:{control:async', 'virtualCam:{controlx:async');
  fs.writeFileSync(alterado, texto);
  assert.throws(() => execFileSync('python3', ['-I', TABELA_DO_BUNDLE, alterado], { stdio: 'pipe' }));
  assert.strictEqual(fs.readFileSync(alterado, 'utf8'), texto);
});

test('a montagem falha e não deixa pacote pela metade quando uma âncora do corte não casa', () => {
  const origem = path.join(pastaDeTrabalho, 'app-alterado');
  fs.cpSync(RAIZ_DO_APP, origem, { recursive: true, filter: (arquivo) => path.basename(arquivo) !== 'node_modules' });
  const principal = path.join(origem, 'electron', 'main.js');
  fs.writeFileSync(principal, fs.readFileSync(principal, 'utf8').replace('subirOServidorRtmp', 'subirOServidorDeVideo'));
  const destino = path.join(pastaDeTrabalho, 'pacote-recusado');
  assert.throws(() => montarPacote({ destino, origem, versao: '9.9.9' }), /a release não sai/);
  assert.strictEqual(fs.existsSync(destino), false);
});
