'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ARQUIVO_DO_SERVICO = path.join('app', 'electron', 'services', 'browserFarmService.js');
const MODULO_NOVO = path.join('app', 'electron', 'services', 'farm-login.js');
const EMAIL_DA_PAGINA = 'conta.da.prova@exemplo.test';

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
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-348-'));
  const pasta = path.join(base, 'prova-348');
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
const ESPERA_DO_ELECTRON_EM_MS = 180000;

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

const falasDo = (chamadas, perfil) => chamadas.filter(chamada => chamada.canal === 'farm:log' && chamada.perfil === perfil).map(chamada => chamada.fala);

function conferirONavegador({ navegador, chamadas }) {
  const sessao = navegador['perfil Chrome: abrir, guardar um cookie, fechar e abrir de novo'];
  assert.deepStrictEqual(sessao.primeira.resultado, { success: true });
  assert.strictEqual(sessao.depoisDeFechar.perfil.status, 'idle');
  assert.ok(falasDo(chamadas, 'perfil_sessao').includes('Login browser closed — session saved ✓'));
  assert.strictEqual(sessao.cookieFicou, true);
  assert.strictEqual(sessao.primeira.naPagina.fuso, 'America/Recife');
  const trava = navegador['trava SingletonLock deixada na pasta do perfil'];
  assert.deepStrictEqual(trava.resultado, { success: true });
  assert.strictEqual(trava.travaAntigaFicou, false);
  assert.ok(!falasDo(chamadas, 'perfil_trava').some(fala => fala.startsWith('Attempt')));
  assert.ok(falasDo(chamadas, 'perfil_padrao').includes('Launching CHROME Browser for login...'));
  const email = navegador['e-mail na página, outro perfil recusado e pedido de novo com o login aberto'];
  assert.strictEqual(email.email.achou, true);
  assert.deepStrictEqual(email.outroPerfil, { success: false, error: 'Another profile login browser is already open. Please close it first.' });
}

function conferirAJanela({ janela, chamadas }) {
  for (const [nome, visto] of Object.entries(janela)) {
    assert.deepStrictEqual(visto.resultado, { success: true }, nome);
    assert.strictEqual(visto.email.perfil.email, EMAIL_DA_PAGINA, nome);
    assert.deepStrictEqual(visto.depoisDeFechar.estado.janelas, [], nome);
  }
  assert.ok(falasDo(chamadas, 'perfil_brave').includes('Login browser closed — session saved'));
}

const ehObjeto = valor => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: main ${JSON.stringify(main)}, head ${JSON.stringify(head)}`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap(chave => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

function resumir({ navegador, janela, chamadas }) {
  for (const [nome, visto] of Object.entries({ ...navegador, ...janela })) console.log(`${nome}: ${JSON.stringify(visto).slice(0, 600)}`);
  for (const chamada of chamadas) console.log(JSON.stringify(chamada));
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
    conferirONavegador(head);
    conferirAJanela(head);
    const casos = Object.keys(head.navegador).length + Object.keys(head.janela).length;
    console.log(`IGUAIS: main (${raizDaMain}) e head (${raizDoHead}), ${casos} casos, ${head.lancamentos.length} lançamentos, ${head.chamadas.length} chamadas à janela principal, chromium ${chromium}`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
