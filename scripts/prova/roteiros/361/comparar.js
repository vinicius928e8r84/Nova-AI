'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IPS } = require('./servidores');

const ARQUIVO_DO_SERVICO = path.join('app', 'electron', 'services', 'global-spoof-service.js');
const ARQUIVO_DO_REPASSE = path.join('app', 'electron', 'services', 'global-spoof-repasse-socks.js');
const MARCA_DO_CHROME_DO_SPOOF = 'nova_webcam_hijack';
const TEMPO_DO_AQUECIMENTO = 30000;
const SOCKS_COM_SENHA = 'socks5h com usuário e senha';
const SENHA_ERRADA = 'socks5 com a senha errada';
const SOCKS_SEM_SENHA = 'socks5 sem senha';
const HTTP_COM_SENHA = 'http com usuário e senha, sem esquema (#345)';
const CENAS_IGUAIS_NOS_DOIS = ['sem proxy', SOCKS_SEM_SENHA, HTTP_COM_SENHA];

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const arquivoDoDono = process.env.NOVA_PROVA_PROXY_DO_DONO || path.join(os.userInfo().homedir, '.config', 'proxy-evomi-cl');

function pedacosDoDono() {
  if (!fs.existsSync(arquivoDoDono)) return [];
  const endereco = new URL(fs.readFileSync(arquivoDoDono, 'utf8').trim());
  return [endereco.username, endereco.password, endereco.hostname].filter(Boolean).map(decodeURIComponent);
}

const PEDACOS_DO_DONO = pedacosDoDono();
const semODono = texto => PEDACOS_DO_DONO.reduce((limpo, pedaco) => limpo.split(pedaco).join('<dono>'), String(texto));

function conferirAsDuasArvores() {
  const temORepasse = raiz => fs.existsSync(path.join(raiz, ARQUIVO_DO_REPASSE));
  if (temORepasse(raizDaMain)) throw new Error(`${raizDaMain} já tem o repasse SOCKS5: não é a main de antes`);
  if (!temORepasse(raizDoHead)) throw new Error(`${raizDoHead} não tem o repasse SOCKS5`);
}

function rodar(programa, args, opcoes) {
  const feito = spawnSync(programa, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 900000, windowsHide: true, ...opcoes });
  if (feito.status !== 0) throw new Error(semODono(`${path.basename(programa)} ${args.slice(0, 2).join(' ')} saiu com ${feito.status}: ${String(feito.stderr || feito.error || '').slice(-1500)}\n${String(feito.stdout || '').slice(-1500)}`));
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
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-361-'));
  const pasta = path.join(base, 'prova-361');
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

function perfilDaProva(pasta) {
  const { completarEspecificacoes } = require(path.join(raizDoHead, 'app', 'electron', 'services', 'farm-perfil'));
  const perfil = { browser: 'chrome', platform: 'windows', ua: '', email: '', timezone: 'Europe/Lisbon', locale: 'pt-PT' };
  completarEspecificacoes(perfil);
  const arquivo = path.join(pasta, 'perfil-da-prova.json');
  fs.writeFileSync(arquivo, JSON.stringify(perfil));
  return arquivo;
}

function verNaArvore(lado, pasta, recursos) {
  const eletron = require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));
  const dados = path.join(pasta, lado.nome);
  const saida = path.join(pasta, `${lado.nome}.json`);
  fs.mkdirSync(dados, { recursive: true });
  const dono = lado.comODono ? ['--dono', arquivoDoDono] : [];
  const args = [path.join(__dirname, 'condutor.js'), '--servico', path.join(lado.raiz, ARQUIVO_DO_SERVICO), '--saida', saida, '--chromium', recursos.chromium, '--dados', dados, '--clipe', recursos.clipe, '--perfil', recursos.perfil, ...dono, '--use-mock-keychain'];
  rodar(eletron, args, { env: ambienteDoLado(dados) });
  return JSON.parse(fs.readFileSync(saida, 'utf8'));
}

const naoCarregou = cena => !cena.retorno.success || !cena.pagina.carregou;
const temEvento = (cena, procurado) => cena.servidores.some(evento => evento.evento === procurado);

function conferirAMain(main) {
  assert.ok(naoCarregou(main[SOCKS_COM_SENHA]), 'main: a página carregou pelo SOCKS5 com senha');
  assert.ok(!temEvento(main[SOCKS_COM_SENHA], 'senha aceita'), 'main: o SOCKS5 aceitou a senha');
}

function conferirASenha(nome, cena) {
  assert.strictEqual(cena.senhaNosArgumentosDoChrome, false, `${nome}: a senha foi ao Chrome`);
  assert.strictEqual(cena.senhaNoLog, false, `${nome}: a senha apareceu no log`);
  assert.strictEqual(cena.fetchEnable, false, `${nome}: o Fetch do CDP foi ligado`);
}

