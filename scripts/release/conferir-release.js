'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { assinaturaConfere, resumirArquivo } = require('../../app/electron/services/atualizador-mac-assinatura');
const { recusadas } = require('./chaves-recusadas.json');

const MANIFESTOS = ['latest.yml', 'latest-mac.yml'];

const impressaoDaChave = (chavePublica) => crypto.createHash('sha256').update(String(chavePublica).trim()).digest('hex');
const campoDoManifesto = (texto, campo) => (new RegExp(`^${campo}:\\s*(.+)$`, 'm').exec(texto) || [])[1]?.trim().replace(/^['"]|['"]$/g, '');

function conferirChave({ chavePrivada, chavePublicaDoApp }) {
  if (!chavePrivada || !String(chavePrivada).includes('PRIVATE KEY')) throw new Error('O segredo do Environment release está vazio ou não é uma chave privada. Siga docs/atualizacao-automatica.md.');
  const publicaDaPrivada = crypto.createPublicKey(chavePrivada).export({ type: 'spki', format: 'pem' });
  const recusada = recusadas.find((chave) => chave.impressao === impressaoDaChave(chavePublicaDoApp));
  if (recusada) throw new Error(`A chave pública que está no app é uma chave recusada (${recusada.motivo}). Troque pela nova, como diz docs/atualizacao-automatica.md.`);
  if (impressaoDaChave(publicaDaPrivada) !== impressaoDaChave(chavePublicaDoApp)) throw new Error('A chave privada do Environment release não é a par da chave pública que está dentro do app: o app instalado recusaria a atualização. Nada foi assinado.');
}

function lerManifesto(pasta, manifesto) {
  const texto = fs.readFileSync(path.join(pasta, manifesto), 'utf8');
  const [versao, nome, sha512] = ['version', 'path', 'sha512'].map((campo) => campoDoManifesto(texto, campo));
  return { versao, nome, sha512 };
}

function lerAssinatura(arquivo, nome) {
  if (!fs.existsSync(`${arquivo}.sig`)) throw new Error(`${nome} está sem a assinatura (${nome}.sig)`);
  return fs.readFileSync(`${arquivo}.sig`, 'utf8');
}

function exigir(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
}

async function conferirManifesto({ pasta, manifesto, versao, chavePublica }) {
  const lido = lerManifesto(pasta, manifesto);
  const { nome } = lido;
  exigir(lido.versao === versao, `${manifesto} diz versão ${lido.versao} e a release é ${versao}`);
  const arquivo = path.join(pasta, nome);
  exigir(fs.existsSync(arquivo), `${manifesto} aponta para ${nome}, que não está na release`);
  const resumo = await resumirArquivo(arquivo);
  exigir(resumo.sha512 === lido.sha512, `${manifesto}: o SHA-512 de ${nome} não bate com o do arquivo`);
  const assinatura = lerAssinatura(arquivo, nome);
  exigir(assinaturaConfere({ chavePublica, assinatura, versao, ...resumo }), `A assinatura de ${nome} não confere com a chave pública do app`);
  return nome;
}

async function conferirArtefatos({ pasta, versao, chavePublica }) {
  const conferidos = [];
  for (const manifesto of MANIFESTOS) conferidos.push(await conferirManifesto({ pasta, manifesto, versao, chavePublica }));
  return conferidos;
}

if (require.main === module) {
  const [acao, alvo, versao] = process.argv.slice(2);
  const { chavePublica } = require('../../app/electron/services/atualizacao-chave-publica');
  Promise.resolve().then(async () => {
    if (acao === 'chave') {
      conferirChave({ chavePrivada: fs.readFileSync(alvo, 'utf8'), chavePublicaDoApp: chavePublica });
      console.log('A chave privada do Environment é a par da chave pública do app.');
    } else if (acao === 'artefatos') {
      console.log(`Conferido: ${(await conferirArtefatos({ pasta: alvo, versao, chavePublica })).join(', ')}`);
    } else {
      throw new Error('Uso: node scripts/release/conferir-release.js chave <chave-privada.pem> | artefatos <pasta> <versão>');
    }
  }).catch((erro) => {
    console.error(erro.message);
    process.exit(1);
  });
}

module.exports = { conferirChave, conferirArtefatos, impressaoDaChave, MANIFESTOS };
