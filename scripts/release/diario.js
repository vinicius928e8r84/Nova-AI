'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { executarRelease, PLATAFORMAS } = require('./orquestrar');
const { criarPassos, pastasPadrao } = require('./passos');

const REPOSITORIO_PADRAO = 'vinicius928e8r84/Nova-AI';

const OPCOES_COM_VALOR = { '--ref': 'ref', '--repositorio': 'repositorio', '--versao': 'versao', '--pasta-dos-logs': 'pastaDosLogs' };

function conferirPlataformas(plataformas) {
  const desconhecida = plataformas.find((plataforma) => !PLATAFORMAS.includes(plataforma));
  if (desconhecida) throw new Error(`Plataforma desconhecida: ${desconhecida}`);
}

function lerOpcoes(argv) {
  const opcoes = { repositorio: REPOSITORIO_PADRAO, ref: 'main', plataformas: PLATAFORMAS, forcar: false };
  for (let posicao = 0; posicao < argv.length; posicao += 1) {
    const nome = argv[posicao];
    if (nome === '--forcar') opcoes.forcar = true;
    else if (nome === '--so') opcoes.plataformas = argv[++posicao].split(',');
    else if (OPCOES_COM_VALOR[nome]) opcoes[OPCOES_COM_VALOR[nome]] = argv[++posicao];
    else throw new Error(`Opção desconhecida: ${nome}`);
  }
  conferirPlataformas(opcoes.plataformas);
  return opcoes;
}

function pastaDosLogsPadrao(casa = os.homedir()) {
  return path.join(casa, '.local', 'state', 'nova-release', 'logs');
}

function criarRegistro(pastaDosLogs, agora = () => new Date()) {
  fs.mkdirSync(pastaDosLogs, { recursive: true });
  const arquivo = path.join(pastaDosLogs, `${agora().toISOString().replace(/[:.]/g, '-')}.log`);
  const registrar = (mensagem) => {
    const linha = `${agora().toISOString()} ${mensagem}`;
    fs.appendFileSync(arquivo, `${linha}\n`);
    console.log(linha);
  };
  return { arquivo, registrar };
}

function processoVivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (erro) {
    return erro.code === 'EPERM';
  }
}

function tomarATrava(arquivo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  if (fs.existsSync(arquivo) && processoVivo(Number(fs.readFileSync(arquivo, 'utf8')))) {
    throw new Error(`Já há um release em andamento (processo ${fs.readFileSync(arquivo, 'utf8')})`);
  }
  fs.writeFileSync(arquivo, String(process.pid));
  return () => fs.rmSync(arquivo, { force: true });
}

async function principal(argv) {
  const opcoes = lerOpcoes(argv);
  const pastas = pastasPadrao();
  const { arquivo, registrar } = criarRegistro(opcoes.pastaDosLogs || pastaDosLogsPadrao());
  registrar(`início do release diário (ref ${opcoes.ref}, ${opcoes.plataformas.join('+')}${opcoes.forcar ? ', forçado' : ''}); log em ${arquivo}`);
  let soltar = () => null;
  try {
    soltar = tomarATrava(path.join(pastas.cache, 'diario.lock'));
    const passos = criarPassos({ repositorio: opcoes.repositorio, ref: opcoes.ref, pastas, arquivoDeLog: arquivo, registrar });
    const resultado = await executarRelease({ passos, registrar, plataformas: opcoes.plataformas, forcar: opcoes.forcar, versao: opcoes.versao });
    registrar(`fim: ${JSON.stringify(resultado)}`);
  } catch (erro) {
    registrar(`FALHA: ${erro.message}`);
    throw erro;
  } finally {
    soltar();
  }
}

if (require.main === module) {
  principal(process.argv.slice(2)).catch((erro) => {
    console.error(`FALHA: ${erro.message}`);
    process.exit(1);
  });
}

module.exports = { lerOpcoes, criarRegistro, tomarATrava, principal, pastaDosLogsPadrao };
