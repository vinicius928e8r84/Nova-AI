const crypto = require('crypto');
const fs = require('fs');

const ASSUNTO_DA_ASSINATURA = 'nova-atualizacao-mac-v1';
const TIPO_DA_CHAVE = 'ed25519';

function declaracaoDoPacote({ versao, sha512, tamanho }) {
  return Buffer.from([ASSUNTO_DA_ASSINATURA, `versao=${versao}`, `sha512=${sha512}`, `tamanho=${tamanho}`].join('\n'));
}

function assinarPacote({ chavePrivada, ...pacote }) {
  return crypto.sign(null, declaracaoDoPacote(pacote), chavePrivada).toString('base64');
}

function ehChavePublicaEd25519(chavePublica) {
  return crypto.createPublicKey(chavePublica).asymmetricKeyType === TIPO_DA_CHAVE;
}

function assinaturaConfere({ chavePublica, assinatura, ...pacote }) {
  try {
    if (!ehChavePublicaEd25519(chavePublica)) return false;
    return crypto.verify(null, declaracaoDoPacote(pacote), chavePublica, Buffer.from(String(assinatura).trim(), 'base64'));
  } catch (_) {
    return false;
  }
}

function resumirArquivo(caminho) {
  return new Promise((resolver, rejeitar) => {
    const resumo = crypto.createHash('sha512');
    let tamanho = 0;
    fs.createReadStream(caminho)
      .on('data', (pedaco) => {
        tamanho += pedaco.length;
        resumo.update(pedaco);
      })
      .on('error', rejeitar)
      .on('end', () => resolver({ sha512: resumo.digest('base64'), tamanho }));
  });
}

function gerarParDeChaves() {
  return crypto.generateKeyPairSync(TIPO_DA_CHAVE, {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

module.exports = { assinarPacote, assinaturaConfere, resumirArquivo, gerarParDeChaves };
