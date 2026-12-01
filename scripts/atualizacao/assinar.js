'use strict';
const fs = require('fs');
const { assinarPacote, resumirArquivo } = require('../../app/electron/services/atualizador-mac-assinatura');

async function assinarZip({ zip, versao, arquivoDaChavePrivada }) {
  const faltaArgumento = [zip, versao, arquivoDaChavePrivada].some((argumento) => !argumento);
  if (faltaArgumento) throw new Error('Uso: node scripts/atualizacao/assinar.js <pacote.zip> <versão> <chave-privada.pem>');
  const resumo = await resumirArquivo(zip);
  const assinatura = assinarPacote({ chavePrivada: fs.readFileSync(arquivoDaChavePrivada, 'utf8'), versao, ...resumo });
  const arquivoDaAssinatura = `${zip}.sig`;
  fs.writeFileSync(arquivoDaAssinatura, `${assinatura}\n`);
  return arquivoDaAssinatura;
}

if (require.main === module) {
  const [zip, versao, arquivoDaChavePrivada] = process.argv.slice(2);
  assinarZip({ zip, versao, arquivoDaChavePrivada })
    .then((arquivo) => console.log(`Assinatura: ${arquivo}`))
    .catch((erro) => {
      console.error(erro.message);
      process.exit(1);
    });
}

module.exports = { assinarZip };
