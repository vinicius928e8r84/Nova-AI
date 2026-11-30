'use strict';
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { carregarMain, comPlataforma } = require('./carregar-main');

const PASTA_DO_MAIN = path.join(__dirname, '..', '..', 'electron');
const PASTA_DO_APP = path.join(PASTA_DO_MAIN, '..');
const ICONE_EMPACOTADO = 'nova.png';
const AMBIENTE_LIMPO = {
  NODE_ENV: undefined,
  NOVA_SMOKE_TEST: undefined,
  NOVA_SMOKE_DIR: undefined,
  NOVA_TEST_INSTANCE: undefined,
  NOVA_TEST_PORT: undefined,
};

function novoEstado() {
  return {
    eventos: [],
    criados: {},
    falhas: {},
    erros: [],
    bandeja: null,
    menus: [],
    menusDoApp: [],
    permissoes: {},
    cabecalhosEnviados: [],
    cabecalhosRecebidos: [],
    encerramento: null,
    desligando: false,
    iosDisponivel: true,
    servidores: [],
    processosDaPalavra: [],
  };
}

function registrarEvento(estado, evento) {
  estado.eventos.push(evento);
  const falha = estado.falhas[evento];
  return falha ? Promise.reject(falha) : Promise.resolve();
}

function classeFalsa(nome, metodos, estado) {
  class Falsa {
    constructor(...argumentos) {
      this.argumentos = argumentos;
      this.mainWindow = argumentos[0];
      this.chamadas = [];
      estado.criados[nome] = [...(estado.criados[nome] || []), this];
      estado.eventos.push(`${nome}.novo`);
    }
  }
  for (const metodo of metodos) {
    Falsa.prototype[metodo] = function chamar(...argumentos) {
      this.chamadas.push([metodo, ...argumentos]);
      return registrarEvento(estado, `${nome}.${metodo}`);
    };
  }
  return Falsa;
}

function processoFalso(estado) {
  const processo = new EventEmitter();
  processo.stdout = new EventEmitter();
  processo.stderr = new EventEmitter();
  processo.mortes = 0;
  processo.kill = () => { processo.mortes++; registrarEvento(estado, 'palavra.kill'); };
  return processo;
}

function servidorFalso(estado, tratador) {
  const servidor = {
    tratador,
    escutas: [],
    ouvintes: {},
    listen(...argumentos) { servidor.escutas.push(argumentos); },
    on(evento, ouvinte) { servidor.ouvintes[evento] = ouvinte; },
    close() { estado.eventos.push('servidor.close'); },
  };
  estado.servidores.push(servidor);
  return servidor;
}

function desligamentoFalso(estado) {
  return {
    registerShutdown: (app, executar, limpeza) => {
      estado.encerramento = { executar, limpeza };
      return () => estado.desligando;
    },
    createWindowsProcessCleanup: () => 'limpeza-do-windows',
    createProcessCleanup: (pasta) => `limpeza-do-mac:${pasta}`,
  };
}

function servicosFalsos(estado) {
  const classe = (nome, metodos = []) => classeFalsa(nome, metodos, estado);
  const evento = (nome) => () => registrarEvento(estado, nome);
  return {
    http: { createServer: (tratador) => servidorFalso(estado, tratador) },
    child_process: {
      spawn: (comando, argumentos, opcoes) => {
        const processo = processoFalso(estado);
        estado.processosDaPalavra.push({ comando, argumentos, opcoes, processo });
        return processo;
      },
    },
    './services/ytdlp-manager': classe('ytdlp'),
    './services/virtual-cam-injector': classe('camera-virtual'),
    './services/agent-swarm-controller': classe('enxame'),
    './services/nova-human-controller': classe('humano'),
    './services/antigravity-controller': classe('antigravity'),
    './services/nova-studio-controller': classe('estudio'),
    './services/physicalMobileService': classe('celular-fisico'),
    './services/live-cam-bridge': classe('ponte-da-camera', ['stopServer']),
    './services/whatsapp-manager': classe('whatsapp', ['initialize', 'updateMainWindow', 'shutdown']),
    './services/telegram-manager': classe('telegram', ['autoConnect', 'updateMainWindow', 'stopConnectionCheck']),
    './services/remote-access': classe('acesso-remoto', ['setDesktopCallback', 'start', 'stop']),
    './services/browserFarmService': classe('farm', ['loadProfiles', 'registerIPC']),
    './services/ios-bridge': { PORT: 4321, start: evento('ios-bridge.start'), stop: evento('ios-bridge.stop') },
    './services/cam-live-service': {
      register: () => ({ iphone: { stop: evento('cam-live.iphone.stop') }, stop: evento('cam-live.stop') }),
    },
    './services/ios-tools': { available: () => estado.iosDisponivel },
    './services/rtmp-server': {
      startRtmpServer: evento('rtmp.start'),
      stopBroadcast: evento('rtmp.stopBroadcast'),
      stopRtmpServer: evento('rtmp.stopRtmpServer'),
    },
    './services/nova-shutdown': desligamentoFalso(estado),
    './services/nova-desktop-parity': require('../../electron/services/nova-desktop-parity'),
  };
}

