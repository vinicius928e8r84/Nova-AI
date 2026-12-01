'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RAIZ = path.join(__dirname, '..', '..');
const COMANDO = path.join(RAIZ, 'interface', 'aplicar-patches.py');
const BUNDLES = [
  path.join('app', 'dist', 'assets', 'index-Dun7lr2S.js'),
  path.join('interface', 'dist', 'index-Dun7lr2S.patched.js'),
];
const FONTES = [
  path.join('app', 'dist', 'index.html'),
  path.join('app', 'electron', 'preload.js'),
  path.join('app', 'electron', 'services', 'global-spoof-service.js'),
  ...BUNDLES,
];
const CANAL = /install-progress|onInstallProgress|_emitInstallStatus/;
const SEM_PYTHON = 'precisa de Python 3';

const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});

const ler = arquivo => fs.readFileSync(path.join(RAIZ, arquivo), 'utf8');

const OUVINTE_ANTIGO = [
  ['HG=F.useRef(0),$G=F.useRef(null)', 'HG=F.useRef(0),iG=F.useRef(null),$G=F.useRef(null)'],
  [';const zZ=', ',F.useCallback(()=>{iG.current&&iG.current();const K=e.virtualCam.onInstallProgress(iI=>{kl(iI),iI.phase==="complete"?(rG(!1),setTimeout(()=>fe(),1500)):iI.phase==="error"&&(rG(!1),Gl(iI.message))});iG.current=K},[]);const zZ='],
  [';const fe=', ',F.useEffect(()=>()=>{iG.current&&iG.current()},[]);const fe='],
  ['G("virtual-cam:status",e),streamChunk:', 'G("virtual-cam:status",e),onInstallProgress:e=>G("virtual-cam:install-progress",e),streamChunk:'],
];

function comOuvinteAntigo(texto) {
  return OUVINTE_ANTIGO.reduce((atual, [depois, antes]) => {
    assert.equal(atual.split(depois).length, 2, depois);
    return atual.replace(depois, () => antes);
  }, texto);
}

test('o canal virtual-cam:install-progress, o ouvinte e o emissor não existem em nenhum arquivo do app nem do bundle', () => {
  for (const arquivo of FONTES) assert.doesNotMatch(ler(arquivo), CANAL, arquivo);
});

test('o comando único tira o ouvinte de um bundle que ainda o tem e devolve o bundle de hoje, byte a byte', { skip: !python && SEM_PYTHON }, () => {
  for (const bundle of BUNDLES) {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'canal-de-instalacao-'));
    try {
      const entrada = path.join(pasta, 'entrada.js');
      const saida = path.join(pasta, 'saida.js');
      const atual = fs.readFileSync(path.join(RAIZ, bundle), 'utf8');
      fs.writeFileSync(entrada, comOuvinteAntigo(atual));
      assert.match(fs.readFileSync(entrada, 'utf8'), CANAL);
      const resposta = spawnSync(python, [COMANDO, entrada, saida], { encoding: 'utf8' });
      assert.equal(resposta.status, 0, resposta.stderr);
      assert.match(resposta.stdout, /sem-canal-de-instalacao: aplicada agora/);
      assert.ok(fs.readFileSync(saida).equals(fs.readFileSync(path.join(RAIZ, bundle))), bundle);
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  }
});
