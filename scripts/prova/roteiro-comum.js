'use strict';

const { usarOsArquivos } = require('./arquivos-da-maquina');

const NOME_DO_APP = 'O app abre com pasta de dados temporária (a do dono não muda)';
const NOME_DA_TELA = 'A tela principal carrega com o mesmo menu da main';
const TEMPO_DO_APP = 150000;
const RELOGIO = /^\d{2}:\d{2}:\d{2}$/;
const ESTADO_DA_CONEXAO = /^(DES)?CONECTADO$/;

function menuDe(texto) {
  const linhas = String(texto || '').split('\n').map(linha => linha.trim()).filter(Boolean);
  const fim = linhas.findIndex(linha => RELOGIO.test(linha));
  return (fim < 0 ? linhas : linhas.slice(0, fim)).filter(linha => !ESTADO_DA_CONEXAO.test(linha));
}

function lerResultado(texto) {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

async function abrirOApp(maquina, checkout, pasta) {
  const arquivos = usarOsArquivos(maquina);
  const isolado = maquina.ambienteIsolado(pasta);
  const dados = maquina.caminho.join(pasta, 'dados');
  await arquivos.criar([dados, ...Object.values(isolado)]);
  const env = { ...isolado, NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: dados };
  const execucao = await maquina.executar(['node', 'node_modules/electron/cli.js', '.', '--use-mock-keychain'], { cwd: checkout.app, env, tempo: TEMPO_DO_APP });
  const lido = await arquivos.ler(maquina.caminho.join(dados, 'result.json')).catch(() => '');
  return { codigo: execucao.codigo, resultado: lerResultado(lido), saida: `${execucao.saida}${execucao.erro}`.slice(-2000), tela: maquina.caminho.join(dados, 'screen.png') };
}

const carregou = abertura => Boolean(abertura.resultado) && abertura.codigo === 0 && abertura.resultado.rootChildren > 0 && abertura.resultado.api === 'object';

const textoDaAbertura = abertura => `saída ${abertura.codigo}\n${JSON.stringify(abertura.resultado)}\n${abertura.saida}`;

async function abrirSemMexerNosDadosDoDono(maquina, checkout, pasta) {
  const arquivos = usarOsArquivos(maquina);
  const dono = maquina.dadosDoDono(await maquina.home());
  const antes = await arquivos.alterado(dono);
  const abertura = await abrirOApp(maquina, checkout, pasta);
  return { ...abertura, donoIntacto: antes === await arquivos.alterado(dono) };
}

const menuDaAbertura = abertura => menuDe(abertura.resultado && abertura.resultado.text);

const abriuComMenu = abertura => carregou(abertura) && menuDaAbertura(abertura).length > 0;

async function abrirAMain(maquina, main, pasta) {
  const primeira = await abrirSemMexerNosDadosDoDono(maquina, main, pasta);
  return abriuComMenu(primeira) ? primeira : abrirSemMexerNosDadosDoDono(maquina, main, `${pasta}-2`);
}

const aberturaCompleta = head => carregou(head) && head.donoIntacto;

const detalheDaAbertura = head => (carregou(head) ? 'a pasta de dados do dono mudou durante a abertura (o Nova do dono pode estar aberto)' : `o app não carregou (saída ${head.codigo})`);

function itemDoApp(main, head) {
  const ok = aberturaCompleta(head);
  return { nome: NOME_DO_APP, origem: 'comum', estado: ok ? 'passou' : 'falhou', detalhe: ok ? head.resultado.title : detalheDaAbertura(head), main: textoDaAbertura(main), head: textoDaAbertura(head) };
}

function declaracaoDoMenuVale(menuMain, menuHead, menuSem, menuCom) {
  const saiDeVerdade = menuSem.every(entrada => menuMain.includes(entrada) && !menuHead.includes(entrada));
  return saiDeVerdade && menuCom.every(entrada => !menuMain.includes(entrada));
}

const ordenadas = entradas => [...entradas].sort().join('|');

function detalheDaTela(mesmo, menuMain, menuHead, { menuSem, menuCom }) {
  if (!mesmo) return `menu da main: ${menuMain.length} entradas; do head: ${menuHead.length}`;
  const tiradas = menuSem.length ? `; a PR tira de propósito: ${menuSem.join(', ')}` : '';
  const postas = menuCom.length ? `; a PR põe de propósito ${menuCom.length} entradas` : '';
  return `${menuHead.length} entradas de menu iguais${tiradas}${postas}`;
}

function itemDaTela(main, head, menuSem = [], menuCom = []) {
  const menuMain = menuDaAbertura(main);
  const menuHead = menuDaAbertura(head);
  const esperado = menuMain.filter(entrada => !menuSem.includes(entrada));
  const mantidas = menuHead.filter(entrada => menuMain.includes(entrada));
  const novas = menuHead.filter(entrada => !menuMain.includes(entrada));
  const mesmo = menuHead.length > 0 && declaracaoDoMenuVale(menuMain, menuHead, menuSem, menuCom) && esperado.join('|') === mantidas.join('|') && ordenadas(menuCom) === ordenadas(novas);
  return { nome: NOME_DA_TELA, origem: 'comum', estado: mesmo ? 'passou' : 'falhou', detalhe: detalheDaTela(mesmo, menuMain, menuHead, { menuSem, menuCom }), main: menuMain.join('\n'), head: menuHead.join('\n') };
}

const itensDoApp = (main, head, roteiro) => [itemDoApp(main, head), itemDaTela(main, head, (roteiro && roteiro.menuSem) || [], (roteiro && roteiro.menuCom) || [])];

module.exports = { abrirAMain, abrirSemMexerNosDadosDoDono, itemDaTela, itensDoApp, menuDe };
