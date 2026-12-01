'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ARQUIVO_DO_SERVICO = path.join('app', 'electron', 'services', 'global-spoof-service.js');
const MARCA_DO_CHROME_DO_SPOOF = 'nova_webcam_hijack';
const TEMPO_DO_AQUECIMENTO = 30000;
const PORTA_DA_MAIN = 9770;
const PORTA_DO_HEAD = 9780;
const LIMITE_DO_VERMELHO = 200;
const LIMITE_DO_RESTO = 40;
const TEXTO_DO_ID = /\b[0-9a-f]{64}\b|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const CENA_DO_PROXY_COM_SENHA = 'proxy com usuário e senha';
const CENA_DO_SITE_QUE_PEDE_SENHA = 'site que pede senha, pelo proxy com senha';

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));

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

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-351-'));
  const pasta = path.join(base, 'prova-351');
  fs.mkdirSync(pasta, { recursive: true });
  return { pasta, criada: !process.env.NOVA_LOTE_DADOS && base };
}

function chromiumDaProva(pasta) {
  if (process.env.NOVA_PROVA_CHROMIUM) return process.env.NOVA_PROVA_CHROMIUM;
  const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: path.join(pasta, 'navegadores') };
  rodar(process.execPath, [path.join(raizDoHead, 'app', 'node_modules', 'playwright-core', 'cli.js'), 'install', '--no-shell', 'chromium'], { env });
  return rodar(process.execPath, ['-e', "process.stdout.write(require('playwright-core').chromium.executablePath())"], { env, cwd: path.join(raizDoHead, 'app') });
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

function rodarNoElectron(condutor, dados, args) {
  const eletron = process.env.NOVA_PROVA_ELECTRON || require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));
  const temporaria = path.join(dados, 'tmp');
  fs.mkdirSync(temporaria, { recursive: true });
  const env = { ...process.env, TMPDIR: temporaria, TEMP: temporaria, TMP: temporaria };
  delete env.ELECTRON_RUN_AS_NODE;
  rodar(eletron, [condutor, ...args, '--use-mock-keychain'], { env });
}

function verNaArvore(nome, raiz, contexto) {
  const resultado = {};
  for (const [parte, condutor, extras] of [['camera', path.join(__dirname, 'condutor.js'), ['--porta', String(nome === 'main' ? PORTA_DA_MAIN : PORTA_DO_HEAD), '--head', raizDoHead]], ['proxy', path.join(raizDoHead, 'scripts', 'prova', 'roteiros', '345', 'condutor.js'), ['--clipe', contexto.clipe]]]) {
    const dados = path.join(contexto.pasta, `${nome}-${parte}`);
    const saida = `${dados}.json`;
    fs.mkdirSync(dados, { recursive: true });
    rodarNoElectron(condutor, dados, ['--servico', path.join(raiz, ARQUIVO_DO_SERVICO), '--saida', saida, '--chromium', contexto.chromium, '--dados', dados, ...extras]);
    resultado[parte] = JSON.parse(fs.readFileSync(saida, 'utf8'));
  }
  return resultado;
}

const semIds = (valor) => JSON.parse(JSON.stringify(valor).replace(TEXTO_DO_ID, 'ID'));
const eObjeto = (valor) => Boolean(valor) && typeof valor === 'object';

function diferencas(caminho, antes, depois) {
  if (JSON.stringify(antes) === JSON.stringify(depois)) return [];
  if (!(eObjeto(antes) && eObjeto(depois))) return [{ caminho, antes, depois }];
  const chaves = new Set([...Object.keys(antes), ...Object.keys(depois)]);
  return [...chaves].flatMap((chave) => diferencas(`${caminho}.${chave}`, antes[chave], depois[chave]));
}

const eVermelho = ([vermelho, verde, azul]) => vermelho >= LIMITE_DO_VERMELHO && verde <= LIMITE_DO_RESTO && azul <= LIMITE_DO_RESTO;
const eContagemDeVozesDoSistema = ({ caminho }) => caminho === 'sonda.vozes.quantidade';
const eNivelDoConsole = ({ caminho }) => /^sonda\.console(DoInjetor)?\.\d+\.0$/.test(caminho);

function conferirACamera(nome, colhido) {
  assert.strictEqual(colhido.aberto, true, `${nome}: o spoof não abriu: ${colhido.erro}`);
  assert.ok(eVermelho(colhido.camera.pixel), `${nome}: o getUserMedia não entregou o vídeo falso (pixel ${colhido.camera.pixel})`);
  assert.strictEqual(colhido.camera.estado, 'live');
  console.log(`getUserMedia na ${nome}: ${colhido.camera.largura}x${colhido.camera.altura} pixel ${colhido.camera.pixel} rótulo ${colhido.camera.rotulo}`);
  console.log(`disfarce na ${nome}: ${JSON.stringify(colhido.sonda.navigator)}`);
}

