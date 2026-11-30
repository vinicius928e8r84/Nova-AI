'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const MODULO_NOVO = path.join('app', 'electron', 'main.janela.js');
const ICONE_DO_REPOSITORIO = path.join('app', 'public', 'nova-icon.png');
const PRAZO_DO_APP_EM_MS = 300000;
const ESPERA_PELOS_FILHOS_EM_MS = 10000;
const PRIMEIRA_PORTA_TENTADA = 47100;
const PORTAS_TENTADAS = 200;
const PREFIXOS_DO_REGISTRO = ['[Nova]', 'Production server', '[SMOKE-', '[Shutdown]', '[SYSTEM-WAKEUP]', '[TestInstance]'];
const FIM_DO_MENU_DA_BANDEJA = ['Nova AI — Mostrar Janela', 'Ocultar Janela', 'separator', 'Sair do Nova'];
const ENDERECO_NA_PORTA_SEGUINTE = 'http://localhost:<porta seguinte>/index.html';

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const PACOTE_DO_ELETRON = path.join(raizDoHead, 'app', 'node_modules', 'electron');

function conferirAsDuasArvores() {
  if (fs.existsSync(path.join(raizDaMain, MODULO_NOVO))) throw new Error(`${raizDaMain} já tem o corte: não é a main de antes`);
  if (!fs.existsSync(path.join(raizDoHead, MODULO_NOVO))) throw new Error(`${raizDoHead} não tem o corte`);
}

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || os.tmpdir();
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, 'prova-350-'));
}

function escutar(porta) {
  return new Promise(resolver => {
    const servidor = net.createServer();
    servidor.once('error', () => resolver(null));
    servidor.listen(porta, '127.0.0.1', () => resolver(servidor));
  });
}

const fechar = servidor => new Promise(resolver => servidor.close(resolver));

async function ocuparUmaPortaComASeguinteLivre() {
  for (let porta = PRIMEIRA_PORTA_TENTADA; porta < PRIMEIRA_PORTA_TENTADA + PORTAS_TENTADAS; porta += 2) {
    const ocupada = await escutar(porta);
    const seguinte = ocupada && await escutar(porta + 1);
    if (seguinte) {
      await fechar(seguinte);
      return { porta, ocupada };
    }
    if (ocupada) await fechar(ocupada);
  }
  throw new Error('nenhuma porta livre com a seguinte também livre');
}

