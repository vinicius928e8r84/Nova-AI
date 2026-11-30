'use strict';

const assert = require('assert');
const { spawnSync, execFileSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const MODULO_NOVO = path.join('app', 'electron', 'services', 'android-identidade.js');
const PORTA_DA_PONTE_NA_PROVA = '18778';
const PORTAS_DO_SERVIDOR_ADB = [process.env.NOVA_PROVA_ADB_PORTA, '15037', '5037'].filter(Boolean);
const PRAZO_DO_APP_EM_MS = 840000;
const IMEI_ESCOLHIDO = '356938035643809';
const TACS_DA_SAMSUNG = ['35265210', '35386910', '35617210', '35913410', '35265211'];
const TACS_DA_XIAOMI = ['86875203', '86875204', '86875205', '86875206'];
const RASTROS_NO_APARELHO = ['/data/local/tmp/nova_magisk_module', '/data/local/tmp/nova_spoof.json'];

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const ehWindows = process.platform === 'win32';
const nomeDoAdb = ehWindows ? 'adb.exe' : 'adb';

function conferirAsDuasArvores() {
  if (fs.existsSync(path.join(raizDaMain, MODULO_NOVO))) throw new Error(`${raizDaMain} já tem o corte: não é a main de antes`);
  if (!fs.existsSync(path.join(raizDoHead, MODULO_NOVO))) throw new Error(`${raizDoHead} não tem o corte`);
}

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || os.tmpdir();
  return fs.mkdtempSync(path.join(base, 'prova-354-'));
}

function naPath(nome) {
  const pastas = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const nomes = ehWindows ? [`${nome}.exe`, `${nome}.cmd`] : [nome];
  return pastas.flatMap(pasta => nomes.map(arquivo => path.join(pasta, arquivo))).find(caminho => fs.existsSync(caminho));
}

async function acharOAdb(pasta) {
  const conhecido = process.env.NOVA_PROVA_ADB || naPath('adb');
  if (conhecido) return conhecido;
  const ferramentas = path.join(pasta, 'ferramentas');
  fs.mkdirSync(ferramentas, { recursive: true });
  const { installAdb } = require(path.join(raizDoHead, 'app', 'electron', 'services', 'android-tools.js'));
  return installAdb(ferramentas);
}

function portaResponde(porta) {
  return new Promise(resolver => {
    const socket = net.connect(porta, '127.0.0.1', () => {
      socket.destroy();
      resolver(true);
    });
    socket.on('error', () => resolver(false));
  });
}

async function usarOServidorAdb() {
  for (const porta of PORTAS_DO_SERVIDOR_ADB) {
    if (await portaResponde(Number(porta))) {
      process.env.ANDROID_ADB_SERVER_PORT = porta;
      return;
    }
  }
  throw new Error(`nenhum servidor adb em 127.0.0.1 (portas ${PORTAS_DO_SERVIDOR_ADB.join(', ')}): ligue o aparelho, ou o túnel até ele, antes da prova`);
}

const rodarAdb = (adb, argumentos) => execFileSync(adb, argumentos, { encoding: 'utf8', timeout: 60000, windowsHide: true });

function escolherOAparelho(adb) {
  const prontos = rodarAdb(adb, ['devices']).split(/\r?\n/).slice(1).map(linha => linha.trim().split(/\s+/)).filter(([, estado]) => estado === 'device').map(([serial]) => serial);
  const pedido = process.env.NOVA_PROVA_ANDROID;
  if (pedido && prontos.includes(pedido)) return pedido;
  if (!pedido && prontos.length === 1) return prontos[0];
  throw new Error(`esperava um Android pronto no adb (ou NOVA_PROVA_ANDROID), achei ${prontos.length}`);
}

function fotografarOAparelho(adb, aparelho) {
  const rastros = RASTROS_NO_APARELHO.map(caminho => `[ -e ${caminho} ] && echo ${caminho}`).join('; ');
  const leitura = `getprop ro.product.model; getprop ro.serialno; settings get secure android_id; settings get secure bluetooth_address; settings get secure wifi_ap_ssid; ${rastros}; true`;
  return rodarAdb(adb, ['-s', aparelho, 'shell', leitura]).split(/\r?\n/).map(linha => linha.trim()).filter(Boolean);
}

function colocarOAdbNosDados(adb, dados) {
  const destino = path.join(dados, 'physical_mobile', 'platform-tools');
  fs.mkdirSync(destino, { recursive: true });
  const pasta = path.dirname(adb);
  if (path.basename(pasta) === 'platform-tools') fs.cpSync(pasta, destino, { recursive: true });
  else fs.copyFileSync(adb, path.join(destino, nomeDoAdb));
  return path.join(destino, nomeDoAdb);
}

