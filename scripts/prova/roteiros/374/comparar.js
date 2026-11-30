'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const TEMPO_DO_ELETRON_EM_MS = 420000;

function pastaDeTrabalho(numero) {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${numero}-`));
  const pasta = path.join(base, `prova-${numero}`);
  fs.mkdirSync(pasta, { recursive: true });
  return { pasta, criada: !process.env.NOVA_LOTE_DADOS && base };
}

function rodar(programa, args, env = {}) {
  const ambiente = { ...process.env, ...env };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  if (env.ELECTRON_RUN_AS_NODE) ambiente.ELECTRON_RUN_AS_NODE = env.ELECTRON_RUN_AS_NODE;
  const feito = spawnSync(programa, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: TEMPO_DO_ELETRON_EM_MS, windowsHide: true, env: ambiente });
  if (feito.status !== 0) throw new Error(`${path.basename(programa)} saiu com ${feito.status}: ${String(feito.stderr || feito.error || '').slice(-1500)}\n${String(feito.stdout || '').slice(-1500)}`);
  return feito.stdout;
}

const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));

function verNoApp({ lado, raiz, pasta, sondas }) {
  const dados = path.join(pasta, `${lado}-dados`);
  const saida = path.join(pasta, `${lado}-saida`);
  const temporaria = path.join(dados, 'tmp');
  fs.mkdirSync(temporaria, { recursive: true });
  rodar(eletron(), [path.join(__dirname, 'condutor.js'), '--raiz', raiz, '--dados', dados, '--saida', saida, '--sondas', sondas, '--use-mock-keychain'], { TMPDIR: temporaria, TEMP: temporaria, TMP: temporaria });
  return JSON.parse(fs.readFileSync(path.join(saida, 'diario.json'), 'utf8'));
}

const semOsCampos = (valor, ...campos) => Object.fromEntries(Object.entries(valor).filter(([chave]) => !campos.includes(chave)));
const soNoSegundo = (primeiro, segundo) => segundo.filter((canal) => !primeiro.includes(canal));

function conferirIguais(nome, main, head) {
  assert.deepStrictEqual(head, main, `${nome}: a main e o head respondem diferente`);
  console.log(`igual | ${nome}: ${JSON.stringify(head)}`);
}

function conferirOCanalQueSaiu(main, head, { handle = [], on = [] }) {
  assert.deepStrictEqual(soNoSegundo(head.canais.handle, main.canais.handle), handle, 'canais handle que só a main registra');
  assert.deepStrictEqual(soNoSegundo(head.canais.on, main.canais.on), on, 'canais on que só a main registra');
  assert.deepStrictEqual(soNoSegundo(main.canais.handle, head.canais.handle), [], 'canais handle novos no head');
  assert.deepStrictEqual(soNoSegundo(main.canais.on, head.canais.on), [], 'canais on novos no head');
  console.log(`canais: só na main handle ${JSON.stringify(handle)} on ${JSON.stringify(on)}; nenhum canal novo no head; ${head.canais.handle.length} handle e ${head.canais.on.length} on no head`);
}

const NUMERO = 374;
const ARQUIVO_DO_SERVICO = path.join('app', 'electron', 'services', 'global-spoof-service.js');
const MARCA_DO_CHROME_DO_SPOOF = 'nova_webcam_hijack';
const PORTA_DA_MAIN = 9770;
const PORTA_DO_HEAD = 9780;
const TEMPO_DO_AQUECIMENTO = 30000;
const SONDAS = path.join(__dirname, 'sondas.js');
const SEM_HANDLER = /No handler registered for 'virtual-cam:spoof-registry'/;

function chromesDoSpoofJaAbertos() {
  if (process.platform === 'win32') {
    const filtro = `Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'chrome.exe' -and $_.CommandLine -like '*${MARCA_DO_CHROME_DO_SPOOF}*' } | ForEach-Object { $_.ProcessId }`;
    return rodar('powershell', ['-NoProfile', '-Command', filtro]).trim();
  }
  const { MAC_CAM_SPOOF_KILL_PATTERN } = require(path.join(raizDoHead, 'app', 'electron', 'services', 'paridade-utils'));
  const achados = spawnSync('pgrep', ['-f', '--', process.platform === 'darwin' ? MAC_CAM_SPOOF_KILL_PATTERN : MARCA_DO_CHROME_DO_SPOOF], { encoding: 'utf8' });
  return String(achados.stdout || '').trim();
}

function chromiumDaProva(pasta) {
  if (process.env.NOVA_PROVA_CHROMIUM) return process.env.NOVA_PROVA_CHROMIUM;
  const env = { PLAYWRIGHT_BROWSERS_PATH: path.join(pasta, 'navegadores') };
  rodar(process.execPath, [path.join(raizDoHead, 'app', 'node_modules', 'playwright-core', 'cli.js'), 'install', '--no-shell', 'chromium'], env);
  return rodar(process.execPath, ['-e', "process.stdout.write(require('playwright-core').chromium.executablePath())"], { ...env, NODE_PATH: path.join(raizDoHead, 'app', 'node_modules') });
}

function aquecerOChromium(chromium, pasta) {
  const semCaixaDeAreia = process.platform === 'linux' ? ['--no-sandbox'] : [];
  const aquecido = spawnSync(chromium, ['--headless=new', ...semCaixaDeAreia, '--no-first-run', '--disable-background-networking', `--user-data-dir=${path.join(pasta, 'aquecimento')}`, '--dump-dom', 'about:blank'], { stdio: 'ignore', timeout: TEMPO_DO_AQUECIMENTO, windowsHide: true });
  if (aquecido.error && aquecido.error.code !== 'ETIMEDOUT') throw new Error(`o Chromium não abriu: ${aquecido.error.message}`);
}

function verNoChrome({ lado, raiz, pasta, chromium, porta }) {
  const dados = path.join(pasta, `${lado}-chrome`);
  const saida = `${dados}.json`;
  fs.mkdirSync(path.join(dados, 'tmp'), { recursive: true });
  rodar(eletron(), [path.join(__dirname, 'chrome.js'), '--servico', path.join(raiz, ARQUIVO_DO_SERVICO), '--saida', saida, '--chromium', chromium, '--dados', dados, '--porta', String(porta), '--use-mock-keychain'], { TMPDIR: path.join(dados, 'tmp'), TEMP: path.join(dados, 'tmp'), TMP: path.join(dados, 'tmp') });
  return JSON.parse(fs.readFileSync(saida, 'utf8'));
}

const respostaDe = (diario, nome) => diario.sondas[nome];
const semPontuacao = (resposta) => ({ ok: resposta.ok.map((perfil) => semOsCampos(perfil, 'anonymityScore')) });

function conferirOApp(main, head) {
  for (const nome of ['detect', 'restore sem estar ativa', 'ação inventada', 'update-regional', 'update-transform']) conferirIguais(nome, respostaDe(main, nome), respostaDe(head, nome));
  conferirIguais('list-profiles sem a pontuação sorteada', semPontuacao(respostaDe(main, 'list-profiles')), semPontuacao(respostaDe(head, 'list-profiles')));
  const statusDaMain = respostaDe(main, 'status').ok;
  assert.strictEqual(statusDaMain.isInstallingDriver, false);
  assert.deepStrictEqual(respostaDe(head, 'status').ok, semOsCampos(statusDaMain, 'isInstallingDriver'));
  console.log(`status: o head devolve ${JSON.stringify(respostaDe(head, 'status').ok)}, igual ao da main sem isInstallingDriver`);
  assert.strictEqual(respostaDe(main, 'install-driver').ok.success, false);
  assert.deepStrictEqual(respostaDe(head, 'install-driver').ok, { error: 'Unsupported action: install-driver' });
  assert.strictEqual(respostaDe(main, 'spoof-registry').ok.success, true);
  assert.match(respostaDe(head, 'spoof-registry').erro, SEM_HANDLER);
  const chavesDaMain = respostaDe(main, 'chaves do virtualCam no preload').ok;
  assert.deepStrictEqual(respostaDe(head, 'chaves do virtualCam no preload').ok, chavesDaMain.filter((chave) => !['spoofRegistry', 'streamChunk'].includes(chave)));
  console.log(`preload virtualCam: main ${chavesDaMain.join(',')}; head ${respostaDe(head, 'chaves do virtualCam no preload').ok.join(',')}`);
  conferirOCanalQueSaiu(main, head, { handle: ['virtual-cam:spoof-registry'], on: ['virtual-cam:stream-chunk'] });
}

function conferirOChrome(lado, colhido) {
  assert.strictEqual(colhido.aberto, true, `${lado}: o spoof não abriu: ${colhido.erro}`);
  assert.strictEqual(colhido.vivoDepoisDeAbrir, true, `${lado}: o Chrome do spoof não ficou vivo`);
  assert.strictEqual(colhido.parou, true);
  assert.strictEqual(colhido.chromeMorreu, true, `${lado}: o Chrome do spoof continuou vivo depois do stopHijack`);
  assert.strictEqual(colhido.statusDepois.isActive, false);
  console.log(`Chrome ${lado}: aberto, vivo, e morto pelo stopHijack; status depois ${JSON.stringify(colhido.statusDepois)}`);
}

function compararOChrome(main, head) {
  conferirOChrome('main', main);
  conferirOChrome('head', head);
  assert.deepStrictEqual(head.statusAberto.chaves, main.statusAberto.chaves.filter((chave) => chave !== 'isInstallingDriver'));
  assert.deepStrictEqual({ ...head, statusAberto: semOsCampos(head.statusAberto, 'chaves'), statusDepois: semOsCampos(head.statusDepois, 'chaves') }, { ...main, statusAberto: semOsCampos(main.statusAberto, 'chaves'), statusDepois: semOsCampos(main.statusDepois, 'chaves') });
}

function principal() {
  const abertos = chromesDoSpoofJaAbertos();
  assert.strictEqual(abertos, '', `já há Chrome do CAM spoof aberto (${abertos}): a limpeza de órfãos do serviço o mataria`);
  const { pasta, criada } = pastaDeTrabalho(NUMERO);
  try {
    const main = verNoApp({ lado: 'main', raiz: raizDaMain, pasta, sondas: SONDAS });
    const head = verNoApp({ lado: 'head', raiz: raizDoHead, pasta, sondas: SONDAS });
    conferirOApp(main, head);
    const chromium = chromiumDaProva(pasta);
    aquecerOChromium(chromium, pasta);
    compararOChrome(verNoChrome({ lado: 'main', raiz: raizDaMain, pasta, chromium, porta: PORTA_DA_MAIN }), verNoChrome({ lado: 'head', raiz: raizDoHead, pasta, chromium, porta: PORTA_DO_HEAD }));
    console.log(`PASSOU: no app inteiro (main.js real, dados temporários) a main (${raizDaMain}) e o head (${raizDoHead}) respondem igual pela interface, menos o que a PR tira; e o stopHijack mata o Chrome do spoof nos dois (${chromium})`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
