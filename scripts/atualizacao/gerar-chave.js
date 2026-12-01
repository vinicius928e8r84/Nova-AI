'use strict';
const fs = require('fs');
const path = require('path');
const { gerarParDeChaves } = require('../../app/electron/services/atualizador-mac-assinatura');

const RAIZ_DO_REPOSITORIO = path.resolve(__dirname, '..', '..');
const CHAVE_PUBLICA_NO_APP = path.join(RAIZ_DO_REPOSITORIO, 'app', 'electron', 'services', 'atualizacao-chave-publica.js');

function estaDentroDoRepositorio(pasta) {
  const relativo = path.relative(RAIZ_DO_REPOSITORIO, path.resolve(pasta));
  return !relativo.startsWith('..') && !path.isAbsolute(relativo);
}

function conferirDestinos({ pastaDaChavePrivada, arquivoDaChavePrivada, arquivoDaChavePublica }) {
  if (!pastaDaChavePrivada) throw new Error('Diga a pasta, fora do repositório, onde guardar a chave privada.');
  if (estaDentroDoRepositorio(pastaDaChavePrivada)) throw new Error('A chave privada não pode ficar dentro do repositório.');
  const jaExiste = [arquivoDaChavePrivada, arquivoDaChavePublica].some((arquivo) => fs.existsSync(arquivo));
  if (jaExiste) throw new Error('Já existe uma chave nesse lugar. Apague a antiga de propósito antes de gerar outra.');
}

function gerarChave({ pastaDaChavePrivada, arquivoDaChavePublica = CHAVE_PUBLICA_NO_APP }) {
  const arquivoDaChavePrivada = path.join(String(pastaDaChavePrivada), 'atualizacao-chave-privada.pem');
  conferirDestinos({ pastaDaChavePrivada, arquivoDaChavePrivada, arquivoDaChavePublica });
  const { publicKey, privateKey } = gerarParDeChaves();
  fs.mkdirSync(pastaDaChavePrivada, { recursive: true });
  fs.writeFileSync(arquivoDaChavePrivada, privateKey, { mode: 0o600 });
  fs.writeFileSync(arquivoDaChavePublica, `module.exports = { chavePublica: ${JSON.stringify(publicKey)} };
`);
  return { arquivoDaChavePrivada, arquivoDaChavePublica };
}

if (require.main === module) {
  try {
    const { arquivoDaChavePrivada, arquivoDaChavePublica } = gerarChave({ pastaDaChavePrivada: process.argv[2] });
    console.log(`Chave privada: ${arquivoDaChavePrivada}`);
    console.log(`Chave pública: ${arquivoDaChavePublica}`);
  } catch (erro) {
    console.error(erro.message);
    process.exit(1);
  }
}

module.exports = { gerarChave };
