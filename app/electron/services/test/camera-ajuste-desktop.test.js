'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { lerAjusteDosAppsDaAreaDeTrabalho, appsDaAreaDeTrabalhoNegados, CHAVE_PADRAO } = require('../camera-ajuste-desktop');

const saidaDoRegistro = (valor) => `\r\nHKEY_CURRENT_USER\\Software\r\n    Value    REG_SZ    ${valor}\r\n\r\n`;

const registroFalso = (saida) => {
  const consultas = [];
  return { consultas, consultar: async (chave) => { consultas.push(chave); return saida; } };
};

for (const valor of ['Allow', 'Deny']) {
  test(`lê ${valor} da saída do registro`, async () => {
    const registro = registroFalso(saidaDoRegistro(valor));
    assert.strictEqual(await lerAjusteDosAppsDaAreaDeTrabalho({ consultar: registro.consultar }), valor);
    assert.deepStrictEqual(registro.consultas, [CHAVE_PADRAO]);
  });
}

test('chave ausente ou consulta que falhou devolve null', async () => {
  assert.strictEqual(await lerAjusteDosAppsDaAreaDeTrabalho({ consultar: async () => '' }), null);
});

test('saída sem o valor Value devolve null', async () => {
  assert.strictEqual(await lerAjusteDosAppsDaAreaDeTrabalho({ consultar: async () => 'HKEY_CURRENT_USER\\x\r\n    Outro    REG_SZ    Deny\r\n' }), null);
});

test('consulta a chave pedida', async () => {
  const registro = registroFalso(saidaDoRegistro('Deny'));
  await lerAjusteDosAppsDaAreaDeTrabalho({ consultar: registro.consultar, chave: 'HKCU\\Software\\Outra' });
  assert.deepStrictEqual(registro.consultas, ['HKCU\\Software\\Outra']);
});

test('sem chave pedida consulta o ajuste dos apps da área de trabalho da câmera do usuário', async () => {
  const registro = registroFalso(saidaDoRegistro('Allow'));
  await lerAjusteDosAppsDaAreaDeTrabalho({ consultar: registro.consultar });
  assert.deepStrictEqual(registro.consultas, ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam\\NonPackaged']);
});

test('só Deny conta como negado', async () => {
  assert.strictEqual(await appsDaAreaDeTrabalhoNegados(async () => 'Deny'), true);
  assert.strictEqual(await appsDaAreaDeTrabalhoNegados(async () => 'Allow'), false);
  assert.strictEqual(await appsDaAreaDeTrabalhoNegados(async () => null), false);
});