function tabelaDeWindow(main, head) {
  const nomesDaMain = new Set(main.janela);
  const nomesDoHead = new Set(head.janela);
  const soNaMain = main.janela.filter((nome) => !nomesDoHead.has(nome));
  const soNoHead = head.janela.filter((nome) => !nomesDaMain.has(nome));
  console.log(`propriedades próprias de window: main ${main.janela.length}, head ${head.janela.length}`);
  console.log(`só na main (${soNaMain.length}): ${soNaMain.join(' ')}`);
  console.log(`só no head (${soNoHead.length}): ${soNoHead.join(' ')}`);
  console.log(`rastro do disfarce na janela: main ${main.sonda.rastroNaJanela.join(' ')}`);
  console.log(`rastro do disfarce na janela: head ${head.sonda.rastroNaJanela.join(' ')}`);
  assert.deepStrictEqual(soNoHead, [], 'o head criou propriedades novas em window');
  assert.ok(soNaMain.length >= 40, 'o head deveria deixar de vazar as globais do script');
  assert.ok(soNaMain.every((nome) => /^_|^applyStealth$/.test(nome)), 'sumiu de window uma propriedade que não é do script');
}

function compararACamera(main, head) {
  conferirACamera('main', main);
  conferirACamera('head', head);
  tabelaDeWindow(main, head);
  const { rastroNaJanela: _a, ...sondaDaMain } = main.sonda;
  const { rastroNaJanela: _b, ...sondaDoHead } = head.sonda;
  const achadas = diferencas('sonda', semIds(sondaDaMain), semIds(sondaDoHead)).concat(diferencas('camera', main.camera, head.camera));
  const alemDoNivel = achadas.filter((achada) => !eNivelDoConsole(achada) && !eContagemDeVozesDoSistema(achada));
  const niveis = achadas.filter(eNivelDoConsole).map(({ antes, depois }) => `${antes}=>${depois}`);
  console.log(`mudanças de nível do console: ${[...new Set(niveis)].join(', ') || 'nenhuma'} (${niveis.length})`);
  console.log(`outras diferenças (nome, aridade, mascaramento do toString, navigator, valores, ruídos, dispositivos, câmera): ${alemDoNivel.length}`);
  for (const achada of alemDoNivel.slice(0, 20)) console.log(`  ${achada.caminho}: ${JSON.stringify(achada.antes)} => ${JSON.stringify(achada.depois)}`);
  assert.ok(niveis.every((nivel) => nivel === 'log=>info'), 'o console mudou de outro jeito');
  assert.deepStrictEqual(alemDoNivel, [], 'a página vê diferença além do nível do console');
}

const pedidosA = (cena, caminho) => cena.pedidos.filter((pedido) => pedido.caminho === caminho);

function conferirOProxy(nome, proxy) {
  for (const [cena, dados] of Object.entries(proxy)) {
    const resumo = (dados.pedidos || []).map((pedido) => `${pedido.caminho} proxy:${pedido.credencialAoProxy} site:${pedido.credencialAoSite} ${pedido.resposta}`);
    console.log(`${nome} | ${cena}: título ${JSON.stringify(dados.titulo)}, Fetch ${dados.cdp && dados.cdp.fetchEnable.length ? 'ligado' : 'desligado'}; ${resumo.join('; ')}`);
  }
  const comSenha = proxy[CENA_DO_PROXY_COM_SENHA];
  assert.ok(pedidosA(comSenha, '/pagina').some((pedido) => pedido.credencialAoProxy === 'a do perfil' && pedido.resposta === 'do site'), `${nome}: o proxy não recebeu a credencial do perfil`);
  assert.strictEqual(comSenha.titulo, 'carregou', `${nome}: a página não carregou pelo proxy com senha`);
  const restrita = proxy[CENA_DO_SITE_QUE_PEDE_SENHA];
  assert.ok(pedidosA(restrita, '/restrita').some((pedido) => pedido.credencialAoProxy === 'a do perfil'), `${nome}: o pedido ao site que pede senha não passou pelo proxy`);
  assert.ok(Object.values(proxy).every((dados) => dados.pedidos.every((pedido) => pedido.credencialAoSite === 'nenhuma')), `${nome}: um site recebeu a credencial do proxy`);
}

function compararOProxy(main, head) {
  conferirOProxy('main', main);
  conferirOProxy('head', head);
  assert.deepStrictEqual(head, main, 'o proxy autenticado difere entre a main e o head');
}

function principal() {
  const abertos = chromesDoSpoofJaAbertos();
  assert.strictEqual(abertos, '', `já há Chrome do CAM spoof aberto (${abertos}): a limpeza de órfãos do serviço o mataria`);
  const { pasta, criada } = pastaDeTrabalho();
  try {
    const contexto = { pasta, chromium: chromiumDaProva(pasta), clipe: clipeDaProva(pasta) };
    aquecerOChromium(contexto.chromium, pasta);
    const main = verNaArvore('main', raizDaMain, contexto);
    const head = verNaArvore('head', raizDoHead, contexto);
    compararOProxy(main.proxy, head.proxy);
    compararACamera(main.camera, head.camera);
    console.log(`PASSOU: main (${raizDaMain}) e head (${raizDoHead}) no Electron com o chromium ${contexto.chromium}: mesma câmera falsa, mesmo disfarce, só mudam o nível do console e as globais do script em window; a senha do proxy vai só ao proxy nos dois`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
