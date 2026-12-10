'use strict';

const { PLATAFORMAS } = require('./roteiro-da-pr');

const AJUDA = `uso: node scripts/prova/lote.js <mac|windows> [opções]

  Acha as PRs abertas cujo head não tem prova válida, monta a main uma vez e cada head uma vez, roda o roteiro comum e o
  "Roteiro de prova" de cada PR, guarda a evidência em ~/Nova-AI-reservas/<data>-lote/<pr>/ e posta a prova na PR.

  --pr <número>        prova só esta PR (pode repetir)
  --prs <a,b,c>        prova em lote: um commit sai da main com o head exato de cada PR mesclado, na ordem dada, e uma rodada só
                       prova todas; a prova de cada uma vai para o head dela. PR que conflita com o lote ou sem roteiro fica
                       para o próximo lote, e a que já tem prova válida no head é pulada
  --publicar           grava a prova no corpo da PR (sem isto é um ensaio: roda tudo e não publica)
  --sem-iphone         não mexe no aparelho: o item do iPhone fica pulado e a cobertura sai parcial
  --refazer            roda de novo mesmo quando esta plataforma já passou neste head; prova escrita à mão não vale, e a PR de --pr entra sempre
  --repo <dono/repo>   repositório (padrão: o remoto origin)
  --senha-iphone <arq> arquivo com a senha do sudo do iPhone (padrão: ~/.config/iphone-sudo no mac, ~/.config/iphone8-sudo no windows)

mac roda no fm-mac e no iPhone 8 Plus, sob o lock /tmp/fm-mac.lock, uma vez para o lote todo. windows roda no PC, numa sessão de usuário
(não pela Sessão 0 do SSH), monta os pacotes do iPhone no WSL e usa o iPhone 8 ligado por USB, sob a trava /tmp/iphone8-pc.lock da VPS.`;

class ErroDeUso extends Error {}

const OPCOES_COM_VALOR = { '--pr': 'pr', '--prs': 'prs', '--repo': 'repo', '--senha-iphone': 'senhaIphone' };
const LISTA_DE_NUMEROS = /^\d+(,\d+)*$/;
const OPCOES_SIMPLES = { '--publicar': 'publicar', '--sem-iphone': 'semIphone', '--refazer': 'refazer' };
const PEDIDOS_DE_AJUDA = ['--help', '-h'];

function valorDe(argv, i) {
  const valor = argv[i + 1];
  if (valor === undefined || valor.startsWith('--')) throw new ErroDeUso(`${argv[i]} precisa de um valor`);
  return valor;
}

function guardarOLote(opcoes, valor) {
  if (!LISTA_DE_NUMEROS.test(valor)) throw new ErroDeUso('--prs pede os números das PRs separados por vírgula, como 519,517,504');
  const numeros = valor.split(',').map(Number);
  if (new Set(numeros).size !== numeros.length) throw new ErroDeUso('--prs repete uma PR');
  opcoes.lote = numeros;
}

function guardarValor(opcoes, nome, valor) {
  if (nome === 'prs') {
    guardarOLote(opcoes, valor);
    return;
  }
  if (nome !== 'pr') {
    opcoes[nome] = valor;
    return;
  }
  if (!/^\d+$/.test(valor)) throw new ErroDeUso('--pr pede o número da PR');
  opcoes.so.push(Number(valor));
}

function lerOpcao(argv, i, opcoes) {
  const argumento = argv[i];
  if (OPCOES_SIMPLES[argumento]) {
    opcoes[OPCOES_SIMPLES[argumento]] = true;
    return i + 1;
  }
  if (!OPCOES_COM_VALOR[argumento]) throw new ErroDeUso(`opção desconhecida: ${argumento}`);
  guardarValor(opcoes, OPCOES_COM_VALOR[argumento], valorDe(argv, i));
  return i + 2;
}

const pediuAjuda = argv => argv.length === 0 || argv.some(argumento => PEDIDOS_DE_AJUDA.includes(argumento));

function lerArgumentos(argv) {
  if (pediuAjuda(argv)) return { ajuda: true };
  const [plataforma, ...resto] = argv;
  if (!PLATAFORMAS.includes(plataforma)) throw new ErroDeUso(`a plataforma é ${PLATAFORMAS.join(' ou ')}; veio "${plataforma}"`);
  const opcoes = { plataforma, so: [], lote: [], publicar: false, semIphone: false, refazer: false };
  for (let i = 0; i < resto.length;) i = lerOpcao(resto, i, opcoes);
  if (opcoes.lote.length && opcoes.so.length) throw new ErroDeUso('use --prs ou --pr, não os dois');
  return opcoes;
}

module.exports = { AJUDA, ErroDeUso, lerArgumentos };
