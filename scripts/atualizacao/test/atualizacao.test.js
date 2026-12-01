'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { gerarChave } = require('../gerar-chave');
const { assinarZip } = require('../assinar');
const { assinaturaConfere, resumirArquivo } = require('../../../app/electron/services/atualizador-mac-assinatura');

function comPastaTemporaria(corpo) {
  return async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-atualizacao-'));
    try {
      await corpo(pasta);
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  };
}

test('gerar-chave guarda a privada fora do repositório com acesso só do dono e a pública no lugar pedido', comPastaTemporaria(async (pasta) => {
  const arquivoDaChavePublica = path.join(pasta, 'app', 'chave-publica.pem');
  fs.mkdirSync(path.dirname(arquivoDaChavePublica));
  const resultado = gerarChave({ pastaDaChavePrivada: path.join(pasta, 'privada'), arquivoDaChavePublica });
  assert.match(fs.readFileSync(resultado.arquivoDaChavePrivada, 'utf8'), /BEGIN PRIVATE KEY/);
  assert.match(fs.readFileSync(arquivoDaChavePublica, 'utf8'), /BEGIN PUBLIC KEY/);
  assert.strictEqual(fs.statSync(resultado.arquivoDaChavePrivada).mode & 0o077, 0);
  assert.throws(() => gerarChave({ pastaDaChavePrivada: path.join(pasta, 'privada'), arquivoDaChavePublica }), /Já existe uma chave/);
}));

test('gerar-chave recusa guardar a privada dentro do repositório ou sem pasta', () => {
  const raiz = path.resolve(__dirname, '..', '..', '..');
  assert.throws(() => gerarChave({ pastaDaChavePrivada: path.join(raiz, 'app') }), /não pode ficar dentro do repositório/);
  assert.throws(() => gerarChave({ pastaDaChavePrivada: raiz }), /não pode ficar dentro do repositório/);
  assert.throws(() => gerarChave({ pastaDaChavePrivada: undefined }), /Diga a pasta/);
});

test('assinar grava ao lado do zip uma assinatura que o app confere com a chave pública, e só com a versão certa', comPastaTemporaria(async (pasta) => {
  const { arquivoDaChavePrivada, arquivoDaChavePublica } = gerarChave({ pastaDaChavePrivada: path.join(pasta, 'privada'), arquivoDaChavePublica: path.join(pasta, 'publica.pem') });
  const zip = path.join(pasta, 'Nova-2.0.0.zip');
  fs.writeFileSync(zip, 'pacote de mentira');
  const arquivoDaAssinatura = await assinarZip({ zip, versao: '2.0.0', arquivoDaChavePrivada });
  assert.strictEqual(arquivoDaAssinatura, `${zip}.sig`);
  const dados = { chavePublica: fs.readFileSync(arquivoDaChavePublica, 'utf8'), assinatura: fs.readFileSync(arquivoDaAssinatura, 'utf8'), ...(await resumirArquivo(zip)) };
  assert.strictEqual(assinaturaConfere({ ...dados, versao: '2.0.0' }), true);
  assert.strictEqual(assinaturaConfere({ ...dados, versao: '2.0.1' }), false);
  await assert.rejects(assinarZip({ zip, versao: '2.0.0' }), /Uso: node scripts\/atualizacao\/assinar.js/);
}));

test('o comando assinar.js sai com erro e mensagem quando faltam argumentos', () => {
  const resultado = spawnSync(process.execPath, [path.join(__dirname, '..', 'assinar.js')], { encoding: 'utf8' });
  assert.strictEqual(resultado.status, 1);
  assert.match(resultado.stderr, /Uso: node scripts\/atualizacao\/assinar.js/);
});
