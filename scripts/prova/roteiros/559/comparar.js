'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { JANELAS, DESTINOS, EXCECOES, nomeDaJanela, problemasDaComparacao, resumoDaComparacao } = require('./conferir');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const NUMERO = 559;
const TEMPO_DO_ELETRON_EM_MS = 660000;
const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO}-`));
  const pasta = path.join(base, `prova-${NUMERO}-painel`);
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function ambienteDoApp(dados) {
  const casa = path.join(dados, 'casa');
  const temporaria = path.join(dados, 'tmp');
  fs.mkdirSync(temporaria, { recursive: true });
  fs.mkdirSync(casa, { recursive: true });
  const ambiente = { ...process.env, HOME: casa, USERPROFILE: casa, TMPDIR: temporaria, TEMP: temporaria, TMP: temporaria };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  delete ambiente.GEMINI_API_KEY;
  return ambiente;
}

function rodarOEletron(args, ambiente) {
  return new Promise((resolver, rejeitar) => {
    const filho = spawn(eletron(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: ambiente });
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

async function verNoApp({ lado, raiz, pasta }) {
  const dados = path.join(pasta, `${lado}-dados`);
  const saida = path.join(pasta, 'saida');
  const semCaixaDeAreia = process.platform === 'linux' ? ['--no-sandbox'] : [];
  const args = [...semCaixaDeAreia, path.join(__dirname, 'condutor.js'), '--raiz', raiz, '--dados', dados, '--saida', saida, '--lado', lado, '--use-mock-keychain'];
  await rodarOEletron(args, ambienteDoApp(dados));
  const diario = path.join(saida, 'diario.json');
  const lido = JSON.parse(fs.readFileSync(diario, 'utf8'));
  fs.renameSync(diario, path.join(saida, `${lado}-diario.json`));
  return lido;
}

async function principal() {
  const pasta = pastaDeTrabalho();
  const main = await verNoApp({ lado: 'main', raiz: raizDaMain, pasta });
  const head = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta });
  for (const linha of resumoDaComparacao(head)) console.log(linha);
  const problemas = problemasDaComparacao(main, head);
  const fotos = path.join(pasta, 'saida');
  if (problemas.length) {
    console.error(`REPROVOU (${problemas.length}):\n- ${problemas.join('\n- ')}\ndiários e capturas em ${fotos}`);
    process.exitCode = 1;
    return;
  }
  const janelas = JANELAS.map(nomeDaJanela).join(' e ');
  const trocadas = EXCECOES.map(({ pr, roteiro, telas, coberturaDaMain }) => `${Object.keys(telas).join(' e ')} (a #${pr} muda de propósito${coberturaDaMain ? '' : ', também na cobertura da página'}; o conteúdo novo do roteiro ${roteiro} no lugar do texto da main)`).join('; ');
  console.log(`PASSOU: no app inteiro (main.js real no Electron ${head.eletron}, ${head.plataforma}, dados temporários, zoom em 100%), em ${janelas}, cada um dos ${DESTINOS.length} botões do painel novo, clicado com o mouse no centro (ponto conferido com elementFromPoint), abre a mesma tela que o botão de hoje da main, do mesmo jeito (mesma cobertura da página e mesmo texto), sem erro de código no console, menos ${trocadas}; capturas do painel e de cada destino em ${fotos}`);
}

principal().catch((erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exitCode = 1;
});
