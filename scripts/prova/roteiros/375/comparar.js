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

const NUMERO = 375;
const SONDAS = path.join(__dirname, 'sondas.js');
const SEM_HANDLER = /No handler registered for 'spoofer:set-language'/;
const PEDE_CONFIRMACAO = { success: false, precisaConfirmar: true, error: 'confirmar antes de aplicar no aparelho inteiro' };
const IDIOMA_INVALIDO = { success: false, error: 'idioma inválido: informe algo como pt-BR ou en-US' };

const respostaDe = (diario, nome) => diario.sondas[nome];
const semAvisos = (resposta) => semOsCampos(resposta.ok, 'avisos');

function conferirOApp(main, head) {
  for (const nome of ['language sem confirmar', 'language inválido', 'sem language', 'domínio inválido']) conferirIguais(nome, respostaDe(main, nome), respostaDe(head, nome));
  assert.deepStrictEqual(semAvisos(respostaDe(head, 'language sem confirmar')), PEDE_CONFIRMACAO);
  assert.deepStrictEqual(respostaDe(head, 'language inválido').ok, IDIOMA_INVALIDO);
  assert.deepStrictEqual(respostaDe(head, 'sem language').ok, IDIOMA_INVALIDO);
  assert.deepStrictEqual(respostaDe(head, 'domínio inválido').ok, { success: false, error: 'domínio inválido' });
  assert.deepStrictEqual(semAvisos(respostaDe(main, 'o nome antigo tag')), PEDE_CONFIRMACAO);
  assert.deepStrictEqual(respostaDe(head, 'o nome antigo tag').ok, IDIOMA_INVALIDO);
  assert.deepStrictEqual(semAvisos(respostaDe(main, 'o canal alias set-language')), PEDE_CONFIRMACAO);
  assert.match(respostaDe(head, 'o canal alias set-language').erro, SEM_HANDLER);
  console.log(`tag: main ${JSON.stringify(semAvisos(respostaDe(main, 'o nome antigo tag')))}; head ${JSON.stringify(respostaDe(head, 'o nome antigo tag').ok)}`);
  console.log(`set-language: main ${JSON.stringify(semAvisos(respostaDe(main, 'o canal alias set-language')))}; head ${respostaDe(head, 'o canal alias set-language').erro}`);
  conferirOCanalQueSaiu(main, head, { handle: ['spoofer:set-language'] });
}

function principal() {
  const { pasta, criada } = pastaDeTrabalho(NUMERO);
  try {
    conferirOApp(verNoApp({ lado: 'main', raiz: raizDaMain, pasta, sondas: SONDAS }), verNoApp({ lado: 'head', raiz: raizDoHead, pasta, sondas: SONDAS }));
    console.log(`PASSOU: no app inteiro (main.js real, dados temporários) a main (${raizDaMain}) e o head (${raizDoHead}) respondem igual ao pedido por language, e só o head recusa tag e o canal set-language; nenhum pedido chegou ao iPhone`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
