'use strict';

const { execFile } = require('child_process');

const CONSENT_STORE = 'Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam';
const CHAVE_DO_APARELHO = `HKLM\\${CONSENT_STORE}`;
const CHAVE_GERAL_DO_USUARIO = `HKCU\\${CONSENT_STORE}`;
const CHAVE_PADRAO = `${CHAVE_GERAL_DO_USUARIO}\\NonPackaged`;
const CHAVES_DA_CAMERA = [CHAVE_DO_APARELHO, CHAVE_GERAL_DO_USUARIO, CHAVE_PADRAO];
const VALOR_DO_AJUSTE = /^\s*Value\s+REG_SZ\s+(\S+)\s*$/m;

const consultarRegistro = (chave) => new Promise((resolve) => {
  execFile('reg', ['query', chave, '/v', 'Value'], { windowsHide: true, timeout: 5000 }, (erro, saida) => resolve(erro ? '' : String(saida)));
});

async function lerAjusteDosAppsDaAreaDeTrabalho({ consultar = consultarRegistro, chave = CHAVE_PADRAO } = {}) {
  const achado = VALOR_DO_AJUSTE.exec(await consultar(chave));
  return achado ? achado[1] : null;
}

const lerAjustesDaCamera = ({ consultar = consultarRegistro, chaves = CHAVES_DA_CAMERA } = {}) => (
  Promise.all(chaves.map((chave) => lerAjusteDosAppsDaAreaDeTrabalho({ consultar, chave })))
);

const appsDaAreaDeTrabalhoNegados = async (leitor) => [].concat(await leitor()).includes('Deny');

module.exports = { lerAjusteDosAppsDaAreaDeTrabalho, lerAjustesDaCamera, appsDaAreaDeTrabalhoNegados, CHAVE_PADRAO, CHAVE_DO_APARELHO, CHAVE_GERAL_DO_USUARIO, CHAVES_DA_CAMERA };