function ambienteDoApp(contexto, dados, saida) {
  colocarOAdbNosDados(contexto.adb, dados);
  const env = { ...process.env, NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: dados, NOVA_IOS_PORT: PORTA_DA_PONTE_NA_PROVA, NOVA_PROVA_354_SAIDA: saida, NOVA_PROVA_354_APARELHO: contexto.aparelho };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

const PACOTE_DO_ELETRON = path.join(raizDoHead, 'app', 'node_modules', 'electron');

const comoOSistemaVe = (caminho, marca) => [[fs.realpathSync(caminho), marca], [caminho, marca]];

function trocarOsCaminhos(valor, trocas) {
  if (typeof valor === 'string') return trocas.reduce((texto, [de, para]) => texto.split(de).join(para), valor);
  if (Array.isArray(valor)) return valor.map(item => trocarOsCaminhos(item, trocas));
  if (valor === null || typeof valor !== 'object') return valor;
  return Object.fromEntries(Object.entries(valor).map(([chave, item]) => [chave, trocarOsCaminhos(item, trocas)]));
}

const INSTANTE_DO_MODULO = [[/^version=v\d{13}$/m, 'version=v<instante>'], [/^versionCode=\d{13}$/m, 'versionCode=<instante>']];

function semOInstante(aplicado) {
  const textos = aplicado.arquivos.modulo;
  const moduleProp = textos['module.prop'];
  if (moduleProp === null) return aplicado;
  const semInstante = INSTANTE_DO_MODULO.reduce((texto, [padrao, marca]) => texto.replace(padrao, marca), moduleProp);
  return { ...aplicado, arquivos: { ...aplicado.arquivos, modulo: { ...textos, 'module.prop': semInstante } } };
}

function normalizar(resultado) {
  const perfis = { ...resultado.perfis };
  for (const nome of ['samsung', 'googleComImei', 'aleatorioXiaomi']) perfis[nome] = semOInstante(perfis[nome]);
  return { ...resultado, perfis };
}

function rodarOApp(contexto, raiz, dados, saida) {
  const eletron = require(PACOTE_DO_ELETRON);
  const args = ['--require', path.join(__dirname, 'condutor.js'), '.', '--use-mock-keychain'];
  return spawnSync(eletron, args, { cwd: path.join(raiz, 'app'), env: ambienteDoApp(contexto, dados, saida), encoding: 'utf8', timeout: PRAZO_DO_APP_EM_MS });
}

function abrirOApp(contexto, nome, raiz) {
  const dados = path.join(contexto.pasta, nome);
  const saida = path.join(contexto.pasta, `${nome}.json`);
  fs.mkdirSync(dados, { recursive: true });
  const feito = rodarOApp(contexto, raiz, dados, saida);
  if (!fs.existsSync(saida)) throw new Error(`o app da ${nome} saiu com ${feito.status} sem terminar a prova: ${String(feito.stderr || feito.error || '').slice(-2000)}`);
  const trocas = [...comoOSistemaVe(PACOTE_DO_ELETRON, '<eletron>'), ...comoOSistemaVe(dados, '<dados>'), ...comoOSistemaVe(raiz, '<raiz>'), ...comoOSistemaVe(contexto.pasta, '<pasta>'), [contexto.aparelho, '<aparelho>']].sort(([um], [outro]) => outro.length - um.length);
  return normalizar(trocarOsCaminhos(JSON.parse(fs.readFileSync(saida, 'utf8')), trocas));
}

const ehObjeto = valor => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: main e head diferem (${String(JSON.stringify(main)).length} e ${String(JSON.stringify(head)).length} caracteres)`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap(chave => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

function imeiValido(imei) {
  const digitos = [...imei].map(Number);
  const soma = digitos.reduce((total, digito, posicao) => {
    const dobrado = posicao % 2 === 1 ? digito * 2 : digito;
    return total + (dobrado > 9 ? dobrado - 9 : dobrado);
  }, 0);
  return /^\d{15}$/.test(imei) && soma % 10 === 0;
}

function conferirOsErros(erros) {
  const marcas = erros.modelos.resposta.brands;
  assert.strictEqual(erros.modelos.resposta.success, true);
  assert.deepStrictEqual(Object.keys(marcas), ['Samsung', 'Google', 'OnePlus', 'Xiaomi', 'Vivo', 'Realme', 'Infinix', 'OPPO', 'Motorola']);
  assert.deepStrictEqual(marcas.Samsung[0], { model: 'SM-S928B', name: 'Galaxy S24 Ultra' });
  assert.deepStrictEqual(erros.marcaInexistente, { resposta: { success: false, error: 'Brand "Nokia" not found.' } });
  assert.deepStrictEqual(erros.modeloInexistente, { resposta: { success: false, error: 'Model "nao-existe" not found.' } });
  assert.deepStrictEqual(erros.semArquivosDepoisDosErros, { modulo: { 'module.prop': null, 'system.prop': null, 'service.sh': null }, novaSpoofJson: null });
}

function conferirUmPerfil(aplicado, nome, tacs) {
  const { applied } = aplicado.resposta;
  assert.strictEqual(aplicado.resposta.success, true);
  assert.strictEqual(applied.model, nome);
  assert.ok(imeiValido(applied.imei), `IMEI inválido: ${applied.imei.length} dígitos`);
  assert.ok(tacs.some(tac => applied.imei.startsWith(tac)), 'o IMEI não começa por um TAC do fabricante');
  const { modulo, novaSpoofJson } = aplicado.arquivos;
  assert.match(modulo['module.prop'], /^id=nova_spoof\nname=Nova Identity Spoof\nversion=v<instante>\nversionCode=<instante>\nauthor=Nova\n/);
  assert.ok(modulo['system.prop'].includes(`\nril.imei=${applied.imei}\n`), 'o system.prop não leva o IMEI');
  assert.ok(modulo['service.sh'].startsWith('#!/system/bin/sh\n# Nova Identity Spoof'), 'o service.sh não começa pelo cabeçalho');
  assert.ok(modulo['service.sh'].includes(`resetprop $p ${applied.imei} 2>/dev/null`), 'o service.sh não leva o IMEI');
  assert.strictEqual(JSON.parse(novaSpoofJson).imei, applied.imei);
}

function conferirOsPerfis(perfis) {
  assert.strictEqual(perfis.conferirAntes.resposta.total, 12);
  conferirUmPerfil(perfis.samsung, 'Galaxy S24 Ultra', TACS_DA_SAMSUNG);
  conferirUmPerfil(perfis.googleComImei, 'Pixel 9 Pro', [IMEI_ESCOLHIDO]);
  assert.strictEqual(perfis.googleComImei.resposta.applied.imei, IMEI_ESCOLHIDO);
  conferirUmPerfil(perfis.aleatorioXiaomi, perfis.aleatorioXiaomi.resposta.generated.name, TACS_DA_XIAOMI);
  assert.strictEqual(perfis.aleatorioXiaomi.resposta.generated.brand, 'Xiaomi');
  const modelo = perfis.conferirDepoisDaSamsung.resposta.results[0];
  assert.deepStrictEqual([modelo.field, modelo.expected, modelo.ok], ['Model', 'SM-S928B', false]);
}

function resumir(head) {
  const { erros, perfis } = head;
  const marcas = erros.modelos.resposta.brands;
  const modelos = Object.values(marcas).reduce((soma, lista) => soma + lista.length, 0);
  const conferencia = nome => `${perfis[nome].resposta.passCount} de ${perfis[nome].resposta.total}`;
  return [
    `plataforma ${head.plataforma}; ${head.log.length} linhas de log [Spoofer] iguais, com a saída de cada uma (stdout ou stderr)`,
    `spoofer:get-models: ${Object.keys(marcas).length} marcas e ${modelos} modelos; marca e modelo que não existem: ${erros.marcaInexistente.resposta.error} | ${erros.modeloInexistente.resposta.error}`,
    `spoofer:apply-profile com sorteio de semente fixa (Samsung, Google com IMEI escolhido) e spoofer:generate-random (Xiaomi, ${perfis.aleatorioXiaomi.resposta.generated.name}): resposta, module.prop, system.prop, service.sh e nova_spoof.json iguais, IMEI com dígito verificador certo e TAC do fabricante`,
    `spoofer:verify-profile no Android de verdade, só leitura: ${conferencia('conferirAntes')} antes, ${conferencia('conferirDepoisDaSamsung')} depois da Samsung e ${conferencia('conferirDepoisDoAleatorio')} depois do aleatório, iguais na main e no head; o aparelho não mudou`,
  ];
}

async function prepararOContexto(pasta) {
  await usarOServidorAdb();
  const adb = await acharOAdb(pasta);
  const aparelho = escolherOAparelho(adb);
  const inicial = fotografarOAparelho(adb, aparelho);
  const sobra = RASTROS_NO_APARELHO.filter(caminho => inicial.includes(caminho));
  if (sobra.length) throw new Error(`o aparelho já tem ${sobra.join(', ')}: a prova não segue sobre rastro que não criou`);
  return { pasta, adb, aparelho, inicial };
}

async function principal() {
  conferirAsDuasArvores();
  const pasta = pastaDeTrabalho();
  try {
    const contexto = await prepararOContexto(pasta);
    const main = abrirOApp(contexto, 'main', raizDaMain);
    const head = abrirOApp(contexto, 'head', raizDoHead);
    assert.ok(JSON.stringify(fotografarOAparelho(contexto.adb, contexto.aparelho)) === JSON.stringify(contexto.inicial), 'o aparelho não ficou como estava');
    const diferencas = diferencasEntre(main, head);
    if (diferencas.length) throw new Error(`a main e o head diferem:\n${diferencas.join('\n')}`);
    conferirOsErros(head.erros);
    conferirOsPerfis(head.perfis);
    for (const linha of resumir(head)) console.log(linha);
    console.log('IGUAIS: main e head');
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

principal().catch(erro => {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exitCode = 1;
});