function ambienteDoApp({ dados, porta }, saida, fase) {
  const env = {
    ...process.env,
    NOVA_SMOKE_TEST: '1',
    NOVA_SMOKE_DIR: dados,
    NOVA_TEST_PORT: String(porta),
    NOVA_PROVA_350_SAIDA: saida,
    NOVA_PROVA_350_FASE: fase,
    NOVA_PROVA_350_ICONE: path.join(raizDoHead, ICONE_DO_REPOSITORIO),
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

const doRegistro = linha => PREFIXOS_DO_REGISTRO.some(prefixo => linha.startsWith(prefixo));

function rodarUmaFase(raiz, mesa, fase) {
  const saida = path.join(mesa.pasta, `${mesa.nome}-${fase}.json`);
  const eletron = require(PACOTE_DO_ELETRON);
  const args = ['--require', path.join(__dirname, 'condutor.js'), '.', '--use-mock-keychain'];
  const feito = spawnSync(eletron, args, { cwd: path.join(raiz, 'app'), env: ambienteDoApp(mesa, saida, fase), encoding: 'utf8', timeout: PRAZO_DO_APP_EM_MS, maxBuffer: 64 * 1024 * 1024 });
  if (!fs.existsSync(saida)) throw new Error(`o app da ${mesa.nome} (${fase}) saiu com ${feito.status} sem resultado: ${String(feito.stderr || feito.error || '').slice(-3000)}`);
  const resultado = JSON.parse(fs.readFileSync(saida, 'utf8'));
  const sobras = esperarOsFilhos(resultado.filhos);
  const registro = String(feito.stdout).split(/\r?\n/).map(linha => linha.trim()).filter(doRegistro).sort();
  const { filhos, encerramentoPedidoEm, ...resto } = resultado;
  return {
    ...resto,
    saiuCom: feito.status,
    nomesDosFilhos: [...new Set(filhos.map(({ nome }) => nome))].sort(),
    sobras: sobras.map(({ nome }) => nome),
    registro,
  };
}

function apagarOResultadoDaFumaca(dados) {
  for (const arquivo of ['result.json', 'screen.png']) fs.rmSync(path.join(dados, arquivo), { force: true });
}

const comoOSistemaVe = (caminho, marca) => [[fs.realpathSync(caminho), marca], [caminho, marca]];

function trocarOsCaminhos(valor, trocas) {
  if (typeof valor === 'string') return trocas.reduce((texto, [de, para]) => texto.split(de).join(para), valor);
  if (Array.isArray(valor)) return valor.map(item => trocarOsCaminhos(item, trocas));
  if (valor === null || typeof valor !== 'object') return valor;
  return Object.fromEntries(Object.entries(valor).map(([chave, item]) => [chave, trocarOsCaminhos(item, trocas)]));
}

function abrirOApp(nome, raiz, { pasta, porta }) {
  const dados = path.join(pasta, nome);
  fs.mkdirSync(dados, { recursive: true });
  const mesa = { nome, pasta, dados, porta };
  const primeira = rodarUmaFase(raiz, mesa, 'primeira');
  apagarOResultadoDaFumaca(dados);
  const reabertura = rodarUmaFase(raiz, mesa, 'reabertura');
  const trocas = [
    [`localhost:${porta + 1}`, 'localhost:<porta seguinte>'],
    ...comoOSistemaVe(PACOTE_DO_ELETRON, '<eletron>'), ...comoOSistemaVe(dados, '<dados>'), ...comoOSistemaVe(raiz, '<raiz>'),
  ];
  return trocarOsCaminhos({ primeira: semOQueMudaComOTempo(primeira), reabertura: semOQueMudaComOTempo(reabertura) }, trocas);
}

const semNumeros = texto => texto.replace(/\d+([.,:]\d+)*/g, '#');

const semALinhaCortada = texto => texto.split('\n').slice(0, -1).join('\n');

function semOQueMudaComOTempo(fase) {
  const fumaca = { ...fase.fumaca, text: semALinhaCortada(semNumeros(fase.fumaca.text)) };
  const registro = fase.registro.map(linha => (linha.startsWith('[SMOKE-PASS]') ? '[SMOKE-PASS] (o mesmo do result.json)' : linha));
  return { ...fase, fumaca, registro };
}

function trechoQueDifere(main, head) {
  let inicio = 0;
  while (main[inicio] === head[inicio]) inicio += 1;
  const desde = Math.max(0, inicio - 60);
  return `a partir do caractere ${inicio}: main ${main.slice(desde, inicio + 180)}, head ${head.slice(desde, inicio + 180)}`;
}

const ehObjeto = valor => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: ${trechoQueDifere(JSON.stringify(main), JSON.stringify(head))}`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap(chave => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

function conferirAAbertura({ abertura, fumaca, saiuCom, sobras, registro }) {
  assert.strictEqual(abertura.aoCarregar.endereco, ENDERECO_NA_PORTA_SEGUINTE);
  assert.deepStrictEqual([abertura.aoCarregar.janelas, abertura.aoCarregar.visivel], [1, true]);
  assert.deepStrictEqual([abertura.depoisDoPrimeiroPlano.maximizada, abertura.depoisDoPrimeiroPlano.sempreNaFrente], [true, false]);
  assert.deepStrictEqual([abertura.servidor['/'].status, abertura.servidor['/'].tipo], [200, 'text/html']);
  assert.deepStrictEqual(abertura.servidor['/rota/que/nao/existe'], abertura.servidor['/']);
  assert.deepStrictEqual([fumaca.api, fumaca.telaComBytes, fumaca.rootChildren > 0], ['object', true, true]);
  assert.strictEqual(saiuCom, 0);
  assert.deepStrictEqual(sobras, []);
  assert.ok(registro.includes('[Nova] System tray icon created.'), 'a bandeja não registrou a criação');
  assert.ok(registro.includes('Production server running at http://localhost:<porta seguinte>'), 'o servidor local não subiu na porta seguinte');
}

function conferirOHead({ primeira, reabertura }) {
  conferirAAbertura(primeira);
  conferirAAbertura(reabertura);
  assert.strictEqual(primeira.minimizada.minimizada, true);
  const { segundaInstancia, bandeja } = primeira;
  assert.deepStrictEqual([segundaInstancia.segunda.saiuCom, segundaInstancia.eventos, segundaInstancia.janela.minimizada], [0, 1, false]);
  assert.strictEqual(bandeja.bandeja.dica, 'Nova AI');
  assert.deepStrictEqual(bandeja.bandeja.menu.slice(-FIM_DO_MENU_DA_BANDEJA.length), FIM_DO_MENU_DA_BANDEJA);
  assert.deepStrictEqual([bandeja.oculta.visivel, bandeja.depoisDoActivate.visivel, bandeja.depoisDoActivate.janelas, bandeja.eventosActivate], [false, false, 1, 1]);
  assert.deepStrictEqual([bandeja.reaberta.visivel, bandeja.reaberta.maximizada], [true, true]);
}

function resumir({ primeira, reabertura }) {
  const { abertura, segundaInstancia, bandeja } = primeira;
  return [
    `plataforma ${primeira.plataforma}; abre em ${abertura.aoCarregar.endereco} (a porta pedida estava ocupada), título ${JSON.stringify(abertura.aoCarregar.titulo)}`,
    `ao carregar ${JSON.stringify(abertura.aoCarregar)}; depois de 3,5 s ${JSON.stringify(abertura.depoisDoPrimeiroPlano)}`,
    `servidor local ${JSON.stringify(abertura.servidor)}`,
    `teste de fumaça: título ${JSON.stringify(primeira.fumaca.title)}, api ${primeira.fumaca.api}, ${primeira.fumaca.rootChildren} filhos no root`,
    `minimizada ${JSON.stringify(primeira.minimizada)}; segunda instância ${JSON.stringify(segundaInstancia)}`,
    `bandeja ${JSON.stringify(bandeja.bandeja)}; oculta ${JSON.stringify(bandeja.oculta)}; activate ${JSON.stringify(bandeja.depoisDoActivate)}; clique ${JSON.stringify(bandeja.reaberta)}`,
    `fechar a janela: saiu com ${primeira.saiuCom}, filhos ${JSON.stringify(primeira.nomesDosFilhos)}, sobraram ${primeira.sobras.length}`,
    `reabrir e sair pela bandeja: abre em ${reabertura.abertura.aoCarregar.endereco}, saiu com ${reabertura.saiuCom}, sobraram ${reabertura.sobras.length}`,
    ...primeira.registro.map(linha => `registro: ${linha.slice(0, 200)}`),
  ];
}

async function principal() {
  conferirAsDuasArvores();
  const pasta = pastaDeTrabalho();
  const { porta, ocupada } = await ocuparUmaPortaComASeguinteLivre();
  try {
    const main = abrirOApp('main', raizDaMain, { pasta, porta });
    const head = abrirOApp('head', raizDoHead, { pasta, porta });
    const diferencas = diferencasEntre(main, head);
    if (diferencas.length) throw new Error(`a main e o head diferem:\n${diferencas.join('\n')}`);
    conferirOHead(head);
    for (const linha of resumir(head)) console.log(linha);
    console.log(`IGUAIS: main (${raizDaMain}) e head (${raizDoHead})`);
  } finally {
    await fechar(ocupada);
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

principal().catch(erro => {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exitCode = 1;
});