function sessaoFalsa(estado) {
  const comRequisicoes = (nome) => ({
    webRequest: {
      onBeforeSendHeaders: (filtro, tratador) => estado.cabecalhosEnviados.push({ sessao: nome, filtro, tratador }),
      onHeadersReceived: (...argumentos) => estado.cabecalhosRecebidos.push(argumentos),
    },
  });
  return {
    defaultSession: {
      ...comRequisicoes('padrao'),
      setPermissionRequestHandler: (tratador) => { estado.permissoes.pedido = tratador; },
      setPermissionCheckHandler: (tratador) => { estado.permissoes.checagem = tratador; },
    },
    fromPartition: (nome) => comRequisicoes(nome),
  };
}

function electronFalso(estado) {
  class Bandeja {
    constructor(imagem) {
      if (estado.falhas.bandeja) throw estado.falhas.bandeja;
      this.imagem = imagem;
      this.ouvintes = {};
      estado.bandeja = this;
    }
    setContextMenu(menu) { this.menu = menu; }
    setToolTip(dica) { this.dica = dica; }
    on(nome, ouvinte) { this.ouvintes[nome] = ouvinte; }
  }
  return {
    Tray: Bandeja,
    Menu: {
      buildFromTemplate: (modelo) => {
        const menu = { modelo };
        estado.menus.push(menu);
        return menu;
      },
      setApplicationMenu: (menu) => { estado.menusDoApp.push(menu); },
    },
    nativeImage: {
      createFromPath: (caminho) => ({ caminho, resize: (tamanho) => ({ caminho, tamanho }) }),
    },
    session: sessaoFalsa(estado),
  };
}

function propriedadesDoApp() {
  return {
    physicalMobileService: undefined,
    liveCamBridgeService: undefined,
  };
}

function prepararArquivos({ semIcone, whatsapp }) {
  return (raiz) => {
    if (!semIcone) {
      fs.mkdirSync(path.join(raiz, 'public'), { recursive: true });
      fs.writeFileSync(path.join(raiz, 'public', ICONE_EMPACOTADO), 'icone');
    }
    if (whatsapp) {
      fs.mkdirSync(path.join(raiz, 'userData'), { recursive: true });
      fs.writeFileSync(path.join(raiz, 'userData', 'whatsapp_settings.json'), typeof whatsapp === 'string' ? whatsapp : JSON.stringify(whatsapp));
    }
  };
}

function definirVariavel(nome, valor) {
  if (valor === undefined) delete process.env[nome];
  else process.env[nome] = valor;
}

function comAmbiente(t, valores) {
  const antes = {};
  for (const [nome, valor] of Object.entries({ ...AMBIENTE_LIMPO, ...valores })) {
    antes[nome] = process.env[nome];
    definirVariavel(nome, valor);
  }
  t.after(() => {
    for (const [nome, valor] of Object.entries(antes)) definirVariavel(nome, valor);
  });
}

function capturarConsole(t, estado) {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'info', () => {});
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', (...argumentos) => { estado.erros.push(argumentos); });
}

function carregarCompleto(t, opcoes = {}) {
  const { plataforma = 'darwin', ambiente = {}, modulos = {}, electron = {}, semIcone = false, whatsapp = null, falhas = {}, iosDisponivel = true, instanciaUnica = true } = opcoes;
  const estado = { ...novoEstado(), falhas, iosDisponivel };
  comAmbiente(t, ambiente);
  capturarConsole(t, estado);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const main = comPlataforma(plataforma, () => carregarMain({
    arranqueCompleto: true,
    instanciaUnica,
    preparar: prepararArquivos({ semIcone, whatsapp }),
    modulos: { ...servicosFalsos(estado), ...modulos },
    electron: { ...electronFalso(estado), ...electron },
    propriedadesDoApp: propriedadesDoApp(),
  }));
  t.after(() => estado.encerramento?.executar());
  return { main, estado };
}

async function esperarFila() {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
}

function ouvinteDoWebContents(main, evento) {
  const registros = main.registro.filter((r) => r.nome === 'webContents.on' && r.args[0] === evento);
  return registros[registros.length - 1].args[1];
}

function ouvinteUnicoDoWebContents(main, evento) {
  const registros = main.registro.filter((r) => r.nome === 'webContents.once' && r.args[0] === evento);
  return registros[registros.length - 1].args[1];
}

function chamadasDaJanela(janela, nome) {
  return janela.chamadas.filter(([chamada]) => chamada === nome);
}

function recriarJanela(main) {
  main.janelas.length = 0;
  main.emitirNoApp('activate');
  return main.janelas[0];
}

module.exports = {
  PASTA_DO_MAIN,
  PASTA_DO_APP,
  ICONE_EMPACOTADO,
  carregarCompleto,
  comPlataforma,
  esperarFila,
  ouvinteDoWebContents,
  ouvinteUnicoDoWebContents,
  chamadasDaJanela,
  recriarJanela,
};
