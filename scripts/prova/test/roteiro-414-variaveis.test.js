'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { faltouVariavel, prepararOAmbiente, variaveisQueFaltam } = require('../roteiros/lote2/comum');

const VARIAVEIS = ['NOVA_PROVA_CHAVE_IPHONE', 'NOVA_PROVA_FERRAMENTAS_USB', 'NOVA_PROVA_APK', 'NOVA_PROVA_RECURSOS_EMPACOTADOS'];

function semAsVariaveis(corpo) {
  return () => {
    const guardadas = Object.fromEntries(VARIAVEIS.map(nome => [nome, process.env[nome]]));
    const linhas = [];
    const logOriginal = console.log;
    VARIAVEIS.forEach(nome => delete process.env[nome]);
    console.log = (...partes) => linhas.push(partes.join(' '));
    try {
      return corpo(linhas);
    } finally {
      console.log = logOriginal;
      for (const [nome, valor] of Object.entries(guardadas)) {
        if (valor === undefined) delete process.env[nome];
        else process.env[nome] = valor;
      }
    }
  };
}

test('variaveisQueFaltam aponta a variável ausente, a vazia e a de caminho que não existe, e aceita a de caminho real', () => {
  const real = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-414-variaveis-'));
  try {
    const env = { A: real, B: '', C: path.join(real, 'nao-existe') };
    assert.deepStrictEqual(variaveisQueFaltam(['A', 'B', 'C', 'D'], env), ['B', 'C', 'D']);
  } finally {
    fs.rmSync(real, { recursive: true, force: true });
  }
});

test('faltouVariavel registra NÃO DEU citando cada variável que falta', semAsVariaveis((linhas) => {
  for (const nome of ['NOVA_PROVA_APK', 'NOVA_PROVA_RECURSOS_EMPACOTADOS']) {
    assert.strictEqual(faltouVariavel('parte de teste', [nome]), true);
    assert.match(linhas.at(-1), new RegExp(`^NÃO DEU \\| parte de teste \\| falta ${nome} `));
  }
}));

test('prepararOAmbiente do iPhone sem a chave e sem as ferramentas USB dá NÃO DEU com as duas variáveis e devolve null, sem TypeError', semAsVariaveis((linhas) => {
  const antes = process.env.NOVA_USER_DATA;
  assert.strictEqual(prepararOAmbiente('teste', { iphone: true }), null);
  assert.deepStrictEqual(linhas, ['NÃO DEU | ambiente do iPhone (teste) | falta NOVA_PROVA_CHAVE_IPHONE e NOVA_PROVA_FERRAMENTAS_USB (não definida ou o caminho não existe)']);
  assert.strictEqual(process.env.NOVA_USER_DATA, antes);
}));

test('prepararOAmbiente do iPhone com só a chave presente cita só as ferramentas USB', semAsVariaveis((linhas) => {
  const chave = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-414-chave-'));
  process.env.NOVA_PROVA_CHAVE_IPHONE = chave;
  try {
    assert.strictEqual(prepararOAmbiente('teste', { iphone: true }), null);
    assert.match(linhas[0], /falta NOVA_PROVA_FERRAMENTAS_USB \(/);
  } finally {
    fs.rmSync(chave, { recursive: true, force: true });
  }
}));
