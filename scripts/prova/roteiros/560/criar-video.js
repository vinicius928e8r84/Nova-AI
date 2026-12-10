'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { TAMANHOS_EXIGIDOS, problemasDoDiario, resumoDoDiario } = require('./conferir');

const NUMERO = 560;
const TEMPO_DO_ELETRON_EM_MS = 600000;
const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raiz, 'app', 'node_modules', 'electron'));
const SEM_CAIXA_DE_AREIA = process.platform === 'linux' ? ['--no-sandbox'] : [];
const semTela = () => process.platform === 'linux' && !process.env.DISPLAY;

function pastaDaProva() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO}-`));
  const pasta = path.join(base, `prova-${NUMERO}-criar-video`);
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function conduzir(pasta) {
  const saida = path.join(pasta, 'fotos');
  const args = [path.join(__dirname, 'condutor.js'), '--dist', path.join(raiz, 'app', 'dist'), '--dados', path.join(pasta, 'dados'), '--saida', saida, '--lado', 'head', '--tamanhos', TAMANHOS_EXIGIDOS.join(','), '--use-mock-keychain', ...SEM_CAIXA_DE_AREIA];
  const [programa, argumentos] = semTela() ? ['xvfb-run', ['-a', eletron(), ...args]] : [eletron(), args];
  const ambiente = { ...process.env };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  const feito = spawnSync(programa, argumentos, { encoding: 'utf8', env: ambiente, timeout: TEMPO_DO_ELETRON_EM_MS, windowsHide: true });
  const diario = path.join(saida, 'diario-head.json');
  if (feito.status !== 0 || !fs.existsSync(diario)) return { falha: `o Electron saiu com ${feito.status}: ${String(feito.stderr || feito.error || '').slice(-2500)}`, tamanhos: [] };
  return { ...JSON.parse(fs.readFileSync(diario, 'utf8')), fotos: saida };
}

const pasta = pastaDaProva();
const diario = conduzir(pasta);
const problemas = problemasDoDiario(diario);
if (problemas.length) {
  console.error(`REPROVOU (${problemas.length}):\n- ${problemas.join('\n- ')}`);
  process.exit(1);
}
console.log(`PASSOU:\n- ${resumoDoDiario(diario).join('\n- ')}\nfotos em ${diario.fotos}`);
