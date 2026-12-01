'use strict';

const { APPS } = require('./cenarios');

const TRAVA_DO_MAC = '/tmp/fm-mac.lock';
const ESPERA_DA_TRAVA = 3600;
const MARCA_DE_TRAVADO = 'NOVA_PROVA_CAMERA_TRAVADA';
const VARIAVEL_DO_LOTE = 'NOVA_LOTE_PLATAFORMA';
const MODOS = ['regressao', 'calibrar'];

function valorDe(argv, indice, nome) {
  const valor = argv[indice + 1];
  if (!valor || valor.startsWith('--')) throw new Error(`${nome} pede um valor`);
  return valor;
}

const OPCOES_COM_VALOR = {
  '--modo': (lidos, valor) => { lidos.modo = valor; },
  '--pacote': (lidos, valor) => { lidos.pacote = valor; },
  '--app': (lidos, valor) => { lidos.apps.push(valor); },
};

function conferirOsValores(lidos) {
  if (!MODOS.includes(lidos.modo)) throw new Error(`--modo vale ${MODOS.join(' ou ')}`);
  const desconhecido = lidos.apps.find(app => !APPS.includes(app));
  if (desconhecido) throw new Error(`--app vale um de ${APPS.join(', ')}: ${desconhecido}`);
}

function lerArgumentos(argv) {
  const lidos = { modo: 'regressao', apps: [], pacote: null, manter: false };
  for (let indice = 0; indice < argv.length; indice++) {
    const nome = argv[indice];
    if (nome === '--manter') lidos.manter = true;
    else if (OPCOES_COM_VALOR[nome]) OPCOES_COM_VALOR[nome](lidos, valorDe(argv, indice++, nome));
    else throw new Error(`argumento desconhecido: ${nome}`);
  }
  conferirOsValores(lidos);
  return lidos;
}

const jaTemATrava = env => Boolean(env[MARCA_DE_TRAVADO] || env[VARIAVEL_DO_LOTE]);

function comandoSobATrava(env, programa, script, argv) {
  if (jaTemATrava(env)) return null;
  return { comando: 'lockf', args: ['-t', String(ESPERA_DA_TRAVA), TRAVA_DO_MAC, programa, script, ...argv], env: { ...env, [MARCA_DE_TRAVADO]: '1' } };
}

module.exports = { comandoSobATrava, lerArgumentos };
