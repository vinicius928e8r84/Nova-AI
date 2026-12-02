'use strict';
const Module = require('module');
const os = require('os');
const path = require('path');

const PASTA_DO_ELECTRON = path.join(__dirname, '..', 'electron') + path.sep;
const PASTA_DE_DADOS = os.tmpdir();

function criarDuble(sobrescritas = {}) {
  return new Proxy(function () {}, {
    get: (alvo, chave) => {
      if (chave in sobrescritas) return sobrescritas[chave];
      if (chave === 'then' || typeof chave === 'symbol') return chave === Symbol.toPrimitive ? () => PASTA_DE_DADOS : undefined;
      return criarDuble();
    },
    apply: () => criarDuble(),
    construct: () => criarDuble(),
  });
}

const eletronFalso = () => criarDuble({ app: criarDuble({ isPackaged: false, getPath: () => PASTA_DE_DADOS, getAppPath: () => PASTA_DE_DADOS }) });
const ehPacoteDeTerceiros = pedido => !Module.isBuiltin(pedido) && !pedido.startsWith('.') && !path.isAbsolute(pedido);

function limparOsModulosDoApp() {
  for (const arquivo of Object.keys(require.cache)) {
    if (arquivo.startsWith(PASTA_DO_ELECTRON)) delete require.cache[arquivo];
  }
}

async function carregarEUsar(arquivo, falsos, usar) {
  const pedidosAoCarregar = [];
  const pedidosNoUso = [];
  let carregado = false;
  const original = Module._load;
  const consoleOriginal = { log: console.log, info: console.info };
  Module._load = function carregar(pedido, ...resto) {
    if (ehPacoteDeTerceiros(pedido)) (carregado ? pedidosNoUso : pedidosAoCarregar).push(pedido);
    if (Object.hasOwn(falsos, pedido)) return falsos[pedido];
    if (!ehPacoteDeTerceiros(pedido)) return original.call(this, pedido, ...resto);
    return pedido === 'electron' ? eletronFalso() : criarDuble();
  };
  limparOsModulosDoApp();
  try {
    Object.assign(console, { log: () => {}, info: () => {} });
    const modulo = require(path.join(PASTA_DO_ELECTRON, arquivo));
    carregado = true;
    await usar(modulo);
  } finally {
    Object.assign(console, consoleOriginal);
    Module._load = original;
    limparOsModulosDoApp();
  }
  return { aoCarregar: pedidosAoCarregar, noUso: pedidosNoUso };
}

module.exports = { carregarEUsar, criarDuble };
