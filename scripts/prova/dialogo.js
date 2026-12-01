'use strict';

const CAMADA_DO_ALERTA_NO_MAC = 8;
const CLASSE_DA_CAIXA_DO_WINDOWS = '#32770';

const REGRAS = {
  mac: {
    appsDoSistema: ['UserNotificationCenter', 'SecurityAgent', 'CoreServicesUIAgent', 'universalAccessAuthWarn'],
    appsDoLote: ['Electron', 'Nova AI'],
    ehAlertaDoLote: (janela, regras) => janela.camada === CAMADA_DO_ALERTA_NO_MAC && regras.appsDoLote.includes(janela.app),
  },
  windows: {
    appsDoSistema: ['consent', 'smartscreen'],
    appsDoLote: ['electron', 'Nova AI', 'node', 'chrome'],
    titulosDoSistema: /Alerta de Segurança do Windows|Windows Security Alert|Controle de Conta de Usuário|User Account Control|Windows protegeu o computador|Windows protected your PC/i,
    ehAlertaDoLote: (janela, regras) => janela.classe === CLASSE_DA_CAIXA_DO_WINDOWS && regras.appsDoLote.includes(janela.app),
  },
};

const ehDoSistema = (janela, regras) => regras.appsDoSistema.includes(janela.app) || Boolean(regras.titulosDoSistema && regras.titulosDoSistema.test(janela.titulo || ''));

const ehDialogo = (janela, regras) => ehDoSistema(janela, regras) || regras.ehAlertaDoLote(janela, regras);

function acharDialogo(plataforma, janelas) {
  const regras = REGRAS[plataforma];
  const achada = janelas.find(janela => ehDialogo(janela, regras));
  return achada ? { titulo: achada.titulo || '', app: achada.app } : null;
}

const linhaDoDialogo = ({ titulo, app }) => `DIÁLOGO: ${titulo || '(sem título)'} ${app}`;

class ErroDeDialogo extends Error {
  constructor(dialogo) {
    super(linhaDoDialogo(dialogo));
    this.name = 'ErroDeDialogo';
    this.dialogo = dialogo;
  }
}

module.exports = { ErroDeDialogo, acharDialogo, linhaDoDialogo };
