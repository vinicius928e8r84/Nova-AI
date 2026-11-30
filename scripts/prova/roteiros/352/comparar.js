'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ARQUIVO_DO_SERVICO = path.join('app', 'electron', 'services', 'browserFarmService.js');
const MODULO_NOVO = path.join('app', 'electron', 'services', 'farm-corrida.js');
const EMAIL_DA_PAGINA = 'conta.da.prova@exemplo.test';
const PERFIS_DA_PROVA = ['perfil_a', 'perfil_b', 'perfil_c'];

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));

function conferirAsDuasArvores() {
  if (fs.existsSync(path.join(raizDaMain, MODULO_NOVO))) throw new Error(`${raizDaMain} já tem o corte: não é a main de antes`);
  if (!fs.existsSync(path.join(raizDoHead, MODULO_NOVO))) throw new Error(`${raizDoHead} não tem o corte`);
}

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-352-'));
  const pasta = path.join(base, 'prova-352');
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

const TENTATIVAS_DO_ELECTRON = 2;
const ESPERA_DO_ELECTRON_EM_MS = 210000;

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

const ehObjeto = valor => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: main ${JSON.stringify(main)}, head ${JSON.stringify(head)}`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap(chave => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

const cenarioDe = (resultado, comeco) => Object.entries(resultado.cenarios).find(([nome]) => nome.startsWith(comeco))[1];

const statusDe = cenario => Object.fromEntries(cenario.perfis.map(perfil => [perfil.id, perfil.status]));

function conferirOsTresPerfis(cenario) {
  assert.strictEqual(cenario.acabou, true);
  assert.deepStrictEqual(statusDe(cenario), { perfil_a: 'success', perfil_b: 'success', perfil_c: 'success' });
  assert.ok(cenario.perfis.every(perfil => perfil.temData && perfil.email === EMAIL_DA_PAGINA));
  assert.deepStrictEqual(cenario.cliques, PERFIS_DA_PROVA);
  assert.deepStrictEqual(cenario.eventos.canais.map(evento => JSON.parse(evento).canal), ['farm:started', 'farm:batch-start', 'farm:batch-start', 'farm:completed']);
  assert.deepStrictEqual(cenario.eventos.sistema.slice(1, 6), ['info: ═══ BATCH 1/2 — 2 profiles ═══', 'success: ═══ BATCH 1 COMPLETE — RAM freed ═══', 'info: ⏱ Next batch in 1s...', 'info: ═══ BATCH 2/2 — 1 profiles ═══', 'success: ═══ BATCH 2 COMPLETE — RAM freed ═══']);
  assert.strictEqual(cenario.eventos.sistema[6], 'success: 🏁 Farm complete!');
  assert.ok(cenario.eventos.porPerfil.perfil_c.includes('success: Detected email/login: conta.da.prova@exemplo.test'));
  assert.ok(cenario.eventos.porPerfil.perfil_a.includes('success: Detected email: conta.da.prova@exemplo.test'));
  assert.deepStrictEqual(cenario.janelas.map(janela => janela.titulo), ['[Farm Running] Perfil C']);
  assert.deepStrictEqual([cenario.contextos, cenario.janelasAbertas, cenario.emUso, cenario.rodando], [[], [], [], false]);
}

function conferirAParada(cenario) {
  assert.strictEqual(cenario.acabou, true);
  assert.deepStrictEqual(cenario.cliques, []);
  assert.ok(cenario.eventos.sistema.includes('warn: ⏹ Farm stopped by user'));
  assert.ok(!cenario.eventos.sistema.includes('success: 🏁 Farm complete!'));
  assert.deepStrictEqual(JSON.parse(cenario.eventos.canais.at(-1)), { canal: 'farm:completed', stopped: true });
  assert.deepStrictEqual([cenario.contextos, cenario.janelasAbertas, cenario.emUso, cenario.rodando], [[], [], [], false]);
}

function conferirAsDuasCorridas(cenario) {
  assert.strictEqual(cenario.acabou, true);
  assert.strictEqual(cenario.eventos.sistema.filter(fala => fala.includes('Farm started')).length, 2);
  assert.strictEqual(cenario.eventos.sistema.filter(fala => fala.includes('Farm complete!')).length, 1);
  assert.deepStrictEqual(cenario.cliques, ['perfil_c']);
  assert.deepStrictEqual(JSON.parse(cenario.eventos.canais.at(-1)), { canal: 'farm:completed', stopped: false });
  assert.deepStrictEqual([cenario.contextos, cenario.janelasAbertas, cenario.emUso, cenario.rodando], [[], [], [], false]);
}

function conferirOPedidoRecusado(cenario) {
  assert.deepStrictEqual(cenario.eventos.sistema, ['error: ❌ No target URL set! Please enter a URL in the Target URL field.']);
  assert.deepStrictEqual(cenario.eventos.canais, []);
  assert.deepStrictEqual(cenario.cliques, []);
}

function conferirOHead(head) {
  conferirOsTresPerfis(cenarioDe(head, 'três perfis'));
  conferirAParada(cenarioDe(head, 'parar no meio'));
  conferirAsDuasCorridas(cenarioDe(head, 'duas corridas'));
  conferirOPedidoRecusado(cenarioDe(head, 'pedido sem endereço'));
}

function resumir({ cenarios }) {
  for (const [nome, visto] of Object.entries(cenarios)) console.log(`${nome}: ${JSON.stringify({ ...visto, eventos: visto.eventos.sistema }).slice(0, 700)}`);
}

function principal() {
  conferirAsDuasArvores();
  const { pasta, criada } = pastaDeTrabalho();
  try {
    const chromium = chromiumDaProva(pasta);
    const main = verNaArvore('main', raizDaMain, pasta, chromium);
    const head = verNaArvore('head', raizDoHead, pasta, chromium);
    resumir(head);
    const diferencas = diferencasEntre(main, head);
    if (diferencas.length) throw new Error(`a main e o head diferem:\n${diferencas.join('\n')}`);
    conferirOHead(head);
    console.log(`IGUAIS: main (${raizDaMain}) e head (${raizDoHead}), ${Object.keys(head.cenarios).length} cenários, ${head.lancamentos.length} lançamentos do Chrome, chromium ${chromium}`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
