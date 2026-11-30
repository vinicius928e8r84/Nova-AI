'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MODULO_NOVO = path.join('app', 'electron', 'main.celular.js');
const PORTA_DA_PONTE_NA_PROVA = '18778';
const PRAZO_DO_APP_EM_MS = 240000;
const RECUSA_DA_JANELA = { success: false, error: 'Janela do Nova indisponível.' };
const SEM_IPHONE = { success: false, error: 'Selecione um iPhone conectado.' };
const CANAIS_DO_CELULAR = [
  'physical-mobile:get-status', 'physical-mobile:start-stream', 'physical-mobile:iphone-prepare', 'physical-mobile:ios-console-open',
  'physical-mobile:ios-console-url', 'physical-mobile:scan-wifi-devices', 'physical-mobile:trigger-lsposed-broadcast',
  'iphone:proxy:set', 'spoofer:apply-ios-model', 'spoofer:apply-profile', 'spoofer:verify-profile',
  'live-cam-bridge:select-spoof-video', 'enable-physical-cameras',
];

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));

function conferirAsDuasArvores() {
  if (fs.existsSync(path.join(raizDaMain, MODULO_NOVO))) throw new Error(`${raizDaMain} já tem o corte: não é a main de antes`);
  if (!fs.existsSync(path.join(raizDoHead, MODULO_NOVO))) throw new Error(`${raizDoHead} não tem o corte`);
}

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || os.tmpdir();
  return fs.mkdtempSync(path.join(base, 'prova-335-'));
}

function ambienteDoApp(dados, saida) {
  const env = { ...process.env, NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: dados, NOVA_PROVA_335_SAIDA: saida, NOVA_IOS_PORT: PORTA_DA_PONTE_NA_PROVA };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

const PACOTE_DO_ELETRON = path.join(raizDoHead, 'app', 'node_modules', 'electron');

const comoOSistemaVe = (caminho, marca) => [[fs.realpathSync(caminho), marca], [caminho, marca]];

function abrirOApp(nome, raiz, pasta) {
  const eletron = require(PACOTE_DO_ELETRON);
  const dados = path.join(pasta, nome);
  const saida = path.join(pasta, `${nome}.json`);
  fs.mkdirSync(dados, { recursive: true });
  const args = ['--require', path.join(__dirname, 'condutor.js'), '.', '--use-mock-keychain'];
  const feito = spawnSync(eletron, args, { cwd: path.join(raiz, 'app'), env: ambienteDoApp(dados, saida), encoding: 'utf8', timeout: PRAZO_DO_APP_EM_MS });
  if (!fs.existsSync(saida)) throw new Error(`o app da ${nome} saiu com ${feito.status} sem responder aos canais: ${String(feito.stderr || feito.error || '').slice(-2000)}`);
  const trocas = [...comoOSistemaVe(PACOTE_DO_ELETRON, '<eletron>'), ...comoOSistemaVe(dados, '<dados>'), ...comoOSistemaVe(raiz, '<raiz>')];
  return trocarOsCaminhos(JSON.parse(fs.readFileSync(saida, 'utf8')), trocas);
}

function trocarOsCaminhos(valor, trocas) {
  if (typeof valor === 'string') return trocas.reduce((texto, [de, para]) => texto.split(de).join(para), valor);
  if (Array.isArray(valor)) return valor.map(item => trocarOsCaminhos(item, trocas));
  if (valor === null || typeof valor !== 'object') return valor;
  return Object.fromEntries(Object.entries(valor).map(([chave, item]) => [chave, trocarOsCaminhos(item, trocas)]));
}

const ehObjeto = valor => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: main ${JSON.stringify(main)}, head ${JSON.stringify(head)}`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap(chave => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

function conferirOHead(head) {
  const { canais } = head;
  for (const canal of CANAIS_DO_CELULAR) assert.ok(head.registrados.includes(`handle ${canal}`), `o head não registrou ${canal}`);
  assert.ok(head.registrados.includes('on physical-mobile:push-live-frame'), 'o head não registrou push-live-frame');
  assert.deepStrictEqual(canais.abrirOControle, { resposta: { success: true } });
  assert.deepStrictEqual(canais.abrirOControleSemAparelho, { resposta: SEM_IPHONE });
  assert.deepStrictEqual(canais.abrirOControleDeFora, { resposta: RECUSA_DA_JANELA });
  assert.deepStrictEqual(canais.prepararDeFora, { resposta: RECUSA_DA_JANELA });
  assert.match(String(canais.transmissaoSemPedido.rejeitou), /^TypeError/);
  assert.ok(Array.isArray(canais.estado.resposta?.devices), 'get-status sem a lista de aparelhos');
}

function resumoDoAparelho(aparelho) {
  const tipo = String(aparelho.id).startsWith('ios-') ? 'iPhone' : 'Android';
  return `${tipo} (campos: ${Object.keys(aparelho).sort().join(', ')})`;
}

const resumoDaPonte = ponte => `active ${ponte.active}, port ${ponte.port}, ${ponte.availableIps.length} endereço(s) da máquina, campos: ${Object.keys(ponte).sort().join(', ')}`;

function resumir(head) {
  const { canais } = head;
  const aparelhos = canais.estado.resposta.devices.map(resumoDoAparelho);
  return [
    `plataforma ${head.plataforma}; ${head.registrados.length} registros de canal, na mesma ordem nos dois`,
    `get-status: needsSetup ${canais.estado.resposta.needsSetup}; ${aparelhos.length} aparelho(s): ${aparelhos.join('; ') || 'nenhum'}`,
    `scan-wifi-devices: ${JSON.stringify(canais.buscaNoWifi.resposta ?? canais.buscaNoWifi)}`.replace(/"devices":\[[^\]]*\]/, '"devices":[…]'),
    `ios-console-url: ${JSON.stringify(canais.enderecoDoControle)}; página: ${JSON.stringify(canais.paginaDoControle)}`,
    `ios-console-open: da janela ${JSON.stringify(canais.abrirOControle)}, de fora ${JSON.stringify(canais.abrirOControleDeFora)}`,
    `enable-physical-cameras: ${JSON.stringify(canais.camerasFisicas)}; pedidos ao sistema ${JSON.stringify(head.pedidosAoSistema)}`,
    `live-cam-bridge:get-status: ${resumoDaPonte(canais.ponteDeCamera.resposta)}`,
    `spoofer:get-ios-models ${JSON.stringify(canais.modelosDeIphone).length} bytes, spoofer:get-models ${JSON.stringify(canais.modelosDeAndroid).length} bytes`,
  ];
}

function principal() {
  conferirAsDuasArvores();
  const pasta = pastaDeTrabalho();
  try {
    const main = abrirOApp('main', raizDaMain, pasta);
    const head = abrirOApp('head', raizDoHead, pasta);
    const diferencas = diferencasEntre(main, head);
    if (diferencas.length) throw new Error(`a main e o head diferem:\n${diferencas.join('\n')}`);
    conferirOHead(head);
    for (const linha of resumir(head)) console.log(linha);
    console.log(`IGUAIS: main (${raizDaMain}) e head (${raizDoHead})`);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

principal();
