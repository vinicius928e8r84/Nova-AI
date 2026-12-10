'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { liberar } = require('../../../app/electron/services/camera-acesso');
const { lerAjusteDosAppsDaAreaDeTrabalho, CHAVE_PADRAO } = require('../../../app/electron/services/camera-ajuste-desktop');
const {
  AJUSTES_DA_CAMERA, CHAVE_DA_PROVA, RAIZ_DA_PROVA, apagarAChaveDaProva, avaliarANegada, negarNaChaveDaProva, pedirComAChaveDaProva,
} = require('../roteiros/lote2/camera-negada');

const registroDeMentira = (valores) => async (chave) => (valores[chave] ? `\r\n${chave}\r\n    Value    REG_SZ    ${valores[chave]}\r\n` : '');

function cameraSobre(valores, lidas = []) {
  const consultar = registroDeMentira(valores);
  return {
    liberar,
    lerAjuste: ({ chave }) => {
      lidas.push(chave);
      return lerAjusteDosAppsDaAreaDeTrabalho({ consultar, chave });
    },
  };
}

const sistemaLiberado = { getMediaAccessStatus: () => 'granted' };

test('a chave de prova fica no HKCU, fora da chave real dos ajustes de privacidade', () => {
  assert.ok(CHAVE_DA_PROVA.startsWith(`${RAIZ_DA_PROVA}\\`));
  assert.match(RAIZ_DA_PROVA, /^HKCU\\Software\\NovaProva/);
  assert.ok(!CHAVE_PADRAO.startsWith(RAIZ_DA_PROVA));
});

test('negarNaChaveDaProva grava Deny só na chave de prova e a devolve', () => {
  const chamadas = [];
  assert.strictEqual(negarNaChaveDaProva((...argumentos) => chamadas.push(argumentos)), CHAVE_DA_PROVA);
  assert.deepStrictEqual(chamadas, [['add', CHAVE_DA_PROVA, '/v', 'Value', '/t', 'REG_SZ', '/d', 'Deny', '/f']]);
});

test('apagarAChaveDaProva apaga a raiz da prova e devolve o erro quando o reg falha', () => {
  const chamadas = [];
  assert.strictEqual(apagarAChaveDaProva((...argumentos) => chamadas.push(argumentos)), null);
  assert.deepStrictEqual(chamadas, [['delete', RAIZ_DA_PROVA, '/f']]);
  assert.strictEqual(apagarAChaveDaProva(() => { throw new Error('acesso negado'); }), 'acesso negado');
});

test('com a chave de prova em Deny, o acesso à câmera do app lê só ela, responde denied e abre os ajustes da câmera', async () => {
  const lidas = [];
  const camera = cameraSobre({ [CHAVE_DA_PROVA]: 'Deny', [CHAVE_PADRAO]: 'Allow' }, lidas);
  const negada = await pedirComAChaveDaProva({ camera, chave: CHAVE_DA_PROVA, systemPreferences: sistemaLiberado });
  assert.deepStrictEqual(negada, { resposta: { success: false, estado: 'denied' }, abertos: [AJUSTES_DA_CAMERA] });
  assert.deepStrictEqual(lidas, [CHAVE_DA_PROVA]);
  assert.strictEqual(avaliarANegada(negada).ok, true);
});

test('com a chave de prova em Allow o app libera sem abrir os ajustes, e a avaliação da negada falha', async () => {
  const camera = cameraSobre({ [CHAVE_DA_PROVA]: 'Allow' });
  const liberada = await pedirComAChaveDaProva({ camera, chave: CHAVE_DA_PROVA, systemPreferences: sistemaLiberado });
  assert.deepStrictEqual(liberada, { resposta: { success: true, estado: 'granted' }, abertos: [] });
  assert.strictEqual(avaliarANegada(liberada).ok, false);
});

test('avaliarANegada falha quando o app não abriu os ajustes ou não rodou a parte negada', () => {
  assert.strictEqual(avaliarANegada({ resposta: { success: false, estado: 'denied' }, abertos: [] }).ok, false);
  assert.strictEqual(avaliarANegada({ resposta: { success: false, estado: 'denied' }, abertos: [AJUSTES_DA_CAMERA, AJUSTES_DA_CAMERA] }).ok, false);
  assert.deepStrictEqual(avaliarANegada(null), { ok: false, detalhe: 'o app não pediu a câmera com a chave de prova negada' });
});
