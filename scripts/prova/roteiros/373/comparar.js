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

const NUMERO = 373;
const SONDAS = path.join(__dirname, 'sondas.js');
const ARQUIVO_DO_E2E = path.join('test', 'cam-live', 'rtmp-e2e.js');
const LINHAS_DO_E2E = [/^nb_read_frames=.*$/m, /^enviados: .*$/m, /^set-bitrate: .*$/m];

function rodarOE2e(raiz, temporaria) {
  fs.mkdirSync(temporaria, { recursive: true });
  const saida = rodar(eletron(), [path.join(raiz, ARQUIVO_DO_E2E), 'dyn', 'thr=100'], { ELECTRON_RUN_AS_NODE: '1', TMPDIR: temporaria, TEMP: temporaria, TMP: temporaria });
  return LINHAS_DO_E2E.map((linha) => (saida.match(linha) || [''])[0].trim());
}

function conferirOApp(main, head) {
  for (const nome of ['iniciar sem servidor', 'parar', 'parar sem estar no ar']) conferirIguais(nome, main.sondas[nome], head.sondas[nome]);
  conferirOCanalQueSaiu(main, head, {});
}

function conferirOLinkLento(main, head) {
  console.log(`link lento (100 kbps, bitrate dinâmico) na main, com o throttleKbps do cliente: ${main.join(' | ')}`);
  console.log(`link lento (100 kbps, bitrate dinâmico) no head, com o link-lento.palco.js de fora: ${head.join(' | ')}`);
  assert.ok(head.every(Boolean), 'o e2e do head não imprimiu as três linhas');
  assert.match(head[2], /^set-bitrate: \d+ → \d+/, 'o bitrate dinâmico não se mexeu no head');
  assert.deepStrictEqual(head, main);
}

function principal() {
  const { pasta, criada } = pastaDeTrabalho(NUMERO);
  try {
    conferirOApp(verNoApp({ lado: 'main', raiz: raizDaMain, pasta, sondas: SONDAS }), verNoApp({ lado: 'head', raiz: raizDoHead, pasta, sondas: SONDAS }));
    conferirOLinkLento(rodarOE2e(raizDaMain, path.join(pasta, 'e2e-main')), rodarOE2e(raizDoHead, path.join(pasta, 'e2e-head')));
    console.log(`PASSOU: no app inteiro (main.js real, dados temporários) a main (${raizDaMain}) e o head (${raizDoHead}) respondem igual no CAM LIVE e registram os mesmos canais; e, com um RTMP de verdade no ffmpeg e o link a 100 kbps, a main com o throttleKbps do cliente e o head com o link lento de fora recebem os mesmos quadros e trocam o bitrate do mesmo jeito`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
