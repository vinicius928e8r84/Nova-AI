'use strict';

const path = require('path');

const RAIZ_DO_REPO = path.resolve(__dirname, '..', '..');
const PADROES = { rodadas: 5, aquecimento: 1, limite: 90000, app: path.join(RAIZ_DO_REPO, 'app'), eletron: null, saida: null, rotulo: '', commit: null, empacotado: false };
const NUMEROS = ['rodadas', 'aquecimento', 'limite'];
const TEXTOS = ['app', 'eletron', 'saida', 'rotulo', 'commit'];

function lerValor(argv, posicao, nome) {
  const valor = argv[posicao + 1];
  if (valor === undefined || valor.startsWith('--')) throw new Error(`--${nome} pede um valor`);
  return valor;
}

function lerNumero(argv, posicao, nome) {
  const numero = Number(lerValor(argv, posicao, nome));
  if (!Number.isInteger(numero) || numero < 0) throw new Error(`--${nome} pede um número inteiro, de zero para cima`);
  return numero;
}

function lerOpcao(argv, posicao, nome) {
  if (nome === 'empacotado') return { empacotado: true, avanco: 1 };
  if (NUMEROS.includes(nome)) return { [nome]: lerNumero(argv, posicao, nome), avanco: 2 };
  if (TEXTOS.includes(nome)) return { [nome]: lerValor(argv, posicao, nome), avanco: 2 };
  throw new Error(`opção desconhecida: --${nome}`);
}

function lerArgumentos(argv) {
  const opcoes = { ...PADROES };
  let posicao = 0;
  while (posicao < argv.length) {
    const atual = argv[posicao];
    if (!atual.startsWith('--')) throw new Error(`argumento inesperado: ${atual}`);
    const { avanco, ...lida } = lerOpcao(argv, posicao, atual.slice(2));
    Object.assign(opcoes, lida);
    posicao += avanco;
  }
  return conferirAsOpcoes(opcoes);
}

function conferirAsOpcoes(opcoes) {
  if (opcoes.rodadas < 1) throw new Error('--rodadas pede pelo menos 1');
  const outroCommitEmpacotado = opcoes.commit && opcoes.empacotado;
  if (outroCommitEmpacotado) throw new Error('--commit mede o app do repositório naquele commit e não vale com --empacotado');
  return opcoes;
}

module.exports = { lerArgumentos, RAIZ_DO_REPO };
