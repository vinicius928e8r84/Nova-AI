'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RAIZ = path.join(__dirname, '..', '..');
const COMANDO = path.join(RAIZ, 'interface', 'aplicar-patches.py');
const BUNDLE = path.join(RAIZ, 'app', 'dist', 'assets', 'index-Dun7lr2S.js');
const SEM_PYTHON = 'precisa de Python 3';

const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});

const rodar = (...argumentos) => spawnSync(python, [COMANDO, ...argumentos], { encoding: 'utf8' });
const ancorasPorEtapa = () => JSON.parse(rodar('--ancoras').stdout);
const estragar = (texto, ancora) => texto.split(ancora).join(`§${ancora.slice(1)}`);

function rodarSobre(texto) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aplicar-patches-'));
  try {
    const entrada = path.join(pasta, 'entrada.js');
    const saida = path.join(pasta, 'saida.js');
    fs.writeFileSync(entrada, texto);
    const resposta = rodar(entrada, saida);
    return { ...resposta, saida: fs.existsSync(saida) ? fs.readFileSync(saida) : null };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

const opcoes = { skip: !python && SEM_PYTHON };
const bundle = () => fs.readFileSync(BUNDLE, 'utf8');

test('o bundle do repositório sai do comando byte a byte igual, com todas as etapas já aplicadas', opcoes, () => {
  const resposta = rodarSobre(bundle());
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.ok(resposta.saida.equals(fs.readFileSync(BUNDLE)));
  const etapas = Object.keys(ancorasPorEtapa());
  assert.equal(etapas.length, 17);
  for (const etapa of etapas) assert.match(resposta.stdout, new RegExp(`${etapa}: já aplicada`));
});

const COMMITS_DA_MAIN_SEM_A_ETAPA_SEM_ASSISTENTE = { 'antes do estoque': '06fbde4', 'com o estoque': '60f7564' };

function bundleDoHistorico(commit, caminho) {
  if (!python) return { conteudo: null, opcoes: { skip: SEM_PYTHON } };
  const resposta = spawnSync('git', ['show', `${commit}:${caminho}`], { cwd: RAIZ, maxBuffer: 64 * 1024 * 1024 });
  if (resposta.status !== 0) return { conteudo: null, opcoes: { skip: `precisa do commit ${commit} no clone` } };
  return { conteudo: resposta.stdout, opcoes: {} };
}

for (const [momento, commit] of Object.entries(COMMITS_DA_MAIN_SEM_A_ETAPA_SEM_ASSISTENTE)) {
  const { conteudo: bundleDaMain, opcoes: opcoesComHistorico } = bundleDoHistorico(commit, 'app/dist/assets/index-Dun7lr2S.js');

  test(`o bundle da main ${momento} (${commit}) sai do comando byte a byte igual ao do repositório`, opcoesComHistorico, () => {
    const resposta = rodarSobre(bundleDaMain);
    assert.equal(resposta.status, 0, resposta.stderr);
    assert.match(resposta.stdout, /sem-assistente: aplicada agora/);
    assert.ok(resposta.saida.equals(fs.readFileSync(BUNDLE)));
  });
}

const { conteudo: bundleLimpo, opcoes: opcoesDoLimpo } = bundleDoHistorico('1b45c3f', 'MAC/controle-celular-plataformas/reservas/index-Dun7lr2S.antes-20261104.js');

test('o bundle limpo do histórico (1b45c3f, antes de 04/11) passa por todas as etapas e sai sem os canais do assistente', opcoesDoLimpo, () => {
  assert.ok(bundleLimpo.includes('"get-custom-models"'));
  const resposta = rodarSobre(bundleLimpo);
  assert.equal(resposta.status, 0, resposta.stderr);
  assert.match(resposta.stdout, /sem-assistente: aplicada agora/);
  assert.ok(!resposta.saida.includes('"get-custom-models"'));
});

test('cada etapa tem ao menos duas âncoras e nenhuma se repete entre etapas', opcoes, () => {
  const todas = Object.values(ancorasPorEtapa());
  for (const ancoras of todas) assert.ok(ancoras.length >= 2);
  const planas = todas.flat();
  assert.equal(new Set(planas).size, planas.length);
});

test('uma âncora que some do bundle faz o comando falhar e dizer qual etapa e qual âncora', opcoes, () => {
  const texto = bundle();
  for (const [etapa, ancoras] of Object.entries(ancorasPorEtapa())) {
    for (const ancora of ancoras) {
      const resposta = rodarSobre(estragar(texto, ancora));
      assert.equal(resposta.status, 1, `${etapa}: ${ancora}`);
      assert.equal(resposta.saida, null);
      assert.ok(resposta.stderr.includes(`[${etapa}]`), resposta.stderr);
      assert.ok(resposta.stderr.includes(ancora), resposta.stderr);
    }
  }
});

test('etapa inteira fora do bundle com outra que depende dela aplicada falha dizendo que a âncora se perdeu', opcoes, () => {
  const { 'idioma-do-aparelho': ancoras } = ancorasPorEtapa();
  const texto = ancoras.reduce(estragar, bundle());
  const resposta = rodarSobre(texto);
  assert.equal(resposta.status, 1);
  assert.match(resposta.stderr, /\[idioma-do-aparelho\] não está no bundle, mas \[identidade-do-iphone\]/);
});

test('sem os dois caminhos o comando mostra o uso e sai com 2', opcoes, () => {
  const resposta = rodar();
  assert.equal(resposta.status, 2);
  assert.match(resposta.stderr, /uso: aplicar-patches\.py/);
});
