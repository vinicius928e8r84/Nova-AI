'use strict';

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { conferir, terminar } = require('./comum');
const { garantirOPacote, prepararAsPastas } = require('./no-pacote');

const IDENTIFICADOR_DO_PACOTE = 'local.nova.ai.lote1';
const LSREGISTER = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
const AJUSTES_DA_CAMERA = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera';
const PRAZO_DO_APP_EM_MS = 120000;
const PRAZO_DE_QUEM_NAO_PERGUNTA_EM_MS = 5000;

const esquecerAPermissao = () => spawnSync('tccutil', ['reset', 'Camera', IDENTIFICADOR_DO_PACOTE]).status === 0;

function abrirPeloSistema(pacote, pasta, saida) {
  const variaveis = { NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: path.join(pasta, 'dados'), NOVA_USER_DATA: path.join(pasta, 'dados'), NOVA_LOTE1_SAIDA: saida, NOVA_LOTE1_CONDUTOR: path.join(__dirname, 'camera-no-app.js'), HOME: path.join(pasta, 'casa'), TMPDIR: path.join(pasta, 'tmp') };
  const env = Object.entries(variaveis).flatMap(([nome, valor]) => ['--env', `${nome}=${valor}`]);
  return spawn('open', ['-n', '-W', pacote.bundle, ...env, '--args', '--use-mock-keychain'], { stdio: 'ignore' });
}

function rodarComOClique(pacote, pasta, clique) {
  const saida = path.join(pasta, 'saida.json');
  fs.rmSync(saida, { force: true });
  return new Promise(resolver => {
    const app = abrirPeloSistema(pacote, pasta, saida);
    const limite = setTimeout(() => app.kill(), PRAZO_DO_APP_EM_MS);
    app.on('close', () => {
      clearTimeout(limite);
      resolver(fs.existsSync(saida) ? JSON.parse(fs.readFileSync(saida, 'utf8')) : null);
    });
    if (clique) spawnSync('osascript', [path.join(__dirname, 'clicar-no-dialogo.applescript'), clique], { timeout: 40000 });
  });
}

const resumo = lido => (lido ? `${lido.antes} -> ${lido.depois}, resposta ${JSON.stringify(lido.resposta)}, ${lido.duracaoEmMs} ms` : 'o app não respondeu');
const estadoDoPedido = (lido, antes, estado) => Boolean(lido) && lido.antes === antes && lido.resposta.estado === estado;
const semAjustes = lido => lido.ajustesPedidos.length === 0;
const abriuSoOsAjustes = lido => lido.ajustesPedidos.length === 1 && lido.ajustesPedidos[0] === AJUSTES_DA_CAMERA;
const respondeuRapido = lido => lido.duracaoEmMs < PRAZO_DE_QUEM_NAO_PERGUNTA_EM_MS;
const abriuAjustesSemPerguntar = lido => abriuSoOsAjustes(lido) && respondeuRapido(lido);

async function provarANegativa(pacote, pasta) {
  const pergunta = await rodarComOClique(pacote, pasta, 'negar');
  conferir('não determinada: o sistema pergunta e a recusa volta como negada', estadoDoPedido(pergunta, 'not-determined', 'denied') && semAjustes(pergunta), resumo(pergunta));
  const negada = await rodarComOClique(pacote, pasta, null);
  conferir('negada: abre os ajustes da câmera e não pergunta de novo', estadoDoPedido(negada, 'denied', 'denied') && abriuAjustesSemPerguntar(negada), resumo(negada));
}

async function provarAConcessao(pacote, pasta) {
  const concedida = await rodarComOClique(pacote, pasta, 'permitir');
  conferir('não determinada: o sistema pergunta e o aceite volta como concedida', estadoDoPedido(concedida, 'not-determined', 'granted'), resumo(concedida));
  const aberta = await rodarComOClique(pacote, pasta, null);
  conferir('concedida: abre direto, sem pergunta e sem ajustes', estadoDoPedido(aberta, 'granted', 'granted') && semAjustes(aberta), resumo(aberta));
}

async function provarOsTresEstados() {
  const pacote = garantirOPacote();
  const pasta = prepararAsPastas();
  try {
    spawnSync(LSREGISTER, ['-f', pacote.bundle]);
    conferir('o tccutil esquece a permissão só do pacote de prova', esquecerAPermissao(), IDENTIFICADOR_DO_PACOTE);
    await provarANegativa(pacote, pasta);
    esquecerAPermissao();
    await provarAConcessao(pacote, pasta);
  } finally {
    esquecerAPermissao();
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

terminar(provarOsTresEstados);
