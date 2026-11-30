'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ARQUIVO_DO_SERVICO = path.join('app', 'electron', 'services', 'browserFarmService.js');
const CARGA_DO_MODULO_NOVO = "require('./farm-rede')";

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

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-333-'));
  const pasta = path.join(base, 'prova-333');
  fs.mkdirSync(pasta, { recursive: true });
  return { pasta, criada: !process.env.NOVA_LOTE_DADOS && base };
}

function rodar(programa, args, opcoes) {
  const feito = spawnSync(programa, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600000, ...opcoes });
  if (feito.status !== 0) throw new Error(`${path.basename(programa)} ${args.slice(0, 2).join(' ')} saiu com ${feito.status}: ${String(feito.stderr || feito.error || '').slice(-1500)}`);
  return feito.stdout;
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

const TENTATIVAS_DO_ELECTRON = 3;
const ESPERA_DO_ELECTRON_EM_MS = 120000;

function conduzirUmaVez(raiz, dados, saida, chromium) {
  const eletron = require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));
  fs.mkdirSync(dados, { recursive: true });
  const args = [path.join(__dirname, 'condutor.js'), '--servico', path.join(raiz, ARQUIVO_DO_SERVICO), '--saida', saida, '--chromium', chromium, '--dados', dados];
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  return spawnSync(eletron, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env, timeout: ESPERA_DO_ELECTRON_EM_MS });
}

function verNaArvore(nome, raiz, pasta, chromium) {
  const saida = path.join(pasta, `${nome}.json`);
  for (let tentativa = 1; tentativa <= TENTATIVAS_DO_ELECTRON; tentativa++) {
    const feito = conduzirUmaVez(raiz, path.join(pasta, `${nome}-${tentativa}`), saida, chromium);
    const detalhe = String(feito.stderr || '').slice(-1500);
    if (feito.status === 0) return JSON.parse(fs.readFileSync(saida, 'utf8'));
    if (!feito.error || feito.error.code !== 'ETIMEDOUT') throw new Error(`${nome}: o Electron saiu com ${feito.status}: ${detalhe}`);
    console.error(`${nome}: o Electron parou de responder em ${ESPERA_DO_ELECTRON_EM_MS / 1000} s (tentativa ${tentativa}), última etapa: ${detalhe.trim().split('\n').pop()}`);
  }
  throw new Error(`${nome}: o Electron parou de responder nas ${TENTATIVAS_DO_ELECTRON} tentativas`);
}

function conferirARede({ checagens, geo, login }) {
  assert.deepStrictEqual(checagens['sem proxy'].resposta, { ok: false, error: 'No proxy configured' });
  assert.deepStrictEqual(checagens['perfil inexistente'].resposta, { ok: false, error: 'Not found' });
  assert.deepStrictEqual(geo['host:porta (FR)'].resposta, { timezone: 'Europe/Paris', lat: 48.86, lng: 2.35, country: 'FR', locale: 'fr-FR' });
  assert.deepStrictEqual(geo['host:porta (FR)'].pedidos, [{ proxy: 'livre', pedido: 'GET http://ip-api.com/json', credencial: null }]);
  assert.deepStrictEqual(geo['socks5 (gb em minúsculas)'].resposta, { timezone: 'Europe/London', lat: 51.51, lng: -0.13, country: 'gb', locale: 'en-GB' });
  assert.strictEqual(geo['proxy que não responde (3 s)'].resposta, null);
  const naPagina = nome => [login[nome].naPagina.fusoHorario, login[nome].naPagina.idioma];
  assert.deepStrictEqual(naPagina('fuso e idioma optimal pelo proxy sem senha'), ['Europe/Paris', 'fr-FR']);
  assert.deepStrictEqual(naPagina('fuso optimal pelo socks5, idioma fixo'), ['Europe/London', 'pt-BR']);
  assert.deepStrictEqual(naPagina('fuso e idioma fixos, sem consulta'), ['America/New_York', 'en-GB']);
}

const ehObjeto = valor => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: main ${JSON.stringify(main)}, head ${JSON.stringify(head)}`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap(chave => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

function resumir(grupo) {
  for (const [nome, visto] of Object.entries(grupo)) console.log(`${nome}: ${JSON.stringify(visto)}`);
}

function principal() {
  conferirAsDuasArvores();
  const { pasta, criada } = pastaDeTrabalho();
  try {
    const chromium = chromiumDaProva(pasta);
    const main = verNaArvore('main', raizDaMain, pasta, chromium);
    const head = verNaArvore('head', raizDoHead, pasta, chromium);
    Object.values(head).forEach(resumir);
    const diferencas = diferencasEntre(main, head);
    if (diferencas.length) throw new Error(`a main e o head diferem:\n${diferencas.join('\n')}`);
    conferirARede(head);
    const total = Object.values(head).reduce((soma, grupo) => soma + Object.keys(grupo).length, 0);
    console.log(`IGUAIS: main (${raizDaMain}) e head (${raizDoHead}), ${total} casos, chromium ${chromium}`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
