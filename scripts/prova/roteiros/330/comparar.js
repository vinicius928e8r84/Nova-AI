'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ARQUIVO_DO_SERVICO = path.join('app', 'electron', 'services', 'global-spoof-service.js');
const CARGA_DO_MODULO_NOVO = "require('./global-spoof-cdp')";
const MEMORIA_LIVRE_MINIMA = 1024 * 1024 * 1024;
const MARCA_DO_CHROME_DO_SPOOF = 'nova_webcam_hijack';
const TEMPO_DO_AQUECIMENTO = 30000;

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));

function conferirAsDuasArvores() {
  const daMain = fs.readFileSync(path.join(raizDaMain, ARQUIVO_DO_SERVICO), 'utf8');
  const doHead = fs.readFileSync(path.join(raizDoHead, ARQUIVO_DO_SERVICO), 'utf8');
  if (daMain.includes(CARGA_DO_MODULO_NOVO)) throw new Error(`${raizDaMain} já tem o corte: não é a main de antes`);
  if (!doHead.includes(CARGA_DO_MODULO_NOVO)) throw new Error(`${raizDoHead} não tem o corte`);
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
  if (process.platform === 'win32' && os.freemem() < MEMORIA_LIVRE_MINIMA) throw new Error(`memória livre abaixo de 1 GB (${Math.round(os.freemem() / 1048576)} MB)`);
}

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-330-'));
  const pasta = path.join(base, 'prova-330');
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

function ffmpegDaProva() {
  const toolPaths = require(path.join(raizDoHead, 'app', 'electron', 'services', 'tool-paths'));
  return toolPaths.ffmpeg() || 'ffmpeg';
}

function clipeDaProva(pasta) {
  const clipe = path.join(pasta, 'clipe.webm');
  const quadro = 'color=c=0x2050c0:s=640x480:r=30,drawbox=x=0:y=0:w=320:h=480:color=0xe03020:t=fill';
  rodar(ffmpegDaProva(), ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', quadro, '-t', '1', '-c:v', 'libvpx', '-b:v', '1M', clipe]);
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

const semAlvosDeFundo = resultado => Object.fromEntries(Object.entries(resultado).map(([nome, { alvosDeFundo, ...cena }]) => [nome, cena]));

const ehObjeto = valor => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: main ${JSON.stringify(main)}, head ${JSON.stringify(head)}`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap(chave => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

function conferirOQueAPaginaViu(resultado) {
  const desktop = resultado['computador sem perfil do farm'];
  const celular = resultado['celular do farm com e-mail na página'];
  const proxy = resultado['proxy com usuário e senha'];
  for (const [nome, cena] of [['computador', desktop], ['celular', celular]]) {
    const pagina = cena.relatos.pagina;
    assert.ok(cena.retorno.success, `${nome}: startHijack falhou`);
    assert.ok(pagina, `${nome}: a página não respondeu`);
    assert.strictEqual(pagina.disfarce, true, `${nome}: disfarce na página`);
    assert.strictEqual(pagina.fuso.intl, 'Europe/Lisbon', `${nome}: fuso`);
    assert.ok(pagina.camera.largura > 0 && pagina.camera.coresDistintas > 1, `${nome}: a câmera falsa não trouxe quadro`);
    assert.strictEqual(cena.parada.chromeMorreu, true, `${nome}: o Chrome não morreu no stopHijack`);
    assert.strictEqual(cena.parada.y4mApagado, true, `${nome}: o Y4M ficou`);
  }
  assert.strictEqual(desktop.relatos.pagina.uaData.platform, 'Win32', 'computador: plataforma do user agent pelo CDP');
  assert.strictEqual(celular.relatos.pagina.uaData.platform, 'Linux armv8l', 'celular: plataforma do user agent pelo CDP');
  assert.strictEqual(celular.relatos.pagina.uaData.mobile, true, 'celular: user agent de celular pelo CDP');
  assert.strictEqual(celular.relatos.pagina.tela.toqueGrosso, true, 'celular: toque pelo CDP');
  assert.ok(proxy.retorno.success, 'proxy: startHijack falhou');
  assert.strictEqual(proxy.parada.chromeMorreu, true, 'proxy: o Chrome não morreu no stopHijack');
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
    for (const [nome, cena] of Object.entries(head)) {
      console.log(`${nome}: página ${JSON.stringify(cena.relatos && cena.relatos.pagina)}`);
      console.log(`${nome}: sessões ${cena.sessoesComAPagina} -> ${cena.sessoesDepoisDeTirarOQuadro}, e-mail ${JSON.stringify(cena.emailNoArquivo)}, proxy ${JSON.stringify(cena.pedidosAoProxy)}, parada ${JSON.stringify(cena.parada)}`);
      console.log(`${nome}: CDP ${Object.entries(cena.cdp || {}).map(([sessao, chamadas]) => `${sessao}=${chamadas.length}`).join(' ')}; alvos de fundo, fora da comparação: ${Object.keys(cena.alvosDeFundo || {}).join(' ') || 'nenhum'}`);
    }
    const diferencas = diferencasEntre(semAlvosDeFundo(main), semAlvosDeFundo(head));
    if (diferencas.length) throw new Error(`a main e o head diferem:\n${diferencas.join('\n')}`);
    conferirOQueAPaginaViu(head);
    console.log(`IGUAIS: main (${raizDaMain}) e head (${raizDoHead}), ${Object.keys(head).length} cenas, chromium ${recursos.chromium}`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
