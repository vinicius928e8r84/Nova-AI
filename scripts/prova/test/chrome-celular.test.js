'use strict';

const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { abaNova, abrirAbaNova, fecharAbas } = require('../roteiros/lote2/chrome-celular');

const ENDERECO = 'https://192.0.2.10:8899/phone-cam';
const ABA_ANTIGA = { id: 'antiga', type: 'page', url: ENDERECO, title: 'Phone Cam' };
const ABA_DO_USUARIO = { id: 'usuario', type: 'page', url: 'https://example.com/', title: 'Exemplo' };

async function chromeFalso(abasIniciais) {
  const estado = { abas: [...abasIniciais], fechadas: [] };
  const servidor = http.createServer((pedido, resposta) => {
    const fechar = pedido.url.match(/^\/json\/close\/(.+)$/);
    if (fechar) {
      estado.fechadas.push(fechar[1]);
      estado.abas = estado.abas.filter(aba => aba.id !== fechar[1]);
    }
    resposta.end(fechar ? 'Target is closing' : JSON.stringify(estado.abas));
  });
  await new Promise(resolve => servidor.listen(0, '127.0.0.1', resolve));
  estado.porta = servidor.address().port;
  estado.parar = () => new Promise(resolve => servidor.close(resolve));
  return estado;
}

function adbFalso(estado, abrirNaTentativa = 1) {
  const chamadas = [];
  const adb = (...argumentos) => {
    chamadas.push(argumentos.join(' '));
    const intencoes = chamadas.filter(chamada => chamada.startsWith('shell am start')).length;
    if (argumentos[1] === 'am' && intencoes === abrirNaTentativa) estado.abas.push({ id: `nova-${intencoes}`, type: 'page', url: argumentos[6], title: 'Privacy error' });
    return { codigo: 0, saida: '' };
  };
  return { adb, chamadas };
}

test('abaNova ignora a aba que já existia, mesmo com o mesmo endereço, e a aba de outro endereço', () => {
  const nova = { id: 'nova', url: ENDERECO };
  assert.strictEqual(abaNova(new Set(['antiga']), [ABA_ANTIGA, ABA_DO_USUARIO, nova], '192.0.2.10:8899'), nova);
  assert.strictEqual(abaNova(new Set(['antiga']), [ABA_ANTIGA, ABA_DO_USUARIO], '192.0.2.10:8899'), null);
});

test('abrirAbaNova acorda a tela, abre o endereço no Chrome e devolve a aba criada, não a antiga do mesmo endereço', async () => {
  const chrome = await chromeFalso([ABA_ANTIGA, ABA_DO_USUARIO]);
  const { adb, chamadas } = adbFalso(chrome);
  try {
    const aba = await abrirAbaNova(adb, chrome.porta, { endereco: ENDERECO, trecho: '192.0.2.10:8899', prazo: 2000 });
    assert.strictEqual(aba.id, 'nova-1');
    assert.deepStrictEqual(chamadas, [
      'shell input keyevent KEYCODE_WAKEUP',
      'shell wm dismiss-keyguard',
      `shell am start -a android.intent.action.VIEW -d ${ENDERECO} -p com.android.chrome`,
    ]);
  } finally {
    await chrome.parar();
  }
});

test('abrirAbaNova manda o endereço de novo quando a primeira tentativa não abre aba, e desiste depois da segunda', async () => {
  const chrome = await chromeFalso([ABA_ANTIGA]);
  const segunda = adbFalso(chrome, 2);
  const nunca = adbFalso(chrome, 0);
  try {
    assert.strictEqual((await abrirAbaNova(segunda.adb, chrome.porta, { endereco: ENDERECO, trecho: '/phone-cam', prazo: 1200 })).id, 'nova-2');
    assert.strictEqual(await abrirAbaNova(nunca.adb, chrome.porta, { endereco: ENDERECO, trecho: '/phone-cam', prazo: 600 }), null);
    assert.strictEqual(nunca.chamadas.filter(chamada => chamada.startsWith('shell am start')).length, 2);
  } finally {
    await chrome.parar();
  }
});

test('fecharAbas fecha só as abas escolhidas e diz quantas fechou', async () => {
  const chrome = await chromeFalso([ABA_ANTIGA, ABA_DO_USUARIO]);
  try {
    assert.strictEqual(await fecharAbas(chrome.porta, aba => /:8899\//.test(aba.url)), 1);
    assert.deepStrictEqual(chrome.fechadas, ['antiga']);
    assert.deepStrictEqual(chrome.abas, [ABA_DO_USUARIO]);
  } finally {
    await chrome.parar();
  }
});
