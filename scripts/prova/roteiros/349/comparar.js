'use strict';

const assert = require('assert');
const crypto = require('crypto');
const { spawnSync, execFileSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const MODULO_NOVO = path.join('app', 'electron', 'services', 'android-camera.js');
const PORTA_DA_PONTE_NA_PROVA = '18778';
const PORTA_DA_TRANSMISSAO = 8899;
const PORTAS_DO_SERVIDOR_ADB = [process.env.NOVA_PROVA_ADB_PORTA, '15037', '5037'].filter(Boolean);
const PRAZO_DO_APP_EM_MS = 240000;
const DESTINOS_DO_VIDEO = ['/sdcard/DCIM/Camera1/virtual.mp4', '/sdcard/nova_fake_cam.mp4', '/sdcard/DCIM/Camera/virtual.mp4', '/sdcard/DCIM/virtual.mp4'];
const DESTINOS_DA_FOTO = ['/sdcard/DCIM/Camera1/virtual.bmp', '/sdcard/DCIM/Camera1/virtual.jpg', '/sdcard/DCIM/Camera1/virtual.png', '/sdcard/nova_fake_cam.jpg', '/sdcard/DCIM/Camera/virtual.jpg'];
const DESTINOS = [...DESTINOS_DO_VIDEO, ...DESTINOS_DA_FOTO];
const PASTA_NOVA = '/sdcard/DCIM/Camera1';
const QUADROS = ['quadro-1 da prova 349', 'quadro-2 da prova 349', 'quadro-3 da prova 349', 'quadro-4 da prova 349', 'quadro-5 da prova 349'];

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
  return fs.mkdtempSync(path.join(base, 'prova-349-'));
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

async function conferirAMaquina() {
  await usarOServidorAdb();
  if (await portaResponde(PORTA_DA_TRANSMISSAO)) throw new Error('a porta 8899 já está ocupada nesta máquina');
  if (naPath('frida')) throw new Error('o frida está instalado nesta máquina: a prova espera a falta dele');
}

const rodarAdb = (adb, argumentos) => execFileSync(adb, argumentos, { encoding: 'utf8', timeout: 60000, windowsHide: true });

function escolherOAparelho(adb) {
  const prontos = rodarAdb(adb, ['devices']).split(/\r?\n/).slice(1).map(linha => linha.trim().split(/\s+/)).filter(([, estado]) => estado === 'device').map(([serial]) => serial);
  const pedido = process.env.NOVA_PROVA_ANDROID;
  if (pedido && prontos.includes(pedido)) return pedido;
  if (!pedido && prontos.length === 1) return prontos[0];
  throw new Error(`esperava um Android pronto no adb (ou NOVA_PROVA_ANDROID), achei ${prontos.length}`);
}

const listaDoAdb = (adb, aparelho, tipo) => rodarAdb(adb, ['-s', aparelho, tipo, '--list']).split(/\r?\n/).map(linha => linha.trim()).filter(Boolean).sort();

function fotografarOAparelho(adb, aparelho) {
  const conferir = [...DESTINOS, PASTA_NOVA].map(caminho => `[ -e ${caminho} ] && echo ${caminho}`).join('; ');
  const presentes = rodarAdb(adb, ['-s', aparelho, 'shell', `${conferir}; true`]).split(/\r?\n/).map(linha => linha.trim()).filter(Boolean);
  return { presentes, reverse: listaDoAdb(adb, aparelho, 'reverse'), forward: listaDoAdb(adb, aparelho, 'forward') };
}

function devolverOAparelho(adb, aparelho, inicial) {
  const criados = DESTINOS.filter(destino => !inicial.presentes.includes(destino));
  if (criados.length) rodarAdb(adb, ['-s', aparelho, 'shell', `rm -f ${criados.join(' ')}`]);
  if (!inicial.presentes.includes(PASTA_NOVA)) rodarAdb(adb, ['-s', aparelho, 'shell', `rmdir ${PASTA_NOVA} 2>/dev/null; true`]);
  const atual = fotografarOAparelho(adb, aparelho);
  for (const regra of atual.reverse.filter(linha => !inicial.reverse.includes(linha))) rodarAdb(adb, ['-s', aparelho, 'reverse', '--remove', regra.split(/\s+/)[1]]);
  for (const regra of atual.forward.filter(linha => !inicial.forward.includes(linha))) rodarAdb(adb, ['-s', aparelho, 'forward', '--remove', regra.split(/\s+/)[1]]);
}

function criarAsMidias(pasta) {
  const video = path.join(pasta, 'midia-da-prova.mp4');
  const foto = path.join(pasta, 'midia-da-prova.jpg');
  fs.writeFileSync(video, Buffer.from('nova prova 349: vídeo de teste, só bytes conhecidos\n'.repeat(64)));
  fs.writeFileSync(foto, Buffer.from('nova prova 349: foto de teste, só bytes conhecidos\n'.repeat(32)));
  return { video, foto };
}

const md5 = arquivo => crypto.createHash('md5').update(fs.readFileSync(arquivo)).digest('hex');

function colocarOAdbNosDados(adb, dados) {
  const destino = path.join(dados, 'physical_mobile', 'platform-tools');
  fs.mkdirSync(destino, { recursive: true });
  const pasta = path.dirname(adb);
  if (path.basename(pasta) === 'platform-tools') fs.cpSync(pasta, destino, { recursive: true });
  else fs.copyFileSync(adb, path.join(destino, nomeDoAdb));
  return path.join(destino, nomeDoAdb);
}

function ambienteDoApp(contexto, dados, saida) {
  const env = {
    ...process.env, NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: dados, NOVA_IOS_PORT: PORTA_DA_PONTE_NA_PROVA, NOVA_PROVA_349_SAIDA: saida,
    NOVA_PROVA_349_ADB: colocarOAdbNosDados(contexto.adb, dados), NOVA_PROVA_349_APARELHO: contexto.aparelho,
    NOVA_PROVA_349_VIDEO: contexto.midias.video, NOVA_PROVA_349_FOTO: contexto.midias.foto, NOVA_PROVA_349_DESTINOS: DESTINOS.join(' '),
  };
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

function semOsRecursosDoFrida(raiz, recursosJaExistiam) {
  const recursos = path.join(raiz, 'app', 'resources');
  fs.rmSync(path.join(recursos, 'frida'), { recursive: true, force: true });
  if (!recursosJaExistiam) fs.rmSync(recursos, { recursive: true, force: true });
}

function rodarOApp(contexto, raiz, dados, saida) {
  const eletron = require(PACOTE_DO_ELETRON);
  const args = ['--require', path.join(__dirname, 'condutor.js'), '.', '--use-mock-keychain'];
  const recursosJaExistiam = fs.existsSync(path.join(raiz, 'app', 'resources'));
  try {
    return spawnSync(eletron, args, { cwd: path.join(raiz, 'app'), env: ambienteDoApp(contexto, dados, saida), encoding: 'utf8', timeout: PRAZO_DO_APP_EM_MS });
  } finally {
    semOsRecursosDoFrida(raiz, recursosJaExistiam);
  }
}

function abrirOApp(contexto, nome, raiz) {
  const dados = path.join(contexto.pasta, nome);
  const saida = path.join(contexto.pasta, `${nome}.json`);
  fs.mkdirSync(dados, { recursive: true });
  let feito;
  try {
    feito = rodarOApp(contexto, raiz, dados, saida);
  } finally {
    devolverOAparelho(contexto.adb, contexto.aparelho, contexto.inicial);
  }
  if (!fs.existsSync(saida)) throw new Error(`o app da ${nome} saiu com ${feito.status} sem terminar a prova: ${String(feito.stderr || feito.error || '').slice(-2000)}`);
  const trocas = [...comoOSistemaVe(PACOTE_DO_ELETRON, '<eletron>'), ...comoOSistemaVe(dados, '<dados>'), ...comoOSistemaVe(raiz, '<raiz>'), ...comoOSistemaVe(contexto.pasta, '<pasta>'), [contexto.aparelho, '<aparelho>']].sort(([um], [outro]) => outro.length - um.length);
  return trocarOsCaminhos(JSON.parse(fs.readFileSync(saida, 'utf8')), trocas);
}

const ehObjeto = valor => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: main ${JSON.stringify(main)}, head ${JSON.stringify(head)}`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap(chave => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

const linhaDoMd5 = (soma, destino) => `${soma}  ${destino}`;

function conferirACamera(camera, somas) {
  assert.deepStrictEqual(camera.estado, { resposta: { installed: '', active: false } });
  assert.match(camera.instalar.resposta.error, /^APK not found at: .*nova-cam-spoofer\.apk\. Please compile/);
  assert.match(camera.semMidia.resposta.error, /^Media file not found: .*nao-existe\.mp4$/);
  assert.match(camera.video.resposta.message, /your video will play live!$/);
  assert.match(camera.foto.resposta.message, /your photo will play live!$/);
  for (const destino of DESTINOS_DO_VIDEO) assert.ok(camera.noAparelhoDepoisDoVideo.includes(linhaDoMd5(somas.video, destino)), `o vídeo não chegou a ${destino}`);
  for (const destino of DESTINOS_DA_FOTO) assert.ok(camera.noAparelhoDepoisDoVideo.includes(`ausente ${destino}`), `${destino} existia antes da foto`);
  for (const destino of DESTINOS_DA_FOTO) assert.ok(camera.noAparelhoDepoisDaFoto.includes(linhaDoMd5(somas.foto, destino)), `a foto não chegou a ${destino}`);
  assert.deepStrictEqual(camera.parar, { resposta: { success: true, message: 'Câmera real restaurada com sucesso.' } });
  assert.deepStrictEqual(camera.pararSemAparelho, { resposta: { success: false, error: 'Stop broadcast failed.' } });
}

const corpoDaResposta = resposta => resposta.slice(resposta.indexOf('\r\n\r\n') + 4);

function conferirOStream(texto) {
  assert.match(texto, /^HTTP\/1\.1 200 OK\r\n/);
  assert.match(texto, /Content-Type: multipart\/x-mixed-replace; boundary=--novacamboundary\r\n/);
  const esperado = QUADROS.map(quadro => `--novacamboundary\r\nContent-Type: image/jpeg\r\nContent-Length: ${Buffer.byteLength(quadro)}\r\n\r\n${quadro}\r\n`).join('');
  assert.strictEqual(corpoDaResposta(texto), esperado);
  return esperado;
}

function conferirATransmissao(transmissao) {
  assert.strictEqual(transmissao.iniciar.resposta.success, true);
  assert.strictEqual(transmissao.iniciar.resposta.port, PORTA_DA_TRANSMISSAO);
  assert.strictEqual(transmissao.iniciar.resposta.reverseOk, true);
  assert.ok(transmissao.reverseAberto.some(linha => linha.endsWith('tcp:8899 tcp:8899')), 'o adb reverse da 8899 não abriu');
  assert.strictEqual(corpoDaResposta(transmissao.pingAntes), 'Nova Live Cam Stream OK — frames: 0');
  assert.strictEqual(corpoDaResposta(transmissao.pingDepois), 'Nova Live Cam Stream OK — frames: 5');
  const esperado = conferirOStream(transmissao.streamNoAparelho);
  assert.strictEqual(transmissao.streamAqui.corpo, esperado);
  assert.deepStrictEqual(transmissao.parar, { resposta: { success: true, message: 'Transmissão ao vivo parada. Câmera real restaurada.' } });
  assert.ok(!transmissao.reverseDepois.some(linha => linha.includes('tcp:8899')), 'o adb reverse da 8899 ficou aberto');
  assert.strictEqual(transmissao.portaDepois, 'ECONNREFUSED');
}

function conferirOFrida(frida) {
  assert.deepStrictEqual(frida.semRecursos, { resposta: { success: false, error: 'Frida script not found. Resources missing.' } });
  assert.deepStrictEqual(frida.semAparelho, { resposta: { success: false, error: 'Celular nao-existe não está conectado pelo ADB.' } });
  assert.deepStrictEqual(frida.injetar, { resposta: { success: false, error: 'Frida não encontrado neste computador.' } });
  assert.ok(frida.forwardDepois.some(linha => linha.endsWith('tcp:27042 tcp:27042')), 'o adb forward do Frida não abriu');
}

function resumir(head) {
  const { camera, transmissao, frida } = head;
  return [
    `plataforma ${head.plataforma}; Android pelo adb, sem root; ${head.log.length} linhas de log [CamSpoof]/[LiveStream]/[Frida] iguais, com a saída de cada uma (stdout ou stderr)`,
    `câmera: estado ${JSON.stringify(camera.estado.resposta)}; instalar: ${camera.instalar.resposta.error.slice(0, 60)}…; vídeo em ${DESTINOS_DO_VIDEO.length} destinos e foto em ${DESTINOS_DA_FOTO.length} com o md5 do arquivo; parar: ${camera.parar.resposta.message}; parar sem aparelho: ${camera.pararSemAparelho.resposta.error}`,
    `transmissão: porta ${transmissao.iniciar.resposta.port}, reverseOk ${transmissao.iniciar.resposta.reverseOk}; o aparelho pelo reverse lê "${corpoDaResposta(transmissao.pingAntes)}" e depois "${corpoDaResposta(transmissao.pingDepois)}"; o /stream no aparelho e aqui recebe os ${QUADROS.length} quadros byte a byte (o que não é texto não conta); parar fecha a porta (${transmissao.portaDepois}) e tira o reverse`,
    `frida: ${frida.semRecursos.resposta.error} | ${frida.semAparelho.resposta.error} | ${frida.injetar.resposta.error} (com o forward tcp:27042 aberto antes)`,
  ];
}

async function prepararOContexto(pasta) {
  await conferirAMaquina();
  const adb = await acharOAdb(pasta);
  const aparelho = escolherOAparelho(adb);
  const inicial = fotografarOAparelho(adb, aparelho);
  const sobra = DESTINOS.filter(destino => inicial.presentes.includes(destino));
  if (sobra.length) throw new Error(`o aparelho já tem ${sobra.join(', ')}: a prova não sobrescreve arquivo que não criou`);
  return { pasta, adb, aparelho, inicial, midias: criarAsMidias(pasta) };
}

async function principal() {
  conferirAsDuasArvores();
  const pasta = pastaDeTrabalho();
  try {
    const contexto = await prepararOContexto(pasta);
    const main = abrirOApp(contexto, 'main', raizDaMain);
    const head = abrirOApp(contexto, 'head', raizDoHead);
    assert.deepStrictEqual(fotografarOAparelho(contexto.adb, contexto.aparelho), contexto.inicial, 'o aparelho não voltou ao estado de antes');
    const diferencas = diferencasEntre(main, head);
    if (diferencas.length) throw new Error(`a main e o head diferem:\n${diferencas.join('\n')}`);
    const somas = { video: md5(contexto.midias.video), foto: md5(contexto.midias.foto) };
    conferirACamera(head.camera, somas);
    conferirATransmissao(head.transmissao);
    conferirOFrida(head.frida);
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
