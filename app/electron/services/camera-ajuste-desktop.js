'use strict';

const { execFile } = require('child_process');

const CHAVE_PADRAO = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam\\NonPackaged';
const VALOR_DO_AJUSTE = /^\s*Value\s+REG_SZ\s+(\S+)\s*$/m;

const consultarRegistro = (chave) => new Promise((resolve) => {
  execFile('reg', ['query', chave, '/v', 'Value'], { windowsHide: true, timeout: 5000 }, (erro, saida) => resolve(erro ? '' : String(saida)));
});

async function lerAjusteDosAppsDaAreaDeTrabalho({ consultar = consultarRegistro, chave = CHAVE_PADRAO } = {}) {
  const achado = VALOR_DO_AJUSTE.exec(await consultar(chave));
  return achado ? achado[1] : null;
}

const appsDaAreaDeTrabalhoNegados = async (leitor) => (await leitor()) === 'Deny';

module.exports = { lerAjusteDosAppsDaAreaDeTrabalho, appsDaAreaDeTrabalhoNegados, CHAVE_PADRAO };
