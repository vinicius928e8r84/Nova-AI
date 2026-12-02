'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { liberar } = require('../camera-acesso');
const { lerAjustesDaCamera, CHAVES_DA_CAMERA } = require('../camera-ajuste-desktop');

const montar = (estado, platform, concede = true, ajusteDesktop = 'Allow') => {
  const abertos = [];
  const pedidos = [];
  return {
    abertos,
    pedidos,
    args: {
      platform,
      lerAjusteDosAppsDeDesktop: async () => ajusteDesktop,
      systemPreferences: {
        getMediaAccessStatus: () => estado,
        askForMediaAccess: async tipo => { pedidos.push(tipo); return concede; },
      },
      shell: { openExternal: async url => { abertos.push(url); } },
    },
  };
};

const URL_MAC = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera';
const URL_WIN = 'ms-settings:privacy-webcam';

for (const platform of ['darwin', 'win32']) {
  test(`${platform}: concedida não abre Ajustes`, async () => {
    const m = montar('granted', platform);
    assert.deepStrictEqual(await liberar(m.args), { success: true, estado: 'granted' });
    assert.deepStrictEqual(m.abertos, []);
  });
  for (const estado of ['denied', 'restricted']) {
    test(`${platform}: ${estado} abre os Ajustes de câmera`, async () => {
      const m = montar(estado, platform);
      assert.deepStrictEqual(await liberar(m.args), { success: false, estado });
      assert.deepStrictEqual(m.abertos, [platform === 'darwin' ? URL_MAC : URL_WIN]);
    });
  }
}

test('darwin: não determinada pede permissão ao sistema', async () => {
  const m = montar('not-determined', 'darwin', true);
  assert.deepStrictEqual(await liberar(m.args), { success: true, estado: 'granted' });
  assert.deepStrictEqual(m.pedidos, ['camera']);
  assert.deepStrictEqual(m.abertos, []);
});

test('darwin: não determinada e recusada devolve falha sem abrir Ajustes', async () => {
  const m = montar('not-determined', 'darwin', false);
  assert.deepStrictEqual(await liberar(m.args), { success: false, estado: 'denied' });
  assert.deepStrictEqual(m.abertos, []);
});

test('win32: não determinada abre os Ajustes', async () => {
  const m = montar('not-determined', 'win32');
  assert.deepStrictEqual(await liberar(m.args), { success: false, estado: 'not-determined' });
  assert.deepStrictEqual(m.abertos, [URL_WIN]);
  assert.deepStrictEqual(m.pedidos, []);
});

test('outra plataforma não abre nada', async () => {
  const m = montar('denied', 'linux');
  assert.deepStrictEqual(await liberar(m.args), { success: false, estado: 'denied' });
  assert.deepStrictEqual(m.abertos, []);
});

test('linux: não determinada não pergunta nem abre nada', async () => {
  const m = montar('not-determined', 'linux');
  assert.deepStrictEqual(await liberar(m.args), { success: false, estado: 'not-determined' });
  assert.deepStrictEqual(m.pedidos, []);
  assert.deepStrictEqual(m.abertos, []);
});

test('darwin: negada não pergunta ao sistema de novo', async () => {
  const m = montar('denied', 'darwin');
  await liberar(m.args);
  assert.deepStrictEqual(m.pedidos, []);
});

for (const [geral, desktop, esperado] of [
  ['granted', 'Allow', { success: true, estado: 'granted' }],
  ['granted', 'Deny', { success: false, estado: 'denied' }],
  ['denied', 'Allow', { success: false, estado: 'denied' }],
  ['denied', 'Deny', { success: false, estado: 'denied' }],
]) {
  test(`win32: geral ${geral} e apps da área de trabalho ${desktop} responde ${esperado.estado}`, async () => {
    const m = montar(geral, 'win32', true, desktop);
    assert.deepStrictEqual(await liberar(m.args), esperado);
    assert.deepStrictEqual(m.abertos, esperado.success ? [] : [URL_WIN]);
    assert.deepStrictEqual(m.pedidos, []);
  });
}

test('win32: ajuste dos apps da área de trabalho ilegível não nega a câmera', async () => {
  const m = montar('granted', 'win32', true, null);
  assert.deepStrictEqual(await liberar(m.args), { success: true, estado: 'granted' });
  assert.deepStrictEqual(m.abertos, []);
});

test('win32: o ajuste dos apps da área de trabalho só é lido quando o geral está concedido', async () => {
  const lidos = [];
  const m = montar('denied', 'win32');
  m.args.lerAjusteDosAppsDeDesktop = async () => { lidos.push('lido'); return 'Deny'; };
  await liberar(m.args);
  assert.deepStrictEqual(lidos, []);
});

for (const platform of ['darwin', 'linux']) {
  test(`${platform}: o ajuste dos apps da área de trabalho do Windows não é lido`, async () => {
    const m = montar('granted', platform);
    m.args.lerAjusteDosAppsDeDesktop = async () => { throw new Error('não devia ler'); };
    assert.deepStrictEqual(await liberar(m.args), { success: true, estado: 'granted' });
  });
}

const registroSimulado = (valores) => async (chave) => (chave in valores ? `\r\n${chave}\r\n    Value    REG_SZ    ${valores[chave]}\r\n` : '');
const todasAsChaves = (valor) => Object.fromEntries(CHAVES_DA_CAMERA.map((chave) => [chave, valor]));

for (const chave of CHAVES_DA_CAMERA) {
  test(`win32: só ${chave} em Deny responde denied e abre os Ajustes sem perguntar`, async () => {
    const consultar = registroSimulado({ ...todasAsChaves('Allow'), [chave]: 'Deny' });
    const m = montar('granted', 'win32');
    m.args.lerAjusteDosAppsDeDesktop = () => lerAjustesDaCamera({ consultar });
    assert.deepStrictEqual(await liberar(m.args), { success: false, estado: 'denied' });
    assert.deepStrictEqual(m.abertos, [URL_WIN]);
    assert.deepStrictEqual(m.pedidos, []);
  });
}

test('win32: as três chaves em Allow respondem granted sem abrir os Ajustes', async () => {
  const consultar = registroSimulado(todasAsChaves('Allow'));
  const m = montar('granted', 'win32');
  m.args.lerAjusteDosAppsDeDesktop = () => lerAjustesDaCamera({ consultar });
  assert.deepStrictEqual(await liberar(m.args), { success: true, estado: 'granted' });
  assert.deepStrictEqual(m.abertos, []);
});
