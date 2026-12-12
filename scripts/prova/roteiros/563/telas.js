'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { problemasDoDiario, resumoDoDiario } = require('./conferir');

const NUMERO = 563;
const TEMPO_DO_ELETRON_EM_MS = 360000;
const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));
const semTela = () => process.platform === 'linux' && !process.env.DISPLAY;

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO}-`));
  const pasta = path.join(base, `prova-${NUMERO}-telas`);
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function rodarOEletron(pasta) {
  const semCaixaDeAreia = process.platform === 'linux' ? ['--no-sandbox'] : [];
  const args = [path.join(__dirname, 'condutor.js'), '--dist', path.join(raizDoHead, 'app', 'dist'), '--dados', path.join(pasta, 'dados'), '--saida', path.join(pasta, 'fotos'), '--use-mock-keychain', ...semCaixaDeAreia];
  const [programa, argumentos] = semTela() ? ['xvfb-run', ['-a', eletron(), ...args]] : [eletron(), args];
  const ambiente = { ...process.env };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  return new Promise((resolver, rejeitar) => {
    const filho = spawn(programa, argumentos, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: ambiente });
    const saida = [];
    filho.stdout.on('data', (pedaco) => saida.push(pedaco));
    filho.stderr.on('data', (pedaco) => saida.push(pedaco));
    const prazo = setTimeout(() => filho.kill(), TEMPO_DO_ELETRON_EM_MS);
    filho.on('error', rejeitar);
    filho.on('close', (codigo) => {
      clearTimeout(prazo);
      resolver({ codigo, saida: Buffer.concat(saida).toString('utf8') });
    });
  });
}

async function principal() {
  const pasta = pastaDeTrabalho();
  const { codigo, saida } = await rodarOEletron(pasta);
  const arquivoDoDiario = path.join(pasta, 'fotos', 'diario.json');
  if (!fs.existsSync(arquivoDoDiario)) throw new Error(`o Electron saiu com ${codigo} sem diário: ${saida.slice(-2500)}`);
  const diario = JSON.parse(fs.readFileSync(arquivoDoDiario, 'utf8'));
  const problemas = problemasDoDiario(diario);
  if (codigo !== 0 && !problemas.length) problemas.push(`o Electron saiu com ${codigo}: ${saida.slice(-2500)}`);
  if (problemas.length) {
    console.error(`REPROVOU (${problemas.length}):\n- ${problemas.join('\n- ')}\ndiário: ${arquivoDoDiario}`);
    process.exitCode = 1;
    return;
  }
  for (const linha of resumoDoDiario(diario)) console.log(linha);
  console.log(`PASSOU: Fazenda e Ajustes no Electron ${diario.eletron} (${diario.plataforma}); diário em ${arquivoDoDiario}`);
}

principal().catch((erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exitCode = 1;
});
