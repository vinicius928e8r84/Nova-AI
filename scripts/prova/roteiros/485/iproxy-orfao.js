'use strict';

const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const RAIZ = process.env.NOVA_LOTE_RAIZ || path.resolve(__dirname, '..', '..', '..', '..');
const PASTA_DO_SETUP = path.join(RAIZ, 'app', 'electron', 'services', 'iphone-setup');
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const PORTA_DO_TUNEL_DO_APP = 2222;
const PORTA_DO_IPROXY_ALHEIO = 2299;
const PRAZO_DO_ELETRON_EM_MS = 240000;
const PRAZO_DA_INSTALACAO_EM_MS = 240000;
const ITEM = 'iproxy do app ao fechar o Nova';
const LISTA_DE_IPROXY = 'Get-CimInstance Win32_Process -Filter "Name=\'iproxy.exe\'" | ForEach-Object { "$($_.ProcessId)|$($_.CommandLine)" }';
const falhas = [];

function conferir(nome, passou, detalhe) {
  console.log(`${passou ? 'PASSOU' : 'FALHOU'} | ${nome} | ${detalhe}`);
  if (!passou) falhas.push(nome);
}

const naoDeu = motivo => console.log(`NÃO DEU | ${ITEM} | ${motivo}`);
const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

function executar(programa, argumentos, tempo = 60000) {
  try {
    return execFileSync(programa, argumentos, { encoding: 'utf8', timeout: tempo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (erro) {
    return `${erro.stdout || ''}`;
  }
}

function iproxyVivos() {
  const linhas = executar('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', LISTA_DE_IPROXY]).split(/\r?\n/).filter(Boolean);
  return new Map(linhas.map(linha => {
    const [pid, ...comando] = linha.split('|');
    return [Number(pid), comando.join('|')];
  }));
}

function portaEmUso(porta) {
  return new Promise(resolver => {
    const conexao = net.connect({ host: '127.0.0.1', port: porta });
    conexao.once('connect', () => { conexao.destroy(); resolver(true); });
    conexao.once('error', () => resolver(false));
  });
}

function motivoParaNaoRodar() {
  if (process.platform !== 'win32') return 'roteiro só do Windows';
  const origem = process.env.NOVA_PROVA_FERRAMENTAS_USB;
  if (!origem || !fs.existsSync(origem)) return 'falta NOVA_PROVA_FERRAMENTAS_USB (não definida ou o caminho não existe)';
  return null;
}

function garantirOsModulosDoIphone() {
  if (fs.existsSync(path.join(PASTA_DO_SETUP, 'node_modules', 'ssh2'))) return;
  const npm = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  executar(process.execPath, [npm, 'ci', '--omit=dev', '--ignore-scripts', '--prefix', PASTA_DO_SETUP], PRAZO_DA_INSTALACAO_EM_MS);
}

function prepararAPasta() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-485-'));
  const ferramentas = path.join(pasta, 'recursos', 'ios-tools', 'bin');
  fs.mkdirSync(ferramentas, { recursive: true });
  fs.mkdirSync(path.join(pasta, 'dados'));
  const origem = process.env.NOVA_PROVA_FERRAMENTAS_USB;
  const copiar = nome => nome.endsWith('.dll') || FERRAMENTAS_USB.includes(nome.replace(/\.exe$/, ''));
  for (const nome of fs.readdirSync(origem).filter(copiar)) fs.copyFileSync(path.join(origem, nome), path.join(ferramentas, nome));
  return { pasta, iproxy: path.join(ferramentas, 'iproxy.exe') };
}

function abrirONova(pasta) {
  const eletron = require(path.join(RAIZ, 'app', 'node_modules', 'electron'));
  const env = {
    ...process.env, NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: path.join(pasta, 'dados'), NOVA_USER_DATA: path.join(pasta, 'dados'), NOVA_LOTE_RAIZ: RAIZ,
    NOVA_PROVA_485_SAIDA: path.join(pasta, 'saida.json'), NOVA_PROVA_485_RECURSOS: path.join(pasta, 'recursos'),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const registro = fs.openSync(path.join(pasta, 'app.log'), 'w');
  const argumentos = ['--require', path.join(__dirname, 'iproxy-orfao-condutor.js'), '.', '--use-mock-keychain'];
  const processo = spawn(eletron, argumentos, { cwd: path.join(RAIZ, 'app'), env, stdio: ['ignore', registro, registro], windowsHide: true });
  return new Promise(resolver => {
    const prazo = setTimeout(() => processo.kill(), PRAZO_DO_ELETRON_EM_MS);
    processo.on('close', codigo => { clearTimeout(prazo); resolver(codigo); });
  });
}

function lerOResultado(pasta) {
  const saida = path.join(pasta, 'saida.json');
  return fs.existsSync(saida) ? JSON.parse(fs.readFileSync(saida, 'utf8')) : { erro: 'sem resposta do app' };
}

const descrever = processos => processos.map(processo => `iproxy.exe:${processo.pid} ${processo.comando}`).join(' | ');

function encerrarOsIproxyDaPasta(pasta) {
  for (const [pid, comando] of iproxyVivos()) {
    if (comando.toLowerCase().includes(pasta.toLowerCase())) executar('taskkill', ['/F', '/PID', String(pid)]);
  }
}

function conferirOFechamento(resultado, alheio) {
  const depois = iproxyVivos();
  const guardados = resultado.iproxyGuardados;
  conferir('o túnel da porta 2222 abriu e cada pid guardado pelo registro iproxy-do-app é um iproxy.exe filho do Nova', resultado.tunel === true && guardados.length === resultado.guardados.length, `${descrever(guardados)} (guardados: ${resultado.guardados.join(', ')})`);
  const sobras = guardados.filter(processo => depois.get(processo.pid) === processo.comando);
  conferir('depois de fechar o Nova, nenhum iproxy.exe guardado pelo registro iproxy-do-app sobra', sobras.length === 0, sobras.length ? descrever(sobras) : 'nenhuma sobra');
  conferir('o iproxy alheio (aberto pelo roteiro, fora do Nova) continua vivo', depois.has(alheio.pid), `iproxy.exe:${alheio.pid} ${PORTA_DO_IPROXY_ALHEIO} 22`);
  for (const processo of sobras) executar('taskkill', ['/F', '/PID', String(processo.pid)]);
}

async function provarComOAlheio(pasta, alheio) {
  const codigo = await abrirONova(pasta);
  conferir('o Nova fecha sozinho pelo caminho de encerramento do app', codigo === 0, `saída ${codigo}`);
  const resultado = lerOResultado(pasta);
  if (resultado.erro) {
    console.log(fs.readFileSync(path.join(pasta, 'app.log'), 'utf8').slice(-3000));
    return conferir('o condutor do Nova respondeu à prova', false, `erro do condutor: ${resultado.erro.replace(/\s*\r?\n\s*/g, ' / ').slice(0, 600)}`);
  }
  if (!resultado.guardados.length) return naoDeu('o registro iproxy-do-app não guardou nenhum iproxy (a porta 2222 já estava aberta, talvez pela ponte do iPhone); o conserto não foi exercitado');
  conferirOFechamento(resultado, alheio);
}

async function provar() {
  const motivo = motivoParaNaoRodar();
  if (motivo) return naoDeu(motivo);
  if (await portaEmUso(PORTA_DO_TUNEL_DO_APP)) return naoDeu('a porta 2222 já estava ocupada antes de abrir o Nova; o app não abriria o iproxy dele');
  garantirOsModulosDoIphone();
  const { pasta, iproxy } = prepararAPasta();
  const alheio = spawn(iproxy, [String(PORTA_DO_IPROXY_ALHEIO), '22'], { stdio: 'ignore', windowsHide: true });
  alheio.on('error', () => {});
  try {
    await esperar(1000);
    if (!iproxyVivos().has(alheio.pid)) return naoDeu(`o iproxy alheio da porta ${PORTA_DO_IPROXY_ALHEIO} não ficou de pé antes de abrir o Nova`);
    await provarComOAlheio(pasta, alheio);
  } finally {
    executar('taskkill', ['/F', '/PID', String(alheio.pid)]);
    encerrarOsIproxyDaPasta(pasta);
  }
}

provar().then(() => process.exit(falhas.length ? 1 : 0), erro => {
  console.log(`FALHOU | a prova parou | ${erro.stack || erro.message}`);
  process.exit(1);
});
