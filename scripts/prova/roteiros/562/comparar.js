'use strict';

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { problemasDaComparacao, resumoDaComparacao } = require('./conferir');

const NUMERO = 562;
const TEMPO_DO_ELETRON_EM_MS = 960000;
const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));
const semTela = () => process.platform === 'linux' && !process.env.DISPLAY;

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO}-`));
  const pasta = path.join(base, `prova-${NUMERO}-controle-do-celular`);
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function distDaMain(pasta) {
  if (process.env.NOVA_PROVA_MAIN) return path.join(path.resolve(process.env.NOVA_PROVA_MAIN), 'app', 'dist');
  const destino = path.join(pasta, 'main');
  fs.mkdirSync(destino, { recursive: true });
  const pacote = spawnSync('git', ['archive', 'origin/main', 'app/dist'], { cwd: raizDoHead, maxBuffer: 256 * 1024 * 1024 });
  if (pacote.status !== 0) throw new Error(`não consegui tirar o app/dist da origin/main: ${String(pacote.stderr)}`);
  const extraido = spawnSync('tar', ['-x', '-C', destino], { input: pacote.stdout });
  if (extraido.status !== 0) throw new Error(`não consegui abrir o app/dist da origin/main: ${String(extraido.stderr)}`);
  return path.join(destino, 'app', 'dist');
}

function comandoDoEletron(args) {
  const completos = [...args, '--use-mock-keychain', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])];
  return semTela() ? ['xvfb-run', ['-a', eletron(), ...completos]] : [eletron(), completos];
}

function rodarOEletron(args) {
  const ambiente = { ...process.env };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  const [programa, argumentos] = comandoDoEletron(args);
  return new Promise((resolver, rejeitar) => {
    const filho = spawn(programa, argumentos, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: ambiente });
    const saida = [];
    filho.stdout.on('data', (pedaco) => saida.push(pedaco));
    filho.stderr.on('data', (pedaco) => saida.push(pedaco));
    const prazo = setTimeout(() => filho.kill(), TEMPO_DO_ELETRON_EM_MS);
    filho.on('error', rejeitar);
    filho.on('close', (codigo) => {
      clearTimeout(prazo);
      if (codigo === 0) return resolver();
      rejeitar(new Error(`o Electron saiu com ${codigo}: ${Buffer.concat(saida).toString('utf8').slice(-2500)}`));
    });
  });
}

async function verNoApp({ lado, dist, pasta }) {
  const saida = path.join(pasta, 'saida');
  const args = [path.join(__dirname, 'condutor.js'), '--dist', dist, '--dados', path.join(pasta, `${lado}-dados`), '--saida', saida, '--lado', lado];
  await rodarOEletron(args);
  return JSON.parse(fs.readFileSync(path.join(saida, `${lado}-diario.json`), 'utf8'));
}

async function principal() {
  const pasta = pastaDeTrabalho();
  const [antes, depois] = await Promise.all([
    verNoApp({ lado: 'main', dist: distDaMain(pasta), pasta }),
    verNoApp({ lado: 'head', dist: path.join(raizDoHead, 'app', 'dist'), pasta }),
  ]);
  for (const linha of resumoDaComparacao(antes, depois)) console.log(linha);
  const problemas = problemasDaComparacao(antes, depois);
  const fotos = path.join(pasta, 'saida');
  if (problemas.length) {
    console.error(`REPROVOU (${problemas.length}):\n- ${problemas.join('\n- ')}\ndiários e capturas em ${fotos}`);
    process.exitCode = 1;
    return;
  }
  console.log(`PASSOU: o Controle do Celular abre no palco anil, cada aba (Dispositivos, Controles, Aplicativos, Navegador, Identidade simulada e Sequestro de câmera, no iPhone e no Android) tem os campos e botões da main, os que respondiam na main respondem igual, e "← Painel" e Esc voltam ao painel; diários e capturas em ${fotos}`);
}

principal().catch((erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exitCode = 1;
});
