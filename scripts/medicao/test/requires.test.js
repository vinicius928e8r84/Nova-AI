'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { criarMedidorDeRequires, nomeDoPacote, nomeRelativo } = require('../requires');

const RAIZ = path.resolve('app');
const dentro = (...partes) => path.join(RAIZ, ...partes);

function criarCenario(arvore) {
  let relogio = 0;
  const cache = {};
  const Module = {
    _cache: cache,
    _resolveFilename: pedido => {
      if (!arvore[pedido]) throw new Error(`sem ${pedido}`);
      return pedido;
    },
    _load(pedido) {
      const { custo = 0, filhos = [] } = arvore[pedido] || {};
      relogio += custo;
      filhos.forEach(filho => Module._load(filho));
      cache[pedido] = {};
      return pedido;
    },
  };
  return { Module, agora: () => relogio };
}

test('nomeDoPacote reconhece pacote simples e com escopo, e ignora o código do app', () => {
  assert.equal(nomeDoPacote(path.join('x', 'node_modules', 'ws', 'lib', 'a.js')), 'ws');
  assert.equal(nomeDoPacote(path.join('x', 'node_modules', '@peculiar', 'asn1', 'a.js')), '@peculiar/asn1');
  assert.equal(nomeDoPacote(path.join('x', 'node_modules', 'a', 'node_modules', 'b', 'i.js')), 'b');
  assert.equal(nomeDoPacote(path.join('x', 'electron', 'main.js')), null);
});

test('nomeRelativo usa barra comum para o arquivo dentro do app', () => {
  assert.equal(nomeRelativo(RAIZ, dentro('electron', 'services', 'a.js')), 'electron/services/a.js');
});

test('o tempo do arquivo que carrega outros separa o dele do inclusivo', () => {
  const servico = dentro('electron', 'servico.js');
  const auxiliar = dentro('electron', 'auxiliar.js');
  const { Module, agora } = criarCenario({
    [servico]: { custo: 5, filhos: [auxiliar] },
    [auxiliar]: { custo: 20 },
  });
  const medidor = criarMedidorDeRequires({ Module, raiz: RAIZ, agora });
  medidor.ligar();
  Module._load(servico);
  const { arquivos } = medidor.resultado();
  assert.equal(arquivos['electron/servico.js'].inclusivo, 25);
  assert.equal(arquivos['electron/servico.js'].proprio, 5);
  assert.equal(arquivos['electron/auxiliar.js'].inclusivo, 20);
  assert.equal(arquivos['electron/auxiliar.js'].proprio, 20);
});

test('os arquivos de um pacote somam o tempo próprio em uma linha só do pacote', () => {
  const entrada = dentro('node_modules', 'ws', 'index.js');
  const lado = dentro('node_modules', 'ws', 'lib', 'lado.js');
  const { Module, agora } = criarCenario({
    [entrada]: { custo: 3, filhos: [lado] },
    [lado]: { custo: 4 },
  });
  const medidor = criarMedidorDeRequires({ Module, raiz: RAIZ, agora });
  medidor.ligar();
  Module._load(entrada);
  const { arquivos, pacotes } = medidor.resultado();
  assert.deepEqual(pacotes, { ws: { proprio: 7, modulos: 2 } });
  assert.deepEqual(arquivos, {});
});

test('o que já está no cache e o que não se resolve não entram na conta', () => {
  const servico = dentro('electron', 'servico.js');
  const { Module, agora } = criarCenario({ [servico]: { custo: 5 }, fs: { custo: 1 } });
  const medidor = criarMedidorDeRequires({ Module, raiz: RAIZ, agora });
  medidor.ligar();
  Module._load(servico);
  Module._load(servico);
  Module._load('electron');
  assert.equal(Object.keys(medidor.resultado().arquivos).length, 1);
});

test('os limites guardam o início do primeiro arquivo do app e o fim do último carregamento', () => {
  const primeiro = dentro('electron', 'primeiro.js');
  const segundo = dentro('node_modules', 'ws', 'index.js');
  const { Module, agora } = criarCenario({ [primeiro]: { custo: 10 }, [segundo]: { custo: 30 } });
  const medidor = criarMedidorDeRequires({ Module, raiz: RAIZ, agora });
  medidor.ligar();
  Module._load(primeiro);
  Module._load(segundo);
  assert.deepEqual(medidor.limites(), { primeiroInicio: 0, ultimoFim: 40 });
});

test('desligar devolve o carregador original', () => {
  const { Module, agora } = criarCenario({});
  const original = Module._load;
  const medidor = criarMedidorDeRequires({ Module, raiz: RAIZ, agora });
  medidor.ligar();
  assert.notEqual(Module._load, original);
  medidor.desligar();
  assert.equal(Module._load, original);
});
