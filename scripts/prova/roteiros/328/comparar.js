'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ARQUIVO_DO_SERVICO = path.join('app', 'electron', 'services', 'browserFarmService.js');
const CARGA_DO_MODULO_NOVO = "require('./farm-disfarce')";
const ESPERADO_POR_PERFIL = {
  prova_android: { platform: 'Linux aarch64', fornecedor: 'Google Inc. (Qualcomm)', nucleos: 8, memoria: '4', doNotTrack: '1' },
  prova_windows: { platform: 'Win32', fornecedor: 'Google Inc. (NVIDIA)', nucleos: 12, memoria: '16', doNotTrack: '0' },
  prova_mac: { platform: 'MacIntel', fornecedor: 'Apple Inc.' },
};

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
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-328-'));
  const pasta = path.join(base, 'prova-328');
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

function verNaArvore(nome, raiz, pasta, chromium) {
  const eletron = require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));
  const dados = path.join(pasta, nome);
  const saida = path.join(pasta, `${nome}.json`);
  fs.mkdirSync(dados, { recursive: true });
  const args = [path.join(__dirname, 'condutor.js'), '--servico', path.join(raiz, ARQUIVO_DO_SERVICO), '--saida', saida, '--chromium', chromium, '--dados', dados];
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  rodar(eletron, args, { env });
  return JSON.parse(fs.readFileSync(saida, 'utf8'));
}

function conferirODisfarce(perfis) {
  for (const [id, esperado] of Object.entries(ESPERADO_POR_PERFIL)) {
    const visto = perfis[id];
    assert.strictEqual(visto.platform, esperado.platform, `${id}: navigator.platform`);
    assert.strictEqual(visto.webdriver, 'undefined', `${id}: navigator.webdriver`);
    assert.strictEqual(visto.languages, '["en-US","en"]', `${id}: navigator.languages`);
    if (typeof visto.webgl === 'object') assert.strictEqual(visto.webgl.fornecedor, esperado.fornecedor, `${id}: fornecedor do WebGL`);
    if (esperado.nucleos) assert.strictEqual(visto.hardwareConcurrency, esperado.nucleos, `${id}: núcleos`);
    if (esperado.memoria) assert.strictEqual(visto.deviceMemory, esperado.memoria, `${id}: memória`);
    if (esperado.doNotTrack) assert.strictEqual(visto.doNotTrack, esperado.doNotTrack, `${id}: doNotTrack`);
  }
}

const ehObjeto = valor => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: main ${JSON.stringify(main)}, head ${JSON.stringify(head)}`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap(chave => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

function principal() {
  conferirAsDuasArvores();
  const { pasta, criada } = pastaDeTrabalho();
  try {
    const chromium = chromiumDaProva(pasta);
    const main = verNaArvore('main', raizDaMain, pasta, chromium);
    const head = verNaArvore('head', raizDoHead, pasta, chromium);
    for (const [id, visto] of Object.entries(head.perfis)) console.log(`${id}: ${JSON.stringify(visto)}`);
    console.log(`páginas pedidas: ${JSON.stringify(head.visitas)}`);
    const diferencas = diferencasEntre(main, head);
    if (diferencas.length) throw new Error(`a main e o head diferem:\n${diferencas.join('\n')}`);
    conferirODisfarce(head.perfis);
    console.log(`IGUAIS: main (${raizDaMain}) e head (${raizDoHead}), ${Object.keys(head.perfis).length} perfis, chromium ${chromium}`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
