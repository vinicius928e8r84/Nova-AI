'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const MODULO_DA_JANELA = path.join('app', 'electron', 'main.janela.js');
const ICONE_DO_REPOSITORIO = path.join('app', 'public', 'nova-icon.png');
const PRAZO_DO_APP_EM_MS = 300000;
const ESPERA_PELOS_FILHOS_EM_MS = 10000;
const NOME = 'Encenario';
const FIM_DO_MENU_DA_BANDEJA = ['Encenario — Mostrar janela', 'Ocultar Janela', 'separator', 'Sair do Encenario'];
const ROTULOS_COM_O_NOME_NO_MAC = [['about', 'Sobre o Encenario'], ['hide', 'Ocultar o Encenario'], ['quit', 'Sair do Encenario']];
const NOME_ANTIGO = /\bNova\b|nova_dsktp|Assistente/i;
const PLATAFORMAS_COM_MENU_PROPRIO = ['darwin', 'win32'];

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const PACOTE_DO_ELETRON = path.join(raizDoHead, 'app', 'node_modules', 'electron');

function conferirAsDuasArvores() {
  for (const raiz of [raizDaMain, raizDoHead]) {
    if (!fs.existsSync(path.join(raiz, MODULO_DA_JANELA))) throw new Error(`${raiz} não tem ${MODULO_DA_JANELA}`);
  }
}

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || os.tmpdir();
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, 'prova-568-'));
}

function portaLivre() {
  return new Promise((resolver, rejeitar) => {
    const servidor = net.createServer();
    servidor.once('error', rejeitar);
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => resolver(port));
    });
  });
}

function ambienteDoApp(dados, porta, saida) {
  const env = {
    ...process.env,
    NOVA_SMOKE_TEST: '1',
    NOVA_SMOKE_DIR: dados,
    NOVA_TEST_PORT: String(porta),
    NOVA_PROVA_568_SAIDA: saida,
    NOVA_PROVA_568_ICONE: path.join(raizDoHead, ICONE_DO_REPOSITORIO),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_ENV;
  return env;
}

function estaVivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (erro) {
    return erro.code === 'EPERM';
  }
}

function esperarOsFilhos(filhos) {
  const limite = Date.now() + ESPERA_PELOS_FILHOS_EM_MS;
  let vivos = filhos.filter(({ pid }) => estaVivo(pid));
  while (vivos.length && Date.now() < limite) {
    spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 500)']);
    vivos = vivos.filter(({ pid }) => estaVivo(pid));
  }
  return vivos;
}

function abrirOApp(nome, raiz, pasta, porta) {
  const dados = path.join(pasta, nome);
  fs.mkdirSync(dados, { recursive: true });
  const saida = path.join(pasta, `${nome}.json`);
  const args = ['--require', path.join(__dirname, 'condutor.js'), '.', '--use-mock-keychain', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])];
  const feito = spawnSync(require(PACOTE_DO_ELETRON), args, { cwd: path.join(raiz, 'app'), env: ambienteDoApp(dados, porta, saida), encoding: 'utf8', timeout: PRAZO_DO_APP_EM_MS, maxBuffer: 64 * 1024 * 1024 });
  if (!fs.existsSync(saida)) throw new Error(`o app da ${nome} saiu com ${feito.status} sem resultado: ${String(feito.stderr || feito.error || '').slice(-3000)}`);
  const { filhos, ...resultado } = JSON.parse(fs.readFileSync(saida, 'utf8'));
  return { ...resultado, saiuCom: feito.status, sobras: esperarOsFilhos(filhos).map(({ nome: processo }) => processo) };
}

const ehTexto = rotulo => rotulo !== 'separator';

function semOsTextos({ tituloDaJanela, tituloDaPagina, bandeja, menuDoApp, ...resto }) {
  return {
    ...resto,
    bandeja: { quantas: bandeja.quantas, menu: bandeja.menu.map(rotulo => (ehTexto(rotulo) ? 'item' : rotulo)) },
    menuDoApp: menuDoApp.map(({ itens }) => itens.map(({ papel, rotulo }) => (ehTexto(rotulo) ? papel || 'item' : rotulo))),
  };
}

function textosVisiveis({ tituloDaJanela, tituloDaPagina, bandeja, menuDoApp }) {
  const doMenu = menuDoApp.flatMap(({ rotulo, itens }) => [rotulo, ...itens.map(item => item.rotulo)]);
  return [tituloDaJanela, tituloDaPagina, bandeja.dica, ...bandeja.menu, ...doMenu].filter(ehTexto);
}

function conferirOMenuDoApp({ plataforma, menuDoApp }) {
  if (!PLATAFORMAS_COM_MENU_PROPRIO.includes(plataforma)) return;
  assert.strictEqual(menuDoApp[0].rotulo, NOME);
  if (plataforma !== 'darwin') return;
  const comONome = menuDoApp[0].itens.filter(({ papel }) => ROTULOS_COM_O_NOME_NO_MAC.some(([papelComNome]) => papelComNome === papel));
  assert.deepStrictEqual(comONome.map(({ papel, rotulo }) => [papel, rotulo]), ROTULOS_COM_O_NOME_NO_MAC);
}

function conferirOHead(head) {
  assert.deepStrictEqual([head.tituloDaJanela, head.tituloDaPagina, head.bandeja.dica], [NOME, NOME, NOME]);
  assert.deepStrictEqual(head.bandeja.menu.slice(-FIM_DO_MENU_DA_BANDEJA.length), FIM_DO_MENU_DA_BANDEJA);
  conferirOMenuDoApp(head);
  assert.deepStrictEqual(textosVisiveis(head).filter(texto => NOME_ANTIGO.test(texto)), []);
  assert.deepStrictEqual([head.oculta.visivel, head.mostrada.visivel, head.mostrada.janelas], [false, true, 1]);
  assert.deepStrictEqual([head.saiuCom, head.sobras], [0, []]);
}

function resumir(nome, resultado) {
  return [
    `${nome}: plataforma ${resultado.plataforma}; título da janela ${JSON.stringify(resultado.tituloDaJanela)}; título da página ${JSON.stringify(resultado.tituloDaPagina)}`,
    `${nome}: bandeja com dica ${JSON.stringify(resultado.bandeja.dica)} e menu ${JSON.stringify(resultado.bandeja.menu)}`,
    `${nome}: menu do app ${JSON.stringify(resultado.menuDoApp.map(({ rotulo, itens }) => [rotulo, itens.map(item => item.rotulo)]))}`,
    `${nome}: ocultar pela bandeja ${JSON.stringify(resultado.oculta)}, mostrar pela bandeja ${JSON.stringify(resultado.mostrada)}; sair pela bandeja: saiu com ${resultado.saiuCom}, sobraram ${resultado.sobras.length}`,
  ];
}

async function principal() {
  conferirAsDuasArvores();
  const pasta = pastaDeTrabalho();
  try {
    const porta = await portaLivre();
    const main = abrirOApp('main', raizDaMain, pasta, porta);
    const head = abrirOApp('head', raizDoHead, pasta, porta);
    for (const linha of [...resumir('main', main), ...resumir('head', head)]) console.log(linha);
    assert.deepStrictEqual(semOsTextos(head), semOsTextos(main), 'fora os textos, a main e o head deviam se comportar igual');
    conferirOHead(head);
    console.log(`IGUAIS fora os textos; o head diz ${NOME} na janela, na página, na bandeja e no menu: main (${raizDaMain}) e head (${raizDoHead})`);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

principal().catch(erro => {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exitCode = 1;
});
