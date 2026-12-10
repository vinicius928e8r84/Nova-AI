'use strict';

const os = require('os');
const path = require('path');

const NOME_DA_CHAVE = 'id_ed25519';
const NOME_DOS_CONHECIDOS = 'known_hosts_iphone';
const ENDERECO_DO_IPHONE = '127.0.0.1';

function casaDoUsuario({ usuario = os.userInfo, env = process.env } = {}) {
  try {
    return usuario().homedir || env.HOME;
  } catch (erro) {
    return env.HOME;
  }
}

const chaveDoIphone = casa => path.join(casa, '.ssh', NOME_DA_CHAVE);
const conhecidosDoIphone = casa => path.join(casa, '.ssh', NOME_DOS_CONHECIDOS);

const ambienteDoIphoneAuto = (casa, base = process.env) => ({
  ...base,
  HOME: casa,
  IPHONE_SSH_HOST: ENDERECO_DO_IPHONE,
  IPHONE_SSH_IDENTITY: chaveDoIphone(casa),
  IPHONE_SSH_KNOWN_HOSTS: conhecidosDoIphone(casa),
});

module.exports = { ENDERECO_DO_IPHONE, ambienteDoIphoneAuto, casaDoUsuario, chaveDoIphone, conhecidosDoIphone };
