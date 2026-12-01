'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CONDUTOR = path.join(__dirname, '..', '333', 'condutor.js');
const ARQUIVO_DO_SERVICO = path.join('app', 'electron', 'services', 'browserFarmService.js');
const ESPERA_DO_ELECTRON_EM_MS = 360000;

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raiz = path.resolve(argumento('arvore') || process.env.NOVA_LOTE_RAIZ || process.cwd());

function chromiumDaProva(pasta) {
  if (process.env.NOVA_PROVA_CHROMIUM) return process.env.NOVA_PROVA_CHROMIUM;
  const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: path.join(pasta, 'navegadores') };
  const cli = path.join(raiz, 'app', 'node_modules', 'playwright-core', 'cli.js');
  spawnSync(process.execPath, [cli, 'install', '--no-shell', 'chromium'], { env, stdio: 'ignore' });
  const descobrir = "process.stdout.write(require('playwright-core').chromium.executablePath())";
  return spawnSync(process.execPath, ['-e', descobrir], { env, encoding: 'utf8', cwd: path.join(raiz, 'app') }).stdout;
}

function conduzir(pasta, fases) {
  const eletron = require(path.join(raiz, 'app', 'node_modules', 'electron'));
  const saida = path.join(pasta, `saida-${fases}.json`);
  const args = [CONDUTOR, '--servico', path.join(raiz, ARQUIVO_DO_SERVICO), '--saida', saida, '--chromium', chromiumDaProva(pasta), '--dados', path.join(pasta, `dados-${fases}`), '--fases', fases];
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const feito = spawnSync(eletron, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env, timeout: ESPERA_DO_ELECTRON_EM_MS, killSignal: 'SIGKILL' });
  if (feito.status !== 0) throw new Error(`o Electron saiu com ${feito.status}: ${String(feito.stderr).slice(-1500)}`);
  return JSON.parse(fs.readFileSync(saida, 'utf8'));
}

const respostaDaChecagem = (checagens, nome) => checagens[nome].resposta || checagens[nome].rejeitou;

function conferirOTestarProxy({ checagens }) {
  assert.deepStrictEqual(respostaDaChecagem(checagens, 'host:porta'), { ok: true });
  assert.deepStrictEqual(respostaDaChecagem(checagens, 'socks5://host:porta'), { ok: true });
  assert.deepStrictEqual(respostaDaChecagem(checagens, 'resposta 500'), { ok: false, error: 'Bad status code: 500' });
  assert.deepStrictEqual(respostaDaChecagem(checagens, 'proxy que não responde (5 s)'), { ok: false, error: 'Connection timeout' });
  for (const nome of ['host:porta:usuário:senha', 'usuário:senha@host:porta', 'http://usuário:senha@host:porta']) {
    assert.deepStrictEqual(respostaDaChecagem(checagens, nome), { ok: true }, nome);
  }
  const semCredencial = respostaDaChecagem(checagens, 'proxy com senha sem credencial');
  assert.strictEqual(semCredencial.ok, false);
}

function conferirASenhaNaGeolocalizacao({ geo, login }) {
  for (const nome of ['host:porta:usuário:senha (DE)', 'usuário:senha@host:porta (DE)']) {
    assert.deepStrictEqual(geo[nome].resposta, { timezone: 'Europe/Berlin', lat: 52.52, lng: 13.4, country: 'DE', locale: 'de-DE' }, nome);
  }
  const pagina = login['fuso e idioma optimal pelo proxy com senha'].naPagina;
  assert.deepStrictEqual([pagina.fusoHorario, pagina.idioma], ['Europe/Berlin', 'de-DE']);
}

function principal() {
  const pasta = fs.mkdtempSync(path.join(process.env.NOVA_LOTE_DADOS || os.tmpdir(), 'nova-prova-367-'));
  try {
    const visto = { ...conduzir(pasta, 'checagens,geo'), ...conduzir(pasta, 'login') };
    for (const [nome, caso] of Object.entries(visto.checagens)) console.log(`checagem ${nome}: ${JSON.stringify(caso.resposta || caso.rejeitou)}`);
    for (const [nome, caso] of Object.entries(visto.geo)) console.log(`geo ${nome}: ${JSON.stringify(caso.resposta || caso.rejeitou)}`);
    conferirOTestarProxy(visto);
    conferirASenhaNaGeolocalizacao(visto);
    console.log(`OK: a rede da fazenda em ${raiz}`);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

principal();