function conferirORepasse(nome, cena) {
  assert.match(cena.proxyDoChrome, /^http:\/\/127\.0\.0\.1:<porta>$/, `${nome}: o Chrome não recebeu o repasse local`);
  assert.deepStrictEqual(cena.portaDoRepasse, { abriuEm: '127.0.0.1', aceitaDepoisDeFechar: false }, `${nome}: o repasse não ficou só em 127.0.0.1 ou não fechou`);
  assert.strictEqual(cena.repasseNoServicoDepoisDeFechar, false, `${nome}: o serviço guardou o repasse depois de parar`);
}

function conferirOSocksComSenha(head) {
  const cena = head[SOCKS_COM_SENHA];
  assert.ok(cena.pagina.carregou, `head: a página não carregou pelo SOCKS5 com senha (${cena.pagina.motivo || cena.retorno.error})`);
  assert.strictEqual(cena.pagina.ip, IPS.socks, 'head: a página não viu o IP do SOCKS5');
  assert.ok(temEvento(cena, 'senha aceita'), 'head: o SOCKS5 não recebeu a senha');
  assert.strictEqual(cena.pagina.camera.azul, true, 'head: a câmera falsa não chegou pelo SOCKS5');
  assert.deepStrictEqual(cena.pagina.camera, head['sem proxy'].pagina.camera, 'head: a câmera difere da cena sem proxy');
  assert.deepStrictEqual(cena.pagina.disfarce, head['sem proxy'].pagina.disfarce, 'head: o disfarce difere da cena sem proxy');
  conferirASenha(SOCKS_COM_SENHA, cena);
  conferirORepasse(SOCKS_COM_SENHA, cena);
}

function conferirOHead(head) {
  conferirOSocksComSenha(head);
  const errada = head[SENHA_ERRADA];
  assert.ok(naoCarregou(errada), 'head: a página carregou com a senha errada');
  assert.ok(errada.avisosDoRepasse.some(linha => linha.includes('o proxy recusou o usuário ou a senha')), 'head: o log não diz que a senha foi recusada');
  conferirASenha(SENHA_ERRADA, errada);
  const semSenha = head[SOCKS_SEM_SENHA];
  assert.strictEqual(semSenha.pagina.ip, IPS.socksSemSenha, 'head: a página não viu o IP do SOCKS5 sem senha');
  assert.strictEqual(semSenha.proxyDoChrome, 'socks5://127.0.0.1:<porta>', 'head: o SOCKS5 sem senha não foi direto ao Chrome');
  assert.strictEqual(semSenha.portaDoRepasse, null, 'head: abriu repasse sem senha');
}

function conferirQueNadaEscapou(main, head) {
  assert.deepStrictEqual(main.errosSoltos, [], 'main: houve exceção solta no Electron');
  assert.deepStrictEqual(head.errosSoltos, [], 'head: houve exceção solta no Electron');
}

function conferirAsCenasIguais(main, head) {
  for (const nome of CENAS_IGUAIS_NOS_DOIS) assert.deepStrictEqual(head[nome], main[nome], `${nome}: a main e o head diferem`);
  assert.strictEqual(head['sem proxy'].pagina.ip, IPS.direto, 'sem proxy: a página não carregou');
}

function mostrar(nome, resultado) {
  for (const [cena, dados] of Object.entries(resultado)) console.log(semODono(`${nome} | ${cena}: ${JSON.stringify(dados)}`));
}

function motivoDoDono(cena) {
  const pagina = cena.pagina || {};
  const avisos = (cena.avisosDoRepasse || []).join(' | ');
  return avisos || pagina.motivo || cena.retorno.error;
}

function contarODono(head) {
  const cena = head['proxy do dono'];
  if (!cena) return 'rodada com o proxy do dono: não rodou (o arquivo do proxy do dono não existe nesta máquina)';
  const pagina = cena.pagina || {};
  if (pagina.ip) return `rodada com o proxy do dono: a página de IP carregou pelo ${cena.proxyDoChrome}, câmera azul ${Boolean(pagina.camera && pagina.camera.azul)}`;
  return semODono(`rodada com o proxy do dono: FALTA, o proxy não entregou a página (${motivoDoDono(cena)})`);
}

function principal() {
  conferirAsDuasArvores();
  conferirAMaquina();
  const { pasta, criada } = pastaDeTrabalho();
  try {
    const recursos = { chromium: chromiumDaProva(pasta), clipe: clipeDaProva(pasta), perfil: perfilDaProva(pasta) };
    aquecerOChromium(recursos.chromium, pasta);
    const main = verNaArvore({ nome: 'main', raiz: raizDaMain }, pasta, recursos);
    const head = verNaArvore({ nome: 'head', raiz: raizDoHead, comODono: PEDACOS_DO_DONO.length > 0 }, pasta, recursos);
    mostrar('main', main);
    mostrar('head', head);
    conferirAMain(main);
    conferirOHead(head);
    conferirAsCenasIguais(main, head);
    conferirQueNadaEscapou(main, head);
    console.log(contarODono(head));
    console.log(`PASSOU: main (${raizDaMain}) não passa pelo SOCKS5; head (${raizDoHead}) passa pelo repasse com usuário e senha, vê o IP do proxy, com a mesma câmera e o mesmo disfarce; sem proxy e http com senha iguais`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
