'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {
  lerAjusteDosAppsDaAreaDeTrabalho, lerAjustesDaCamera, appsDaAreaDeTrabalhoNegados, CHAVE_PADRAO, CHAVE_DO_APARELHO, CHAVE_GERAL_DO_USUARIO, CHAVES_DA_CAMERA,
} = require('../camera-ajuste-desktop');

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

const registroPorChave = (valores) => {
  const consultas = [];
  return { consultas, consultar: async (chave) => { consultas.push(chave); return chave in valores ? saidaDoRegistro(valores[chave]) : ''; } };
};

const todasEm = (valor) => Object.fromEntries(CHAVES_DA_CAMERA.map((chave) => [chave, valor]));

test('as três chaves são a do aparelho, a geral do usuário e a dos apps da área de trabalho', () => {
  assert.deepStrictEqual(CHAVES_DA_CAMERA, [
    'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam',
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam',
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam\\NonPackaged',
  ]);
  assert.deepStrictEqual(CHAVES_DA_CAMERA, [CHAVE_DO_APARELHO, CHAVE_GERAL_DO_USUARIO, CHAVE_PADRAO]);
});

test('o leitor consulta as três chaves e devolve o valor de cada uma na mesma ordem', async () => {
  const registro = registroPorChave({ [CHAVE_DO_APARELHO]: 'Allow', [CHAVE_GERAL_DO_USUARIO]: 'Deny' });
  assert.deepStrictEqual(await lerAjustesDaCamera({ consultar: registro.consultar }), ['Allow', 'Deny', null]);
  assert.deepStrictEqual([...registro.consultas].sort(), [...CHAVES_DA_CAMERA].sort());
});

for (const chave of CHAVES_DA_CAMERA) {
  test(`só ${chave} em Deny nega a câmera`, async () => {
    const registro = registroPorChave({ ...todasEm('Allow'), [chave]: 'Deny' });
    assert.strictEqual(await appsDaAreaDeTrabalhoNegados(() => lerAjustesDaCamera({ consultar: registro.consultar })), true);
  });
}

test('as três chaves em Allow não negam a câmera', async () => {
  const registro = registroPorChave(todasEm('Allow'));
  assert.strictEqual(await appsDaAreaDeTrabalhoNegados(() => lerAjustesDaCamera({ consultar: registro.consultar })), false);
});

test('chaves ausentes contam como Allow', async () => {
  const registro = registroPorChave({});
  assert.strictEqual(await appsDaAreaDeTrabalhoNegados(() => lerAjustesDaCamera({ consultar: registro.consultar })), false);
});

test('uma chave ausente não esconde o Deny das outras', async () => {
  const registro = registroPorChave({ [CHAVE_GERAL_DO_USUARIO]: 'Deny' });
  assert.strictEqual(await appsDaAreaDeTrabalhoNegados(() => lerAjustesDaCamera({ consultar: registro.consultar })), true);
});

test('a lista de valores só nega com algum Deny', async () => {
  assert.strictEqual(await appsDaAreaDeTrabalhoNegados(async () => ['Allow', 'Allow', null]), false);
  assert.strictEqual(await appsDaAreaDeTrabalhoNegados(async () => ['Allow', 'Deny', null]), true);
});
