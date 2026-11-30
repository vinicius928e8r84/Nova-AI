'use strict';
const { registro, saida, novoServico, comEsperasRegistradas } = require('./celular-fisico-camera.palco');

const INSTANTE_FIXO = 1700000000000;

function comSorteFixa(fn) {
  const aleatorioOriginal = Math.random;
  const agoraOriginal = Date.now;
  let semente = 12345;
  Math.random = () => {
    semente = (semente * 1103515245 + 12345) % 2147483648;
    return semente / 2147483648;
  };
  Date.now = () => INSTANTE_FIXO;
  return Promise.resolve().then(fn).finally(() => {
    Math.random = aleatorioOriginal;
    Date.now = agoraOriginal;
  });
}

const normalizarCaminhos = (texto, base) => String(texto).split(base).join('BASE').replace(/BASE[\\/\w.]*/g, (trecho) => trecho.replace(/\\/g, '/'));

const respostasDoAparelho = (respostas, zigotoRodandoNaVez = 2) => {
  let consultas = 0;
  return (comando) => {
    if (comando.includes('getprop init.svc.zygote')) return { stdout: ++consultas >= zigotoRodandoNaVez ? 'running\n' : 'restarting\n' };
    const chave = Object.keys(respostas).find((item) => comando.endsWith(`su -c "${item}"`));
    return { stdout: chave ? respostas[chave] : '' };
  };
};

const sistemaReal = {
  'getprop ro.build.version.release': '14\n',
  'getprop ro.build.version.sdk': '34\n',
  'getprop ro.build.version.security_patch': ' 2024-05-05 \n',
  'getprop ro.build.version.incremental': 'E1234\n',
  'getprop ro.build.id': 'UP1A.231005.007\n',
};

async function aplicarComSorteFixa(servico, aparelho, marca = 'Samsung', modelo = 'SM-S928B') {
  registro.limpar(aparelho);
  saida.limpar();
  const { resposta, esperas } = await comSorteFixa(() => comEsperasRegistradas(() => servico.applySpoofProfile('R5', marca, modelo, null)));
  return { resposta, esperas, comandos: [...registro.comandos].map((comando) => normalizarCaminhos(comando, servico.baseDir)) };
}

async function comAdbQueFalhaEm(servico, trecho, fn) {
  const original = servico.adbRootExec.bind(servico);
  servico.adbRootExec = (deviceId, comando) => (comando.includes(trecho) ? Promise.reject(new Error('adb caiu')) : original(deviceId, comando));
  return fn();
}

module.exports = {
  registro, saida, novoServico, comEsperasRegistradas, comSorteFixa, normalizarCaminhos, respostasDoAparelho, sistemaReal, aplicarComSorteFixa, comAdbQueFalhaEm,
};
