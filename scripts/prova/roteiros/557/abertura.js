'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { problemasDoDiario, resumoDoDiario } = require('./conferir');

const NUMERO = 557;
const TEMPO_DO_ELETRON_EM_MS = 300000;
const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO}-`));
  const pasta = path.join(base, `prova-${NUMERO}-abertura`);
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function ambienteDoApp(pasta) {
  const casa = path.join(pasta, 'casa');
  const temporaria = path.join(pasta, 'tmp');
  fs.mkdirSync(casa, { recursive: true });
  fs.mkdirSync(temporaria, { recursive: true });
  const ambiente = { ...process.env, HOME: casa, USERPROFILE: casa, TMPDIR: temporaria, TEMP: temporaria, TMP: temporaria, NOVA_PROVA_DADOS: path.join(pasta, 'dados'), NOVA_PROVA_SAIDA: path.join(pasta, 'saida') };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  delete ambiente.GEMINI_API_KEY;
  return ambiente;
}

function rodarOEletron(ambiente) {
  const semCaixaDeAreia = process.platform === 'linux' ? ['--no-sandbox'] : [];
  const args = [...semCaixaDeAreia, '--require', path.join(__dirname, 'condutor.js'), path.join(raizDoHead, 'app'), '--use-mock-keychain'];
  return new Promise((resolver, rejeitar) => {
    const filho = spawn(eletron(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: ambiente });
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
  const ambiente = ambienteDoApp(pasta);
  const versaoDoPacote = JSON.parse(fs.readFileSync(path.join(raizDoHead, 'app', 'package.json'), 'utf8')).version;
  const { codigo, saida } = await rodarOEletron(ambiente);
  const arquivoDoDiario = path.join(ambiente.NOVA_PROVA_SAIDA, 'diario.json');
  if (!fs.existsSync(arquivoDoDiario)) throw new Error(`o Electron saiu com ${codigo} sem diário: ${saida.slice(-2500)}`);
  const diario = JSON.parse(fs.readFileSync(arquivoDoDiario, 'utf8'));
  const problemas = problemasDoDiario(diario, versaoDoPacote);
  if (codigo !== 0 && !problemas.length) problemas.push(`o Electron saiu com ${codigo}: ${saida.slice(-2500)}`);
  if (problemas.length) {
    console.error(`REPROVOU (${problemas.length}):\n- ${problemas.join('\n- ')}\ndiário: ${arquivoDoDiario}`);
    process.exitCode = 1;
    return;
  }
  for (const linha of resumoDoDiario(diario)) console.log(linha);
  console.log(`PASSOU: abertura de ${diario.versaoDoApp} no Electron ${diario.eletron} (${diario.plataforma}); diário em ${arquivoDoDiario}`);
}

principal().catch((erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exitCode = 1;
});
