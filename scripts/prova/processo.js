'use strict';

const { spawn } = require('child_process');

const TEMPO_PADRAO = 900000;
const CODIGO_DE_TEMPO_ESGOTADO = 124;
const CODIGO_DE_CANCELAMENTO = 125;

function codigoDeSaida(codigo, cancelado) {
  if (cancelado) return CODIGO_DE_CANCELAMENTO;
  return codigo === null ? CODIGO_DE_TEMPO_ESGOTADO : codigo;
}

function rodar(comando, args, opcoes = {}) {
  return new Promise(resolve => {
    const resultado = { codigo: 0, saida: '', erro: '' };
    let cancelado = false;
    const filho = spawn(comando, args, { cwd: opcoes.cwd, env: opcoes.env || process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    const relogio = setTimeout(() => filho.kill('SIGKILL'), opcoes.tempo || TEMPO_PADRAO);
    if (opcoes.cancelar) opcoes.cancelar.then(() => { cancelado = true; filho.kill('SIGKILL'); });
    filho.stdout.on('data', pedaco => { resultado.saida += pedaco; });
    filho.stderr.on('data', pedaco => { resultado.erro += pedaco; });
    filho.stdin.on('error', () => null);
    filho.on('error', erro => {
      clearTimeout(relogio);
      resolve({ ...resultado, codigo: -1, erro: erro.message });
    });
    filho.on('close', codigo => {
      clearTimeout(relogio);
      resolve({ ...resultado, codigo: codigoDeSaida(codigo, cancelado) });
    });
    filho.stdin.end(opcoes.entrada || '');
  });
}

const aspas = texto => `'${String(texto).replace(/'/g, "'\\''")}'`;

const ultimasLinhas = (texto, quantas = 6) => String(texto).trim().split('\n').slice(-quantas).join('\n');

async function executarOuFalhar(maquina, argv, opcoes) {
  const resultado = await maquina.executar(argv, opcoes);
  if (resultado.codigo === 0) return resultado;
  throw new Error(`${argv.slice(0, 3).join(' ')} saiu com ${resultado.codigo}: ${ultimasLinhas(resultado.erro || resultado.saida)}`);
}

module.exports = { aspas, executarOuFalhar, rodar, ultimasLinhas };
