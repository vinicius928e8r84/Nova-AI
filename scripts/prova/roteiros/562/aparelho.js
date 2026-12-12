'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PREPARO_DO_IPHONE, problemasDoAparelho } = require('./conferir');
const { eletronComAsFerramentasDoMac } = require('./recursos-do-aparelho');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const NUMERO = 562;
const TEMPO_DO_ELETRON_EM_MS = 480000;
const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));
const dadosDoNovaDoDono = () => process.env.NOVA_PROVA_DADOS_DO_DONO || path.join(os.userInfo().homedir, 'Library', 'Application Support', 'nova_dsktp');

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO}-`));
  const pasta = path.join(base, `prova-${NUMERO}-aparelho`);
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function rodarOEletron(binario, args) {
  const ambiente = { ...process.env };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  return new Promise((resolver, rejeitar) => {
    const filho = spawn(binario, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: ambiente });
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

function eletronDoApp(pasta, extra = {}) {
  if (process.platform !== 'darwin') return eletron();
  return eletronComAsFerramentasDoMac({ binarioDoEletron: eletron(), destino: path.join(pasta, 'eletron'), ...extra });
}

function preparoDoIphone() {
  if (process.platform !== 'darwin') return [];
  const arquivo = path.join(dadosDoNovaDoDono(), PREPARO_DO_IPHONE);
  if (!fs.existsSync(arquivo)) throw new Error(`o iPhone não foi preparado no Nova deste Mac (falta ${arquivo}); sem o preparo o cartão mostra "Conectar" e não "Abrir controle": prepare o aparelho pelo Conectar do Nova instalado`);
  return ['--preparo', arquivo];
}

async function verNoApp({ lado, raiz, pasta, binario }) {
  const saida = path.join(pasta, 'saida');
  await rodarOEletron(binario, [path.join(__dirname, 'condutor-do-aparelho.js'), '--raiz', raiz, '--dados', path.join(pasta, `${lado}-dados`), '--saida', saida, '--lado', lado, ...preparoDoIphone(), '--use-mock-keychain']);
  return JSON.parse(fs.readFileSync(path.join(saida, `${lado}-aparelho.json`), 'utf8'));
}

async function principal() {
  const pasta = pastaDeTrabalho();
  const binario = eletronDoApp(pasta);
  const antes = await verNoApp({ lado: 'main', raiz: raizDaMain, pasta, binario });
  const depois = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta, binario });
  const problemas = problemasDoAparelho(antes, depois);
  const fotos = path.join(pasta, 'saida');
  if (problemas.length) {
    console.error(`REPROVOU (${problemas.length}):\n- ${problemas.join('\n- ')}\ndiários e capturas em ${fotos}`);
    process.exitCode = 1;
    return;
  }
  console.log(`PASSOU: com o iPhone conectado (${depois.aparelhos.filter((aparelho) => aparelho.ios).map((aparelho) => aparelho.id).join(', ')}), o cartão mostra "Abrir controle" e as abas Dispositivos, Controles, Aplicativos, Navegador e Identidade simulada têm os campos e botões da main, ligados e à mão; capturas em ${fotos}`);
}

if (require.main === module) {
  principal().catch((erro) => {
    console.error(erro && erro.stack ? erro.stack : erro);
    process.exitCode = 1;
  });
}

module.exports = { eletronDoApp, verNoApp };
