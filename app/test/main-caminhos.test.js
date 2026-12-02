'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { carregarMain } = require('./ajuda/carregar-main');

const GRAVADORES_DA_PASTA_DO_USUARIO = [
  ['save-gemini-token', ['chave-gemini'], 'secret_key.json'],
];

const ARQUIVOS_DO_BACKUP = ['secret_key.json'];

const ARQUIVOS_DA_MIGRACAO = ['secret_key.json'];

function gravar(arquivo, conteudo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, conteudo);
}

function listar(pasta) {
  return fs.existsSync(pasta) ? fs.readdirSync(pasta).sort() : null;
}

function comPastaDeTrabalho(funcao) {
  const antes = process.cwd();
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-cwd-'));
  process.chdir(pasta);
  const restaurar = () => { process.chdir(antes); fs.rmSync(pasta, { recursive: true, force: true }); };
  return Promise.resolve().then(() => funcao(pasta)).finally(restaurar);
}

test('cada gravador de preferência escreve no arquivo certo da pasta do usuário', async () => {
  const main = carregarMain();
  const usuario = main.pasta('userData');
  for (const [canal, argumentos, arquivo] of GRAVADORES_DA_PASTA_DO_USUARIO) {
    assert.strictEqual(await main.invocar(canal, ...argumentos), true, canal);
    assert.ok(fs.existsSync(path.join(usuario, arquivo)), `${canal} -> ${arquivo}`);
  }
  const gravados = fs.readdirSync(usuario).sort();
  assert.deepStrictEqual(gravados, GRAVADORES_DA_PASTA_DO_USUARIO.map(([, , arquivo]) => arquivo).sort());
});

test('migração: copia do perfil Stonic AI só a lista conhecida e nunca por cima do que já existe', () => {
  const copiada = carregarMain({
    preparar: (raiz) => {
      for (const arquivo of ARQUIVOS_DA_MIGRACAO) gravar(path.join(raiz, 'Stonic AI', arquivo), `antigo-${arquivo}`);
      gravar(path.join(raiz, 'Stonic AI', 'outro.json'), 'fora da lista');
    },
  });
  assert.deepStrictEqual(listar(copiada.pasta('userData')), ARQUIVOS_DA_MIGRACAO.slice().sort());
  assert.strictEqual(fs.readFileSync(path.join(copiada.pasta('userData'), 'secret_key.json'), 'utf8'), 'antigo-secret_key.json');

  const existente = carregarMain({
    preparar: (raiz) => {
      gravar(path.join(raiz, 'Stonic AI', 'secret_key.json'), 'antigo');
      gravar(path.join(raiz, 'userData', 'secret_key.json'), 'ja-existe');
    },
  });
  assert.strictEqual(fs.readFileSync(path.join(existente.pasta('userData'), 'secret_key.json'), 'utf8'), 'ja-existe');
});

test('migração: a abertura não cria pasta nenhuma em Documentos', () => {
  const main = carregarMain();
  assert.strictEqual(listar(main.pasta('documents')), null);
});

test('sync-configuration-backup exportar: junta os arquivos conhecidos em config_bak_C.dat e deixa de fora o que não é da lista', async () => {
  await comPastaDeTrabalho(async (pasta) => {
    const main = carregarMain();
    const usuario = main.pasta('userData');
    gravar(path.join(usuario, 'secret_key.json'), '{"apiKey":"k"}');
    gravar(path.join(usuario, 'memories.json'), '{"fora":1}');
    const resposta = await main.invocar('sync-configuration-backup', { action: 'export' });
    assert.deepStrictEqual(resposta, { success: true, count: 1 });
    const esperado = { 'secret_key.json': { apiKey: 'k' } };
    assert.strictEqual(fs.readFileSync(path.join(pasta, 'config_bak_C.dat'), 'utf8'), JSON.stringify(esperado, null, 2));
  });
});

test('sync-configuration-backup exportar: o arquivo da lista entra no backup', async () => {
  await comPastaDeTrabalho(async (pasta) => {
    const main = carregarMain();
    for (const arquivo of ARQUIVOS_DO_BACKUP.slice().reverse()) gravar(path.join(main.pasta('userData'), arquivo), JSON.stringify({ de: arquivo }));
    assert.deepStrictEqual(await main.invocar('sync-configuration-backup', { action: 'export' }), { success: true, count: 1 });
    const backup = JSON.parse(fs.readFileSync(path.join(pasta, 'config_bak_C.dat'), 'utf8'));
    assert.deepStrictEqual(Object.keys(backup), ARQUIVOS_DO_BACKUP);
    assert.deepStrictEqual(backup['secret_key.json'], { de: 'secret_key.json' });
  });
});

test('sync-configuration-backup exportar: sem nenhum arquivo grava um backup vazio', async () => {
  await comPastaDeTrabalho(async (pasta) => {
    const main = carregarMain();
    assert.deepStrictEqual(await main.invocar('sync-configuration-backup', { action: 'export' }), { success: true, count: 0 });
    assert.strictEqual(fs.readFileSync(path.join(pasta, 'config_bak_C.dat'), 'utf8'), '{}');
  });
});

test('sync-configuration-backup importar: sem backup, com backup e com backup quebrado', async () => {
  await comPastaDeTrabalho(async (pasta) => {
    const main = carregarMain();
    assert.deepStrictEqual(await main.invocar('sync-configuration-backup', { action: 'import' }), { success: false, error: 'Backup file not found' });

    gravar(path.join(pasta, 'config_bak_C.dat'), JSON.stringify({ 'secret_key.json': { apiKey: 'k' }, 'qualquer.json': [1] }));
    assert.deepStrictEqual(await main.invocar('sync-configuration-backup', { action: 'import' }), { success: true, count: 2 });
    assert.strictEqual(fs.readFileSync(path.join(main.pasta('userData'), 'secret_key.json'), 'utf8'), JSON.stringify({ apiKey: 'k' }, null, 2));
    assert.strictEqual(fs.readFileSync(path.join(main.pasta('userData'), 'qualquer.json'), 'utf8'), JSON.stringify([1], null, 2));

    gravar(path.join(pasta, 'config_bak_C.dat'), '{quebrado');
    let mensagem;
    try { JSON.parse('{quebrado'); } catch (erro) { mensagem = erro.message; }
    assert.deepStrictEqual(await main.invocar('sync-configuration-backup', { action: 'import' }), { success: false, error: mensagem });
  });
});

test('sync-configuration-backup: ação desconhecida', async () => {
  const main = carregarMain();
  assert.deepStrictEqual(await main.invocar('sync-configuration-backup', { action: 'apagar' }), { success: false, error: 'Invalid action' });
});
