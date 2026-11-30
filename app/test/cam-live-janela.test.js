'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { abrirBancada, abrirNavegador, acharNavegador, rodarCena } = require('./cam-live-janela.palco');
const cenas = require('./cam-live-janela.cenas');

const ARQUIVO_ESPERADO = path.join(__dirname, 'cam-live-janela.esperado.json');
const TOLERANCIA_DA_COR = 32;
const navegador = acharNavegador();
const ctx = {};

const canais = (cor) => [0, 2, 4].map((posicao) => parseInt(cor.slice(posicao, posicao + 2), 16));
const corParecida = (a, b) => canais(a).every((valor, indice) => Math.abs(valor - canais(b)[indice]) <= TOLERANCIA_DA_COR);
const eCor = (valor) => typeof valor === 'string' && /^[0-9a-f]{6}$/.test(valor);
const eObjeto = (valor) => Boolean(valor) && typeof valor === 'object' && !Array.isArray(valor);

function aproximarCores(obtido, esperado) {
  if (eCor(obtido) && eCor(esperado)) return corParecida(obtido, esperado) ? esperado : obtido;
  if (Array.isArray(obtido) && Array.isArray(esperado)) return obtido.map((valor, indice) => aproximarCores(valor, esperado[indice]));
  if (eObjeto(obtido) && eObjeto(esperado)) return Object.fromEntries(Object.entries(obtido).map(([chave, valor]) => [chave, aproximarCores(valor, esperado[chave])]));
  return obtido;
}

async function gravarDiario() {
  const diario = {};
  for (const cena of cenas) diario[cena.nome] = await rodarCena(ctx, cena);
  fs.writeFileSync(ARQUIVO_ESPERADO, `${JSON.stringify(diario, null, 2)}\n`);
}

function testarCadaCena() {
  const esperado = JSON.parse(fs.readFileSync(ARQUIVO_ESPERADO, 'utf8'));

  test('cada cena da janela tem o diário gravado', () => {
    assert.deepStrictEqual(cenas.map((cena) => cena.nome), Object.keys(esperado));
  });

  for (const cena of cenas) {
    test(cena.nome, async () => {
      const obtido = await rodarCena(ctx, cena);
      assert.deepStrictEqual(aproximarCores(obtido, esperado[cena.nome]), esperado[cena.nome]);
    });
  }
}

async function abrirPalco() {
  ctx.bancada = await abrirBancada();
  ctx.navegador = await abrirNavegador(navegador);
  ctx.cdp = ctx.navegador.cdp;
  ctx.url = ctx.bancada.url;
}

async function fecharPalco() {
  if (ctx.navegador) await ctx.navegador.fechar();
  if (ctx.bancada) await ctx.bancada.fechar();
}

if (!navegador && process.env.CI) {
  test('a CI tem um Chrome ou Chromium para a janela do CAM LIVE', () => assert.fail('sem Chrome nem Chromium: aponte CHROME_BIN'));
} else if (!navegador) {
  test('a janela do CAM LIVE no navegador', { skip: 'sem Chrome nem Chromium nesta máquina (aponte CHROME_BIN)' }, () => {});
} else {
  test.before(abrirPalco);
  test.after(fecharPalco);
  if (process.env.ATUALIZAR_DIARIO_DA_JANELA === '1') test('regrava o diário da janela', gravarDiario);
  else testarCadaCena();
}
