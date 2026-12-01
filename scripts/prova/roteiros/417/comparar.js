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
const NUMERO = 417;
const MENSAGEM_DE_PROGRESSO = 'prova 417: instalando o motor do celular';
const TELA_DA_CAMERA = 'câmera virtual';
const TELA_DO_CELULAR = 'controle do celular';
const TELAS = [
  { nome: TELA_DA_CAMERA, rotulo: 'CÂMERA VIRTUAL' },
  { nome: TELA_DO_CELULAR, rotulo: 'CONTROLE DO CELULAR' },
];
const CANAL_QUE_SAIU = /install-progress|onInstallProgress|_emitInstallStatus/;

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO}-`));
  const pasta = path.join(base, `prova-${NUMERO}`);
  fs.mkdirSync(pasta, { recursive: true });
  return { pasta, criada: !process.env.NOVA_LOTE_DADOS && base };
}

function rodar(programa, args, env) {
  const ambiente = { ...process.env, ...env };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  const feito = spawnSync(programa, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: TEMPO_DO_ELETRON_EM_MS, windowsHide: true, env: ambiente });
  if (feito.status !== 0) throw new Error(`${path.basename(programa)} saiu com ${feito.status}: ${String(feito.stderr || feito.error || '').slice(-1500)}\n${String(feito.stdout || '').slice(-1500)}`);
}

const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));

function verNoApp(lado, raiz, pasta) {
  const dados = path.join(pasta, `${lado}-dados`);
  const saida = path.join(pasta, `${lado}-saida`);
  const temporaria = path.join(dados, 'tmp');
  fs.mkdirSync(temporaria, { recursive: true });
  const args = [path.join(__dirname, 'condutor.js'), '--raiz', raiz, '--dados', dados, '--saida', saida, '--telas', JSON.stringify(TELAS), '--progresso', MENSAGEM_DE_PROGRESSO, '--use-mock-keychain'];
  rodar(eletron(), args, { TMPDIR: temporaria, TEMP: temporaria, TMP: temporaria });
  return JSON.parse(fs.readFileSync(path.join(saida, 'diario.json'), 'utf8'));
}

function conferirOLado(lado, diario) {
  assert.ok(diario.menu.length > 0, `${lado}: a tela principal não mostrou o menu`);
  for (const { nome, rotulo } of TELAS) assert.strictEqual(diario.telas[nome].clicou, true, `${lado}: não achei ${rotulo} no menu`);
  assert.ok(diario.telas[TELA_DA_CAMERA].acoes.includes('detect'), `${lado}: a tela da câmera virtual não pediu o detect: ${JSON.stringify(diario.telas[TELA_DA_CAMERA].acoes)}`);
  assert.strictEqual(diario.telas[TELA_DO_CELULAR].progressoNaTela, true, `${lado}: o progresso de physical-mobile:setup-progress não apareceu no controle do celular`);
  console.log(`${lado}: menu ${diario.menu.length} linhas; câmera virtual pediu ${JSON.stringify(diario.telas[TELA_DA_CAMERA].acoes)}; controle do celular mostrou "[Engine Setup] ${MENSAGEM_DE_PROGRESSO}"`);
  console.log(`${lado}: erros do console na abertura ${JSON.stringify(diario.errosDaAbertura)}; na câmera virtual ${JSON.stringify(diario.telas[TELA_DA_CAMERA].erros)}; no controle do celular ${JSON.stringify(diario.telas[TELA_DO_CELULAR].erros)}`);
}

const errosDasTelas = (diario) => TELAS.flatMap(({ nome }) => diario.telas[nome].erros);

function conferir(main, head) {
  conferirOLado('main', main);
  conferirOLado('head', head);
  assert.deepStrictEqual(head.menu, main.menu, 'o menu da main e o do head são diferentes');
  assert.ok(main.chavesDoVirtualCam.includes('onInstallProgress'), 'a main já não tinha onInstallProgress no preload');
  assert.deepStrictEqual(head.chavesDoVirtualCam, main.chavesDoVirtualCam.filter((chave) => chave !== 'onInstallProgress'));
  console.log(`preload virtualCam: main ${main.chavesDoVirtualCam.join(',')}; head ${head.chavesDoVirtualCam.join(',')}`);
  assert.deepStrictEqual(errosDasTelas(head), [], `o head deu erro no console nas telas: ${JSON.stringify(errosDasTelas(head))}`);
  assert.ok(!head.erros.some((erro) => CANAL_QUE_SAIU.test(erro)), 'o head cita o canal que saiu num erro do console');
}

function principal() {
  const { pasta, criada } = pastaDeTrabalho();
  try {
    const main = verNoApp('main', raizDaMain, pasta);
    const head = verNoApp('head', raizDoHead, pasta);
    conferir(main, head);
    console.log(`PASSOU: no app inteiro (main.js real, dados temporários) a main (${raizDaMain}) e o head (${raizDoHead}) abrem a câmera virtual e o controle do celular, o head sem erro no console, sem onInstallProgress no preload, e o progresso de instalação pelo canal physical-mobile:setup-progress aparece na tela nos dois`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
