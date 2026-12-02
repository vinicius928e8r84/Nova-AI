'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { carregarMain } = require('./ajuda/carregar-main');
const { carregarComArranqueCompleto } = require('./ajuda/arranque-completo');

const AUSENTE = Symbol('sem arquivo');
const AGORA = 1790000000000;

const LEITORES = [
  { canal: 'get-gemini-token', arquivo: 'secret_key.json', ambiente: 'GEMINI_API_KEY', cenas: [
    [AUSENTE, undefined, null],
    [AUSENTE, 'do-ambiente', 'do-ambiente'],
    ['{"apiKey":"a","geminiKey":"g"}', 'do-ambiente', 'a'],
    ['{"geminiKey":"g"}', 'do-ambiente', 'g'],
    ['{}', 'do-ambiente', 'do-ambiente'],
    ['{}', undefined, null],
    ['{"apiKey":""}', 'do-ambiente', 'do-ambiente'],
    ['{quebrado', 'do-ambiente', 'do-ambiente'],
    ['{quebrado', undefined, null],
    ['null', 'do-ambiente', 'do-ambiente'],
  ] },
];

const VARIAVEIS_DE_AMBIENTE = ['GEMINI_API_KEY'];

function guardarAmbiente() {
  return Object.fromEntries(VARIAVEIS_DE_AMBIENTE.map((nome) => [nome, process.env[nome]]));
}

function trocarVariavel(nome, valor) {
  if (valor === undefined) delete process.env[nome];
  else process.env[nome] = valor;
}

function restaurarAmbiente(antes) {
  for (const nome of VARIAVEIS_DE_AMBIENTE) trocarVariavel(nome, antes[nome]);
}

function ehPromessa(resultado) {
  return Boolean(resultado) && typeof resultado.then === 'function';
}

function comAmbiente(valores, funcao) {
  const antes = guardarAmbiente();
  restaurarAmbiente({});
  for (const [nome, valor] of Object.entries(valores)) trocarVariavel(nome, valor);
  try {
    const resultado = funcao();
    if (ehPromessa(resultado)) return resultado.finally(() => restaurarAmbiente(antes));
    restaurarAmbiente(antes);
    return resultado;
  } catch (erro) {
    restaurarAmbiente(antes);
    throw erro;
  }
}

function gravar(arquivo, conteudo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, conteudo);
}

function lerGravado(main, arquivo) {
  return JSON.parse(fs.readFileSync(path.join(main.pasta('userData'), arquivo), 'utf8'));
}

function textoGravado(main, arquivo) {
  return fs.readFileSync(path.join(main.pasta('userData'), arquivo), 'utf8');
}

const NIVEIS_DO_MESMO_REGISTRO = { log: ['log', 'info'] };

function anotandoConsole(nivel, funcao) {
  const niveis = NIVEIS_DO_MESMO_REGISTRO[nivel] || [nivel];
  const antes = niveis.map((nome) => console[nome]);
  const chamadas = [];
  for (const nome of niveis) console[nome] = (...partes) => chamadas.push(partes);
  const restaurar = () => niveis.forEach((nome, indice) => { console[nome] = antes[indice]; });
  return Promise.resolve().then(funcao).then((resultado) => ({ resultado, chamadas }), (erro) => { throw erro; }).finally(restaurar);
}

function relogioFixo(t) {
  t.mock.method(Date, 'now', () => AGORA);
}

for (const { canal, arquivo, ambiente, cenas } of LEITORES) {
  test(`${canal}: cada estado do arquivo ${arquivo} devolve o que devolve hoje`, async () => {
    const main = carregarMain();
    const caminho = path.join(main.pasta('userData'), arquivo);
    for (const [conteudo, valorDoAmbiente, esperado] of cenas) {
      fs.rmSync(caminho, { recursive: true, force: true });
      if (conteudo !== AUSENTE) gravar(caminho, conteudo);
      const resposta = await comAmbiente({ [ambiente]: valorDoAmbiente }, () => main.invocar(canal));
      assert.deepStrictEqual(resposta, esperado, `${canal} com ${conteudo === AUSENTE ? 'sem arquivo' : conteudo} e ambiente ${valorDoAmbiente}`);
    }
  });
}

test('save-gemini-token: grava apiKey e geminiKey, mantém os outros campos e ignora JSON quebrado', async (t) => {
  relogioFixo(t);
  const main = carregarMain();
  assert.strictEqual(await main.invocar('save-gemini-token', 'nova'), true);
  assert.strictEqual(textoGravado(main, 'secret_key.json'), JSON.stringify({ apiKey: 'nova', geminiKey: 'nova', updatedAt: AGORA }, null, 2));

  gravar(path.join(main.pasta('userData'), 'secret_key.json'), JSON.stringify({ outro: 1, apiKey: 'velha', updatedAt: 1 }));
  assert.strictEqual(await main.invocar('save-gemini-token', 'segunda'), true);
  assert.strictEqual(textoGravado(main, 'secret_key.json'), JSON.stringify({ outro: 1, apiKey: 'segunda', updatedAt: AGORA, geminiKey: 'segunda' }, null, 2));

  gravar(path.join(main.pasta('userData'), 'secret_key.json'), '{quebrado');
  assert.strictEqual(await main.invocar('save-gemini-token', 'terceira'), true);
  assert.deepStrictEqual(lerGravado(main, 'secret_key.json'), { apiKey: 'terceira', geminiKey: 'terceira', updatedAt: AGORA });

  gravar(path.join(main.pasta('userData'), 'secret_key.json'), 'null');
  assert.strictEqual(await main.invocar('save-gemini-token', 'quarta'), false);
  assert.strictEqual(textoGravado(main, 'secret_key.json'), 'null');

  const bloqueado = carregarMain();
  fs.mkdirSync(path.join(bloqueado.pasta('userData'), 'secret_key.json'), { recursive: true });
  assert.strictEqual(await bloqueado.invocar('save-gemini-token', 'k'), false);
});

test('app.getGeminiToken lê o mesmo arquivo do get-gemini-token e avisa no console quando quebra', async () => {
  const { main } = carregarComArranqueCompleto();
  const arquivo = path.join(main.pasta('userData'), 'secret_key.json');
  const cenas = [
    [AUSENTE, undefined, null],
    [AUSENTE, 'do-ambiente', 'do-ambiente'],
    ['{"apiKey":"a","geminiKey":"g"}', 'do-ambiente', 'a'],
    ['{"geminiKey":"g"}', 'do-ambiente', 'g'],
    ['{}', 'do-ambiente', 'do-ambiente'],
    ['{quebrado', 'do-ambiente', 'do-ambiente'],
    ['{quebrado', undefined, null],
  ];
  for (const [conteudo, valorDoAmbiente, esperado] of cenas) {
    fs.rmSync(arquivo, { force: true });
    if (conteudo !== AUSENTE) gravar(arquivo, conteudo);
    const { resultado, chamadas } = await anotandoConsole('error', () => comAmbiente({ GEMINI_API_KEY: valorDoAmbiente }, () => main.app.getGeminiToken()));
    assert.strictEqual(resultado, esperado);
    const quebrou = conteudo === '{quebrado';
    assert.strictEqual(chamadas.length, quebrou ? 1 : 0);
    if (quebrou) assert.strictEqual(chamadas[0][0], '[Brain-Link] Error fetching token:');
  }
});
