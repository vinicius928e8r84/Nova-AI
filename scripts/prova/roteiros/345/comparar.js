'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ARQUIVO_DO_SERVICO = path.join('app', 'electron', 'services', 'global-spoof-service.js');
const ARQUIVO_DO_CDP = path.join('app', 'electron', 'services', 'global-spoof-cdp.js');
const MARCA_DO_CONSERTO = 'handleAuthRequests: true';
const MARCA_DO_CHROME_DO_SPOOF = 'nova_webcam_hijack';
const TEMPO_DO_AQUECIMENTO = 30000;
const CENAS_IGUAIS_NOS_DOIS = ['proxy sem senha', 'sem proxy'];

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));

function conferirAsDuasArvores() {
  const temOConserto = raiz => fs.readFileSync(path.join(raiz, ARQUIVO_DO_CDP), 'utf8').includes(MARCA_DO_CONSERTO);
  if (temOConserto(raizDaMain)) throw new Error(`${raizDaMain} já tem o conserto: não é a main de antes`);
  if (!temOConserto(raizDoHead)) throw new Error(`${raizDoHead} não tem o conserto`);
}

function rodar(programa, args, opcoes) {
  const feito = spawnSync(programa, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600000, windowsHide: true, ...opcoes });
  if (feito.status !== 0) throw new Error(`${path.basename(programa)} ${args.slice(0, 2).join(' ')} saiu com ${feito.status}: ${String(feito.stderr || feito.error || '').slice(-1500)}\n${String(feito.stdout || '').slice(-1500)}`);
  return feito.stdout;
}

function chromesDoSpoofJaAbertos() {
  if (process.platform === 'win32') {
    const filtro = `Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'chrome.exe' -and $_.CommandLine -like '*${MARCA_DO_CHROME_DO_SPOOF}*' } | ForEach-Object { $_.ProcessId }`;
    return rodar('powershell', ['-NoProfile', '-Command', filtro]).trim();
  }
  const { MAC_CAM_SPOOF_KILL_PATTERN } = require(path.join(raizDoHead, 'app', 'electron', 'services', 'paridade-utils'));
  const achados = spawnSync('pgrep', ['-f', '--', process.platform === 'darwin' ? MAC_CAM_SPOOF_KILL_PATTERN : MARCA_DO_CHROME_DO_SPOOF], { encoding: 'utf8' });
  return String(achados.stdout || '').trim();
}

function conferirAMaquina() {
  const abertos = chromesDoSpoofJaAbertos();
  if (abertos) throw new Error(`já há Chrome do CAM spoof aberto (${abertos.split(/\s+/).join(', ')}): a limpeza de órfãos do serviço o mataria`);
}

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-345-'));
  const pasta = path.join(base, 'prova-345');
  fs.mkdirSync(pasta, { recursive: true });
  return { pasta, criada: !process.env.NOVA_LOTE_DADOS && base };
}

function chromiumDaProva(pasta) {
  if (process.env.NOVA_PROVA_CHROMIUM) return process.env.NOVA_PROVA_CHROMIUM;
  const navegadores = path.join(pasta, 'navegadores');
  const cli = path.join(raizDoHead, 'app', 'node_modules', 'playwright-core', 'cli.js');
  const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: navegadores };
  rodar(process.execPath, [cli, 'install', '--no-shell', 'chromium'], { env });
  const descobrir = "process.stdout.write(require('playwright-core').chromium.executablePath())";
  return rodar(process.execPath, ['-e', descobrir], { env, cwd: path.join(raizDoHead, 'app') });
}

function aquecerOChromium(chromium, pasta) {
  const semCaixaDeAreia = process.platform === 'linux' ? ['--no-sandbox'] : [];
  const aquecido = spawnSync(chromium, ['--headless=new', ...semCaixaDeAreia, '--no-first-run', '--use-mock-keychain', '--disable-background-networking', `--user-data-dir=${path.join(pasta, 'aquecimento')}`, '--dump-dom', 'about:blank'], { stdio: 'ignore', timeout: TEMPO_DO_AQUECIMENTO, windowsHide: true });
  if (aquecido.error && aquecido.error.code !== 'ETIMEDOUT') throw new Error(`o Chromium não abriu: ${aquecido.error.message}`);
}

function clipeDaProva(pasta) {
  const toolPaths = require(path.join(raizDoHead, 'app', 'electron', 'services', 'tool-paths'));
  const clipe = path.join(pasta, 'clipe.webm');
  rodar(toolPaths.ffmpeg() || 'ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x2050c0:s=640x480:r=30', '-t', '1', '-c:v', 'libvpx', '-b:v', '1M', clipe]);
  return clipe;
}

