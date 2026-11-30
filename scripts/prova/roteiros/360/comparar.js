'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SERVICOS = path.join('app', 'electron', 'services');
const MODULO_DO_CORTE = path.join(SERVICOS, 'whatsapp-perfil.js');
const MARCA_DO_PERFIL_DA_SESSAO = 'session-nova-desktop-client';
const TEMPO_DE_CADA_LADO = 440000;

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));

function conferirAsDuasArvores() {
  if (fs.existsSync(path.join(raizDaMain, MODULO_DO_CORTE))) throw new Error(`${raizDaMain} já tem o corte: não é a main de antes`);
  if (!fs.existsSync(path.join(raizDoHead, MODULO_DO_CORTE))) throw new Error(`${raizDoHead} não tem o corte`);
}

function navegadoresDaSessaoAbertos() {
  if (process.platform === 'win32') {
    const filtro = `Get-CimInstance Win32_Process | Where-Object { ($_.Name -in @('chrome.exe','msedge.exe')) -and ($_.CommandLine -like '*${MARCA_DO_PERFIL_DA_SESSAO}*') } | ForEach-Object { $_.ProcessId }`;
    return String(spawnSync('powershell', ['-NoProfile', '-Command', filtro], { encoding: 'utf8', windowsHide: true }).stdout || '').trim();
  }
  const { MAC_BROWSER_KILL_PATTERN } = require(path.join(raizDoHead, 'app', 'electron', 'services', 'paridade-utils'));
  const padrao = process.platform === 'darwin' ? MAC_BROWSER_KILL_PATTERN : MARCA_DO_PERFIL_DA_SESSAO;
  return String(spawnSync('pgrep', ['-f', '--', padrao], { encoding: 'utf8' }).stdout || '').trim();
}

function conferirAMaquina() {
  const abertos = navegadoresDaSessaoAbertos();
  if (abertos) throw new Error(`já há navegador com o perfil do WhatsApp do Nova aberto (${abertos.split(/\s+/).join(', ')}): a recuperação do perfil travado o encerraria`);
}

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-360-'));
  const pasta = path.join(base, 'prova-360');
  fs.mkdirSync(pasta, { recursive: true });
  return { pasta, criada: !process.env.NOVA_LOTE_DADOS && base };
}

function ambienteDoLado(dados) {
  const temporaria = path.join(dados, 'tmp');
  fs.mkdirSync(temporaria, { recursive: true });
  const env = { ...process.env, TMPDIR: temporaria, TEMP: temporaria, TMP: temporaria };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.GROQ_API_KEY;
  return env;
}

