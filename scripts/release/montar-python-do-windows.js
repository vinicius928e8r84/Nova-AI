'use strict';

const path = require('path');
const { spawn } = require('child_process');
const { montarPythonEmbutido } = require('./python-embutido-windows');

function rodar(comando, args) {
  return new Promise((resolver, rejeitar) => {
    spawn(comando, args, { stdio: 'inherit', windowsHide: true })
      .on('error', rejeitar)
      .on('close', (codigo) => (codigo === 0 ? resolver() : rejeitar(new Error(`${comando} saiu com ${codigo}`))));
  });
}

if (require.main === module) {
  const [destino, requisitos] = process.argv.slice(2).map((caminho) => path.resolve(caminho));
  montarPythonEmbutido({ destino, requisitos, rodar })
    .then(() => console.log(`Python embutido em ${destino}`))
    .catch((erro) => {
      console.error(erro.message);
      process.exit(1);
    });
}