function ambienteDoLado(dados) {
  const temporaria = path.join(dados, 'tmp');
  fs.mkdirSync(temporaria, { recursive: true });
  const env = { ...process.env, TMPDIR: temporaria, TEMP: temporaria, TMP: temporaria };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

function verNaArvore(nome, raiz, pasta, recursos) {
  const eletron = require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));
  const dados = path.join(pasta, nome);
  const saida = path.join(pasta, `${nome}.json`);
  fs.mkdirSync(dados, { recursive: true });
  const args = [path.join(__dirname, 'condutor.js'), '--servico', path.join(raiz, ARQUIVO_DO_SERVICO), '--saida', saida, '--chromium', recursos.chromium, '--dados', dados, '--clipe', recursos.clipe, '--use-mock-keychain'];
  rodar(eletron, args, { env: ambienteDoLado(dados) });
  return JSON.parse(fs.readFileSync(saida, 'utf8'));
}

const pedidosA = (cena, caminho) => cena.pedidos.filter(pedido => pedido.caminho === caminho);

function conferirAMain(main) {
  const cena = main['proxy com usuário e senha'];
  assert.ok(cena.retorno.success, 'main: startHijack falhou');
  assert.ok(pedidosA(cena, '/pagina').length > 0, 'main: o proxy não recebeu o pedido da página');
  assert.ok(cena.pedidos.every(pedido => pedido.credencialAoProxy === 'nenhuma' && pedido.resposta === 407), 'main: esperava todos os pedidos sem credencial e com 407');
  assert.notStrictEqual(cena.titulo, 'carregou', 'main: a página carregou sem a credencial');
}

function conferirOHead(head) {
  const cena = head['proxy com usuário e senha'];
  assert.ok(cena.retorno.success, 'head: startHijack falhou');
  assert.ok(pedidosA(cena, '/pagina').some(pedido => pedido.credencialAoProxy === 'a do perfil' && pedido.resposta === 'do site'), 'head: o proxy não recebeu a credencial do perfil no pedido da página');
  assert.ok(pedidosA(cena, '/carregou').some(pedido => pedido.credencialAoProxy === 'a do perfil'), 'head: a página não rodou o script pelo proxy');
  assert.strictEqual(cena.titulo, 'carregou', 'head: a aba não mostra a página');
  const restrita = head['site que pede senha, pelo proxy com senha'];
  assert.ok(pedidosA(restrita, '/restrita').some(pedido => pedido.credencialAoProxy === 'a do perfil'), 'head: o pedido ao site que pede senha não passou pelo proxy');
  assert.ok(restrita.pedidos.every(pedido => pedido.credencialAoSite === 'nenhuma'), 'head: o site que pede senha recebeu a credencial do proxy');
}

function conferirAsCenasSemSenha(main, head) {
  for (const nome of CENAS_IGUAIS_NOS_DOIS) {
    assert.deepStrictEqual(head[nome], main[nome], `${nome}: a main e o head diferem`);
    assert.strictEqual(head[nome].titulo, 'carregou', `${nome}: a página não carregou`);
    assert.deepStrictEqual(head[nome].cdp.fetchEnable, [], `${nome}: o Fetch foi ligado sem senha no perfil`);
  }
}

function mostrar(nome, resultado) {
  for (const [cena, dados] of Object.entries(resultado)) {
    console.log(`${nome} | ${cena}: título ${JSON.stringify(dados.titulo)}, Fetch.enable ${JSON.stringify(dados.cdp && dados.cdp.fetchEnable)}, Chrome encerrado ${dados.chromeMorreu}`);
    for (const pedido of dados.pedidos || []) console.log(`${nome} | ${cena}:   ${JSON.stringify(pedido)}`);
  }
}

function principal() {
  conferirAsDuasArvores();
  conferirAMaquina();
  const { pasta, criada } = pastaDeTrabalho();
  try {
    const recursos = { chromium: chromiumDaProva(pasta), clipe: clipeDaProva(pasta) };
    aquecerOChromium(recursos.chromium, pasta);
    const main = verNaArvore('main', raizDaMain, pasta, recursos);
    const head = verNaArvore('head', raizDoHead, pasta, recursos);
    mostrar('main', main);
    mostrar('head', head);
    conferirAMain(main);
    conferirOHead(head);
    conferirAsCenasSemSenha(main, head);
    console.log(`PASSOU: main (${raizDaMain}) sem credencial no proxy; head (${raizDoHead}) com a credencial e a página carregada; sem senha e sem proxy iguais; chromium ${recursos.chromium}`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