function verNaArvore(nome, raiz, pasta) {
  const eletron = require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));
  const dados = path.join(pasta, nome);
  const saida = path.join(pasta, `${nome}.json`);
  fs.mkdirSync(dados, { recursive: true });
  const args = [path.join(__dirname, 'condutor.js'), '--gerente', path.join(raiz, SERVICOS, 'whatsapp-manager.js'), '--saida', saida, '--dados', dados, '--use-mock-keychain'];
  const feito = spawnSync(eletron, args, { encoding: 'utf8', env: ambienteDoLado(dados), timeout: TEMPO_DE_CADA_LADO, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (feito.status !== 0) throw new Error(`${nome}: o Electron saiu com ${feito.status}: ${String(feito.stdout || '').slice(-1500)}\n${String(feito.stderr || feito.error || '').slice(-2000)}`);
  return JSON.parse(fs.readFileSync(saida, 'utf8'));
}

const semASaida = ({ saida, ...resto }) => resto;

const semAsTentativas = ({ saida, estados, tentativas, ...resto }) => resto;

function comparar(main, head) {
  assert.deepStrictEqual(head.voz, main.voz, 'voz: a main e o head diferem');
  assert.deepStrictEqual(head.acoes, main.acoes, 'ações do dono: a main e o head diferem');
  assert.deepStrictEqual(semASaida(head.qr), semASaida(main.qr), 'abrir até o QR: a main e o head diferem');
  assert.deepStrictEqual(semAsTentativas(head.travado), semAsTentativas(main.travado), 'perfil travado: a main e o head diferem');
}

const casoDeVoz = (resultado, nome) => resultado.voz.find(caso => caso.nome === nome);

function conferirAVoz(head) {
  const transcrita = casoDeVoz(head, 'com a chave e a transcrição');
  assert.strictEqual(transcrita.corpo, 'ola da prova', 'voz: a mensagem não recebeu o texto transcrito');
  assert.match(transcrita.transcricoes[0].corpo, /whisper-large-v3/, 'voz: o formulário não leva o modelo');
  assert.strictEqual(transcrita.transcricoes[0].cabecalhos.chave, 'Bearer <chave da prova>', 'voz: a chave da pasta de dados não foi usada');
  assert.deepStrictEqual(casoDeVoz(head, 'sem a chave').transcricoes, [], 'voz: sem chave não devia chamar o serviço');
  assert.strictEqual(casoDeVoz(head, 'texto comum').baixou, 0, 'voz: texto comum não devia baixar mídia');
}

function conferirAsAcoes(head) {
  const { comandos, abertos, trancar, capturas } = head.acoes;
  for (const comando of comandos) assert.ok(comando.respostas.length > 0, `ações do dono: ${comando.comando} não respondeu`);
  assert.deepStrictEqual(abertos, ['https://example.com', 'https://example.org/caminho'], 'ações do dono: os endereços abertos');
  assert.strictEqual(trancar.length, 1, 'ações do dono: trancar o computador');
  assert.strictEqual(capturas.length, 1, 'ações do dono: a captura de tela');
  assert.strictEqual(comandos[comandos.length - 2].configuracoes.busyPreset, 'custom', 'ações do dono: o status de ocupado não foi gravado');
}

function conferirAConexao(head) {
  assert.ok(head.qr.qr, 'abrir até o QR: o QR não chegou');
  assert.ok(head.qr.navegadorFechou, 'abrir até o QR: o navegador não fechou');
  assert.ok(head.travado.resumo.includes('reconnecting profile-lock'), 'perfil travado: a trava do perfil não foi reconhecida');
  assert.ok(head.travado.anteriorMorreu, 'perfil travado: o navegador que segurava o perfil não foi encerrado');
  assert.ok(head.travado.qr, 'perfil travado: o QR não chegou depois de destravar');
}

function mostrar(nome, resultado) {
  console.log(`${nome} | QR: ${resultado.qr.qr}, estados ${JSON.stringify(resultado.qr.estados)}, travas com o QR ${JSON.stringify(resultado.qr.travasComOQr)}, depois ${JSON.stringify(resultado.qr.travasDepois)}, navegador fechou ${resultado.qr.navegadorFechou}`);
  console.log(`${nome} | perfil travado: travas do anterior ${JSON.stringify(resultado.travado.travasDoAnterior)}, resumo ${JSON.stringify(resultado.travado.resumo)}, ${resultado.travado.tentativas} tentativas, anterior encerrado ${resultado.travado.anteriorMorreu}, QR depois ${resultado.travado.qr}`);
  for (const caso of resultado.voz) console.log(`${nome} | voz, ${caso.nome}: corpo ${JSON.stringify(caso.corpo)}, baixou ${caso.baixou}, pedidos ${caso.transcricoes.length}, eventos ${JSON.stringify(caso.eventos)}`);
  for (const comando of resultado.acoes.comandos) console.log(`${nome} | ${comando.comando}: ${JSON.stringify(comando.respostas.map(resposta => resposta.conteudo))}, ocupado ${comando.ocupado}, configurações ${JSON.stringify(comando.configuracoes)}`);
  console.log(`${nome} | abertos ${JSON.stringify(resultado.acoes.abertos)}, trancar ${JSON.stringify(resultado.acoes.trancar)}`);
}

function principal() {
  conferirAsDuasArvores();
  conferirAMaquina();
  const { pasta, criada } = pastaDeTrabalho();
  try {
    const main = verNaArvore('main', raizDaMain, pasta);
    const head = verNaArvore('head', raizDoHead, pasta);
    mostrar('main', main);
    mostrar('head', head);
    comparar(main, head);
    conferirAVoz(head);
    conferirAsAcoes(head);
    conferirAConexao(head);
    console.log(`PASSOU (${head.plataforma}): QR, perfil travado e destravado, voz e ações do dono iguais na main e no head`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
