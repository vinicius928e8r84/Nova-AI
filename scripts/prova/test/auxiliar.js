'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const sha = letra => letra.repeat(40);
const DESCRICAO = 'Muda o botão do cartão do iPhone para mostrar Abrir controle depois do patch da interface.';
const RESULTADO_DO_APP = { title: 'Nova AI', rootChildren: 1, api: 'object', text: 'ASSISTENTE DE IA\nCAM LIVE\nDESCONECTADO\n22:50:14\nCPU' };

const corpoComProva = head => `${DESCRICAO}\nAtenção: BAIXA\n\n## Prova real\n\nPROVADO 100% REAL\nHead: ${head}\n\nAbri o app no Mac e o cartão mostrou Abrir controle nos dois lados.\n`;
const corpoComRoteiro = (itens, plataformas = 'mac') => `${DESCRICAO}\nAtenção: BAIXA\n\n## Roteiro de prova\n\nPlataformas: ${plataformas}\n\n${itens.map(([nome, comando]) => `- ${nome}: \`${comando}\``).join('\n')}\n`;
const corpoSemRoteiro = `${DESCRICAO}\nAtenção: BAIXA\n`;

function prAberta(numero, letra, corpo, extras = {}) {
  return { number: numero, title: `PR ${numero}`, headRefOid: sha(letra), body: corpo, isDraft: false, isCrossRepository: false, baseRefName: 'main', ...extras };
}

function criarGhFalso(prs, arquivos = {}) {
  const chamadas = [];
  const gh = async args => {
    chamadas.push(args);
    if (args[0] === 'repo') return JSON.stringify({ nameWithOwner: 'dono/repo' });
    if (args[1] === 'list') return JSON.stringify(prs);
    const numero = Number(args[2]);
    return JSON.stringify({ files: (arquivos[numero] || ['app/a.js']).map(caminho => ({ path: caminho })) });
  };
  return { gh, chamadas };
}

const scriptDe = argv => argv[2] || '';

const SEM_RESULTADO = { codigo: 1, saida: '', erro: 'sem result.json' };

const RESPOSTAS_DOS_SCRIPTS = {
  readFileSync: (argv, opcoes, configuracao) => (configuracao.semResultado(opcoes, argv) ? SEM_RESULTADO : { codigo: 0, saida: JSON.stringify(RESULTADO_DO_APP), erro: '' }),
  existsSync: (argv, opcoes, configuracao) => ({ codigo: configuracao.existe(argv[3]) ? 0 : 1, saida: '', erro: '' }),
  statSync: () => ({ codigo: 0, saida: '1000', erro: '' }),
};

function respostaDoNode(argv, opcoes, configuracao) {
  const chamada = Object.keys(RESPOSTAS_DOS_SCRIPTS).find(nome => scriptDe(argv).includes(nome));
  return chamada ? RESPOSTAS_DOS_SCRIPTS[chamada](argv, opcoes, configuracao) : { codigo: 0, saida: '', erro: '' };
}

const ehNode = (argv, segundo) => argv[0] === 'node' && argv[1] === segundo;

const PRONTO = { codigo: 0, saida: '', erro: '' };

const RESPOSTAS_DO_GIT = {
  'rev-parse': (argv, configuracao) => `${configuracao.commitDe(argv[2])}\n`,
  'ls-tree': (argv, configuracao) => configuracao.roteiroDe(argv[2]) ? `${argv.at(-1)}\n` : '',
  show: (argv, configuracao) => configuracao.roteiroDe(argv[2]),
};

function respostasDoGit(argv, _, configuracao) {
  const responder = argv[0] === 'git' ? RESPOSTAS_DO_GIT[argv[3]] : null;
  return responder ? { ...PRONTO, saida: responder(argv, configuracao) } : null;
}

const respostasDoNodeComScript = (argv, opcoes, configuracao) => (ehNode(argv, '-e') ? respostaDoNode(argv, opcoes, configuracao) : null);

const respostasDoApp = (argv, opcoes, configuracao) => (ehNode(argv, 'node_modules/electron/cli.js') ? { ...PRONTO, codigo: configuracao.appFalha(opcoes) ? 1 : 0 } : null);

const respostasDosItens = (argv, opcoes, configuracao) => (ehNode(argv, '--test') ? { ...PRONTO, codigo: configuracao.itemFalha(opcoes) ? 1 : 0, saida: configuracao.saidaDoItem(opcoes) } : null);

const respostasDaVersaoDoNode = (argv, _, configuracao) => (ehNode(argv, '-p') ? { ...PRONTO, saida: `${configuracao.versaoDoNode}\n` } : null);

const RESPONDEDORES = [respostasDaVersaoDoNode, respostasDoGit, respostasDoNodeComScript, respostasDoApp, respostasDosItens];

function responder(argv, opcoes, configuracao) {
  const doPrimeiro = RESPONDEDORES.map(responde => responde(argv, opcoes, configuracao)).find(Boolean);
  return doPrimeiro || PRONTO;
}

function criarMaquinaFalsa(configuracao = {}) {
  const chamadas = [];
  const travas = { travou: 0, destravou: 0 };
  const completa = { commitDe: () => sha('0'), roteiroDe: () => '', semResultado: () => false, versaoDoNode: '24.1.0', existe: () => true, appFalha: () => false, itemFalha: () => false, saidaDoItem: () => 'ok', ...configuracao };
  const maquina = {
    nome: 'mac',
    caminho: path.posix,
    pastaTemporaria: '/tmp',
    chamadas,
    travas,
    iphone: { porta: 2222, identidade: '.ssh/id', conhecidos: '.ssh/conhecidos', sudo: '.config/sudo' },
    executar: async (argv, opcoes = {}) => {
      chamadas.push({ argv, opcoes });
      return responder(argv, opcoes, completa);
    },
    home: async () => '/casa/mac',
    baixar: async (remoto, local) => fs.writeFileSync(local, `copia de ${remoto}`),
    travar: async () => { travas.travou += 1; },
    destravar: () => { travas.destravou += 1; },
    dadosDoDono: home => `${home}/dados-do-dono`,
    ambienteIsolado: pasta => ({ HOME: `${pasta}/casa`, TMPDIR: `${pasta}/tmp` }),
  };
  return maquina;
}

const pastaTemporaria = () => fs.mkdtempSync(path.join(os.tmpdir(), 'prova-lote-teste-'));

module.exports = { RESULTADO_DO_APP, corpoComProva, corpoComRoteiro, corpoSemRoteiro, criarGhFalso, criarMaquinaFalsa, pastaTemporaria, prAberta, sha };
