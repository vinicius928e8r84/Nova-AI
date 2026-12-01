'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { assinarPacote, assinaturaConfere, resumirArquivo, gerarParDeChaves } = require('../atualizador-mac-assinatura');

const PACOTE = { versao: '1.2.0', sha512: 'AAAA', tamanho: 1234 };

test('a assinatura feita com a chave privada confere com a pública e só com o pacote exato', () => {
  const { publicKey, privateKey } = gerarParDeChaves();
  const assinatura = assinarPacote({ chavePrivada: privateKey, ...PACOTE });
  assert.strictEqual(assinaturaConfere({ chavePublica: publicKey, assinatura, ...PACOTE }), true);
  assert.strictEqual(assinaturaConfere({ chavePublica: publicKey, assinatura: `${assinatura}\n`, ...PACOTE }), true);
  for (const trocado of [{ versao: '1.2.1' }, { sha512: 'BBBB' }, { tamanho: 1235 }]) {
    assert.strictEqual(assinaturaConfere({ chavePublica: publicKey, assinatura, ...PACOTE, ...trocado }), false);
  }
});

test('assinatura de outra chave, lixo e chave que não é Ed25519 são recusados', () => {
  const dona = gerarParDeChaves();
  const outra = gerarParDeChaves();
  const deOutra = assinarPacote({ chavePrivada: outra.privateKey, ...PACOTE });
  assert.strictEqual(assinaturaConfere({ chavePublica: dona.publicKey, assinatura: deOutra, ...PACOTE }), false);
  assert.strictEqual(assinaturaConfere({ chavePublica: dona.publicKey, assinatura: 'isto não é uma assinatura', ...PACOTE }), false);
  assert.strictEqual(assinaturaConfere({ chavePublica: dona.publicKey, assinatura: undefined, ...PACOTE }), false);
  assert.strictEqual(assinaturaConfere({ chavePublica: 'não é uma chave', assinatura: deOutra, ...PACOTE }), false);
  const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const chaveRsa = rsa.publicKey.export({ type: 'spki', format: 'pem' });
  assert.strictEqual(assinaturaConfere({ chavePublica: chaveRsa, assinatura: deOutra, ...PACOTE }), false);
});

test('resumirArquivo devolve o sha512 em base64 e o tamanho do arquivo', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-resumo-'));
  try {
    const arquivo = path.join(pasta, 'pacote.zip');
    fs.writeFileSync(arquivo, 'conteúdo do pacote');
    assert.deepStrictEqual(await resumirArquivo(arquivo), {
      sha512: 'sFoIW7XI27O3/ejdI3VQssFBcBO+WJMIVRLYQ62uoDOOESTURSxHXPELcU/u1I/SyewCtJLJZByanX2hH38Duw==',
      tamanho: Buffer.byteLength('conteúdo do pacote'),
    });
    await assert.rejects(resumirArquivo(path.join(pasta, 'não-existe.zip')), { code: 'ENOENT' });
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});
