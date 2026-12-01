'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { carregarMain, comPlataforma } = require('./ajuda/carregar-main');

const SEND_KEYS = 'Add-Type -AssemblyName System.Windows.Forms;';

function axiosFalso(resposta) {
  const pedidos = [];
  const chamar = async (configuracao) => {
    pedidos.push(configuracao);
    if (resposta instanceof Error) throw resposta;
    return resposta;
  };
  chamar.pedidos = pedidos;
  return chamar;
}

test('http-fetch: GET por padrão com 30 s de limite, e devolve status, dados e cabeçalhos', async () => {
  const axios = axiosFalso({ status: 200, data: { ok: 1 }, headers: { 'x-a': 'b' }, ignorado: true });
  const main = carregarMain({ modulos: { axios } });
  assert.deepStrictEqual(await main.invocar('http-fetch', { url: 'https://exemplo.test/a' }), {
    success: true, status: 200, data: { ok: 1 }, headers: { 'x-a': 'b' },
  });
  assert.deepStrictEqual(await main.invocar('http-fetch', { url: 'https://exemplo.test/b', method: 'POST', headers: { h: '1' }, body: 'corpo' }), {
    success: true, status: 200, data: { ok: 1 }, headers: { 'x-a': 'b' },
  });
  assert.deepStrictEqual(axios.pedidos, [
    { url: 'https://exemplo.test/a', method: 'GET', headers: {}, data: undefined, timeout: 30000 },
    { url: 'https://exemplo.test/b', method: 'POST', headers: { h: '1' }, data: 'corpo', timeout: 30000 },
  ]);
});

test('http-fetch: o erro vira { error, status, data } com os dados da resposta quando existem', async () => {
  const comResposta = Object.assign(new Error('Request failed'), { response: { status: 404, data: 'nada' } });
  const principal = carregarMain({ modulos: { axios: axiosFalso(comResposta) } });
  assert.deepStrictEqual(await principal.invocar('http-fetch', { url: 'x' }), { error: 'Request failed', status: 404, data: 'nada' });
  const semResposta = carregarMain({ modulos: { axios: axiosFalso(new Error('timeout of 30000ms exceeded')) } });
  assert.deepStrictEqual(await semResposta.invocar('http-fetch', { url: 'x' }), { error: 'timeout of 30000ms exceeded', status: undefined, data: undefined });
});

function execFalso(falharSe = () => null) {
  const pedidos = [];
  return {
    pedidos,
    modulo: {
      spawn: () => { throw new Error('spawn nao esperado'); },
      exec: (comando, ...resto) => {
        const aoTerminar = resto.pop();
        pedidos.push({ comando, opcoes: resto[0] });
        const erro = falharSe(comando);
        setImmediate(() => aoTerminar(erro, '', ''));
      },
    },
  };
}

function macNativeDeDigitar() {
  const chamadas = [];
  return {
    chamadas,
    typeText: async (text, pressEnter) => {
      chamadas.push([text, pressEnter]);
      if (text === 'quebra') throw new Error('sem acessibilidade');
      return { success: true, via: 'mac', text, pressEnter };
    },
  };
}

test('keyboard-type no Mac vai para o mac-native e não abre processo', async () => {
  const processos = execFalso();
  const macNative = macNativeDeDigitar();
  const main = carregarMain({ modulos: { child_process: processos.modulo, './services/mac-native': macNative } });
  await comPlataforma('darwin', async () => {
    assert.deepStrictEqual(await main.invocar('keyboard-type', { text: 'oi', pressEnter: true }), { success: true, via: 'mac', text: 'oi', pressEnter: true });
    assert.deepStrictEqual(await main.invocar('keyboard-type', { text: 'quebra' }), { success: false, error: 'sem acessibilidade' });
  });
  assert.deepStrictEqual(macNative.chamadas, [['oi', true], ['quebra', undefined]]);
  assert.deepStrictEqual(processos.pedidos, []);
});

test('keyboard-type fora do Mac: escapa os caracteres do SendKeys (as chaves saem escapadas duas vezes, como hoje) e, com pressEnter, espera 5 s antes do Enter', async () => {
  const processos = execFalso();
  const main = carregarMain({ modulos: { child_process: processos.modulo } });
  await comPlataforma('win32', async () => {
    assert.deepStrictEqual(await main.invocar('keyboard-type', { text: '+^%~()[]{}', pressEnter: false }), { success: true, typed: '+^%~()[]{}', enterPressed: false });
    assert.deepStrictEqual(await main.invocar('keyboard-type', { text: 'olá', pressEnter: true }), { success: true, typed: 'olá', enterPressed: true });
    assert.deepStrictEqual(await main.invocar('keyboard-type', { text: 'sem enter' }), { success: true, typed: 'sem enter', enterPressed: undefined });
  });
  assert.deepStrictEqual(processos.pedidos[0], {
    comando: `powershell -Command "${SEND_KEYS} [System.Windows.Forms.SendKeys]::SendWait('{{{}}+{}}{{{}}^{}}{{{}}%{}}{{{}}~{}}{{{}}({}}{{{}}){}}{{{}}[{}}{{{}}]{}}{{{}}{}}')"`,
    opcoes: { timeout: 20000 },
  });
  assert.deepStrictEqual(processos.pedidos[1], {
    comando: `powershell -Command "\n          Add-Type -AssemblyName System.Windows.Forms;\n          [System.Windows.Forms.SendKeys]::SendWait('olá');\n          Start-Sleep -Seconds 5;\n          [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')\n        "`,
    opcoes: { timeout: 20000 },
  });
  assert.strictEqual(processos.pedidos[2].comando, `powershell -Command "${SEND_KEYS} [System.Windows.Forms.SendKeys]::SendWait('sem enter')"`);
});

test('keyboard-type fora do Mac: o erro do PowerShell e o texto ausente viram { error }', async () => {
  const processos = execFalso(() => new Error('powershell nao encontrado'));
  const main = carregarMain({ modulos: { child_process: processos.modulo } });
  await comPlataforma('linux', async () => {
    assert.deepStrictEqual(await main.invocar('keyboard-type', { text: 'oi' }), { error: 'powershell nao encontrado' });
    const semTexto = await main.invocar('keyboard-type', {});
    assert.deepStrictEqual(Object.keys(semTexto), ['error']);
    assert.match(semTexto.error, /replace/);
  });
  assert.strictEqual(processos.pedidos.length, 1);
});
