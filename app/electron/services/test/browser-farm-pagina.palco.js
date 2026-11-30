'use strict';
const Module = require('module');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { marcarCaminhos } = require('./caminhos-do-palco');

const PASTA_DOS_SERVICOS = path.join(__dirname, '..');
const SERVICO_OU_MODULO_DO_FARM = /^(browserFarmService|farm-[a-z-]+)\.js$/;
const resumoDoTexto = texto => `sha256:${crypto.createHash('sha256').update(texto).digest('hex')}:${texto.length}`;

const semente = () => {
  let estado = 20261129;
  return () => {
    estado = (estado * 1664525 + 1013904223) % 4294967296;
    return estado / 4294967296;
  };
};

function substituir(alvo, chave, valor) {
  const antes = alvo[chave];
  Object.defineProperty(alvo, chave, { value: valor, configurable: true, writable: true, enumerable: true });
  return () => Object.defineProperty(alvo, chave, { value: antes, configurable: true, writable: true, enumerable: true });
}

function tipoDoScript(texto) {
  if (texto.includes('const isEmail')) return 'detectar-email';
  if (texto.includes('notNowPatterns')) return 'fechar-avisos';
  if (texto.includes("Object.defineProperty(navigator, 'webdriver'")) return 'furtivo';
  if (texto.startsWith('window.scrollBy(')) return 'rolagem';
  return 'acao';
}

function responderAAcao(ambiente) {
  if (ambiente.cena.acaoLanca) throw new Error(ambiente.cena.acaoLanca);
  return Object.hasOwn(ambiente.cena, 'acaoDevolve') ? ambiente.cena.acaoDevolve : { success: true };
}

function responderALeituraDoEmail(ambiente) {
  if (ambiente.cena.emailLanca) throw new Error(ambiente.cena.emailLanca);
  return ambiente.cena.email;
}

function responderAosAvisos(ambiente) {
  if (ambiente.cena.avisosLancam) throw new Error(ambiente.cena.avisosLancam);
  return false;
}

function responderAARolagem(ambiente) {
  if (ambiente.cena.rolagemLanca) throw new Error(ambiente.cena.rolagemLanca);
  return undefined;
}

const RESPOSTAS_POR_TIPO = {
  'detectar-email': responderALeituraDoEmail,
  'fechar-avisos': responderAosAvisos,
  rolagem: responderAARolagem,
  acao: responderAAcao,
};

function rodarScript(ambiente, origem, argumento) {
  if (typeof argumento === 'function') {
    ambiente.anotar(origem, '<função>');
    return responderAARolagem(ambiente);
  }
  const tipo = tipoDoScript(argumento);
  ambiente.anotar(origem, tipo, tipo === 'rolagem' ? argumento : resumoDoTexto(argumento));
  const responder = RESPOSTAS_POR_TIPO[tipo];
  return responder ? responder(ambiente) : undefined;
}

function paginaFalsa(ambiente) {
  return {
    goto: async (endereco, opcoes) => {
      ambiente.anotar('pagina.goto', endereco, opcoes);
      if (ambiente.cena.paginaDemora) throw new Error('Timeout 15000ms exceeded');
    },
    evaluate: async argumento => rodarScript(ambiente, 'pagina.evaluate', argumento),
    bringToFront: async () => { ambiente.anotar('pagina.bringToFront'); },
  };
}

async function abrirOutraPagina(ambiente, pagina) {
  ambiente.anotar('contexto.newPage');
  if (ambiente.cena.novaPaginaFalha) throw new Error(ambiente.cena.novaPaginaFalha);
  return pagina;
}

function contextoFalso(ambiente) {
  const ouvintes = {};
  const pagina = paginaFalsa(ambiente);
  const paginas = ambiente.cena.semPaginas ? [] : [pagina];
  ambiente.contextos.push({ paginas });
  return {
    addInitScript: async texto => {
      ambiente.anotar('contexto.addInitScript', resumoDoTexto(texto));
      if (ambiente.cena.initScriptFalha) throw new Error(ambiente.cena.initScriptFalha);
    },
    pages: () => paginas,
    newPage: () => abrirOutraPagina(ambiente, pagina),
    on: (evento, funcao) => { ambiente.anotar('contexto.on', evento); ouvintes[evento] = funcao; },
    close: async () => {
      ambiente.anotar('contexto.close');
      if (ambiente.cena.fecharContextoFalha) throw new Error(ambiente.cena.fecharContextoFalha);
      if (ouvintes.close) ouvintes.close();
    },
  };
}

function listarAPasta(pasta) {
  return fs.existsSync(pasta) ? fs.readdirSync(pasta).sort() : null;
}

function falhaDoLancamento(ambiente) {
  const falhas = ambiente.cena.falhasDeLancamento || [];
  ambiente.lancamentos += 1;
  return falhas[ambiente.lancamentos - 1];
}

async function esperarSeOLancamentoForSegurado(ambiente) {
  if (ambiente.lancamentos !== ambiente.cena.segurarOLancamento) return;
  await new Promise(liberar => { ambiente.liberarOLancamento = liberar; });
}

function navegadorFalso(ambiente, nome) {
  return {
    launchPersistentContext: async (pasta, opcoes) => {
      ambiente.anotar(`${nome}.launchPersistentContext`, pasta, opcoes);
      if (ambiente.cena.pastaNoLancamento) ambiente.anotar('pasta do perfil no lançamento', listarAPasta(pasta));
      const falha = falhaDoLancamento(ambiente);
      await esperarSeOLancamentoForSegurado(ambiente);
      if (falha) throw new Error(falha);
      return contextoFalso(ambiente);
    },
  };
}

function sessaoFalsa(ambiente, nome) {
  const ouvintes = {};
  return {
    nome,
    ouvintes,
    setUserAgent: agente => { ambiente.anotar('session.setUserAgent', agente); },
    removeAllListeners: evento => { ambiente.anotar('session.removeAllListeners', evento); ouvintes[evento] = []; },
    setProxy: async opcoes => {
      ambiente.anotar('session.setProxy', opcoes);
      if (ambiente.cena.setProxyFalha) throw new Error(ambiente.cena.setProxyFalha);
    },
    on: (evento, funcao) => { ambiente.anotar('session.on', evento); (ouvintes[evento] = ouvintes[evento] || []).push(funcao); },
  };
}

function aplicarUmPasso(ouvintes, passo) {
  if (passo.erro !== undefined) return ouvintes.error(new Error(passo.erro));
  if (passo.tempoEsgotado) return ouvintes.tempoEsgotado();
  const dados = {};
  ouvintes.response({ statusCode: passo.resposta.status, on: (evento, funcao) => { dados[evento] = funcao; } });
  for (const pedaco of passo.resposta.corpo || []) dados.data(Buffer.from(pedaco));
  return dados.end && dados.end();
}

function requisicaoFalsa(ambiente, opcoes) {
  ambiente.anotar('net.request', { ...opcoes, session: opcoes.session.nome });
  if (ambiente.cena.conexao === 'lanca') throw new Error('url inválida');
  const ouvintes = {};
  const passos = [...(ambiente.cena.conexao || [])];
  const andar = () => {
    if (!passos.length) return;
    setImmediate(() => {
      [].concat(passos.shift()).forEach(passo => aplicarUmPasso(ouvintes, passo));
      andar();
    });
  };
  return {
    on: (evento, funcao) => { ouvintes[evento] = funcao; },
    setTimeout: (espera, funcao) => { ambiente.anotar('requisicao.setTimeout', espera); ouvintes.tempoEsgotado = funcao; },
    abort: () => { ambiente.anotar('requisicao.abort'); },
    end: () => { ambiente.anotar('requisicao.end'); andar(); },
  };
}

function conteudoDaJanelaFalso(ambiente) {
  const ouvintes = {};
  const guardar = (evento, funcao) => { (ouvintes[evento] = ouvintes[evento] || []).push(funcao); };
  return {
    ouvintes,
    setUserAgent: agente => { ambiente.anotar('webContents.setUserAgent', agente); },
    on: (evento, funcao) => { ambiente.anotar('webContents.on', evento); guardar(evento, funcao); },
    once: (evento, funcao) => { ambiente.anotar('webContents.once', evento); guardar(evento, funcao); },
    executeJavaScript: async texto => rodarScript(ambiente, 'webContents.executeJavaScript', texto),
    stop: () => {
      ambiente.anotar('webContents.stop');
      if (ambiente.cena.pararCargaFalha) throw new Error(ambiente.cena.pararCargaFalha);
    },
  };
}

function classeDaJanela(ambiente) {
  return class JanelaFalsa {
    constructor(opcoes) {
      if (ambiente.cena.janelaFalha) throw new Error(ambiente.cena.janelaFalha);
      ambiente.anotar('BrowserWindow', { ...opcoes, webPreferences: { ...opcoes.webPreferences, session: '<sessão>' } });
      this.ouvintes = {};
      this.destruida = false;
      this.guardarOConteudo(conteudoDaJanelaFalso(ambiente));
      ambiente.janelas.push(this);
    }

    guardarOConteudo(conteudo) {
      if (!ambiente.cena.conteudoDaJanelaDestruidaLanca) {
        this.webContents = conteudo;
        return;
      }
      Object.defineProperty(this, 'webContents', {
        get: () => {
          if (this.destruida) throw new Error('Object has been destroyed');
          return conteudo;
        },
      });
    }

    on(evento, funcao) { this.ouvintes[evento] = funcao; }

    maximize() { ambiente.anotar('janela.maximize'); }

    focus() { ambiente.anotar('janela.focus'); }

    isDestroyed() { return this.destruida; }

    close() {
      ambiente.anotar('janela.close');
      this.destruida = true;
      if (this.ouvintes.closed) this.ouvintes.closed();
    }

    loadURL(endereco) {
      ambiente.anotar('janela.loadURL', endereco);
      if (ambiente.cena.carregamento === 'falha') return Promise.reject(new Error('net::ERR_FAILED'));
      if (ambiente.cena.carregamento === 'termina') (this.webContents.ouvintes['dom-ready'] || []).forEach(funcao => funcao());
      return Promise.resolve();
    }
  };
}

function telaFalsa(ambiente) {
  if (!Object.hasOwn(ambiente.cena, 'tela')) return {};
  return {
    getPrimaryDisplay: () => {
      ambiente.anotar('screen.getPrimaryDisplay');
      if (ambiente.cena.tela === 'erro') throw new Error('sem tela');
      return ambiente.cena.tela;
    },
  };
}

function eletronFalso(ambiente) {
  return {
    app: {
      getPath: () => ambiente.pastaDeDados,
      getAppPath: () => ambiente.pastaDeDados,
    },
    BrowserWindow: classeDaJanela(ambiente),
    session: {
      fromPartition: (nome, opcoes) => {
        ambiente.anotar('session.fromPartition', nome, opcoes);
        ambiente.sessoes[nome] = ambiente.sessoes[nome] || sessaoFalsa(ambiente, nome);
        return ambiente.sessoes[nome];
      },
    },
    ipcMain: { handle: (canal, funcao) => { ambiente.canais[canal] = funcao; } },
    net: { request: opcoes => requisicaoFalsa(ambiente, opcoes) },
    screen: telaFalsa(ambiente),
  };
}

function interceptarOsRequiresDoFarm(ambiente) {
  const falsos = {
    electron: eletronFalso(ambiente),
    playwright: { chromium: navegadorFalso(ambiente, 'chromium'), firefox: navegadorFalso(ambiente, 'firefox') },
    systeminformation: {},
  };
  const original = Module._load;
  Module._load = function carregar(pedido, pai, ...resto) {
    const doFarm = pai && SERVICO_OU_MODULO_DO_FARM.test(path.basename(pai.filename || ''));
    if (doFarm && Object.hasOwn(falsos, pedido)) return falsos[pedido];
    return original.call(this, pedido, pai, ...resto);
  };
  return () => { Module._load = original; };
}

function esquecerOsModulosDoFarm() {
  for (const arquivo of Object.keys(require.cache)) {
    if (path.dirname(arquivo) === PASTA_DOS_SERVICOS && SERVICO_OU_MODULO_DO_FARM.test(path.basename(arquivo))) delete require.cache[arquivo];
  }
}

function anotarConsole(ambiente) {
  const originais = {};
  for (const nivel of ['log', 'info', 'warn', 'error']) {
    originais[nivel] = console[nivel];
    console[nivel] = (...partes) => ambiente.anotar(`console.${nivel}`, ...partes);
  }
  return () => Object.assign(console, originais);
}

function relogioFalso(ambiente) {
  const originais = { setTimeout: global.setTimeout, clearTimeout: global.clearTimeout, setInterval: global.setInterval, clearInterval: global.clearInterval };
  const cancelados = new Set();
  const intervalos = new Map();
  let proximo = 0;
  const desfazer = [
    substituir(global, 'setTimeout', (funcao, espera) => {
      const id = ++proximo;
      ambiente.anotar('setTimeout', espera);
      setImmediate(() => { if (!cancelados.has(id)) funcao(); });
      return id;
    }),
    substituir(global, 'clearTimeout', id => {
      if (typeof id !== 'number') return originais.clearTimeout(id);
      ambiente.anotar('clearTimeout');
      return cancelados.add(id);
    }),
    substituir(global, 'setInterval', (funcao, espera) => {
      const id = ++proximo;
      ambiente.anotar('setInterval', espera);
      intervalos.set(id, funcao);
      return id;
    }),
    substituir(global, 'clearInterval', id => {
      if (typeof id !== 'number') return originais.clearInterval(id);
      ambiente.anotar('clearInterval');
      return intervalos.delete(id);
    }),
  ];
  ambiente.passarOIntervalo = async () => { for (const funcao of [...intervalos.values()]) await funcao(); };
  return () => desfazer.reverse().forEach(refazer => refazer());
}

function datasFalsas(ambiente) {
  const DataReal = Date;
  return class DataFalsa extends DataReal {
    toLocaleString() {
      ambiente.datas += 1;
      return `<data ${ambiente.datas}>`;
    }

    toLocaleTimeString() {
      return '<hora>';
    }
  };
}

function ajustarOProcesso(ambiente) {
  const desfazer = [
    substituir(Math, 'random', () => { ambiente.sorteios += 1; return ambiente.sortear(); }),
    substituir(crypto, 'randomBytes', tamanho => Buffer.alloc(tamanho, 7)),
    relogioFalso(ambiente),
  ];
  if (ambiente.cena.datasFalsas) desfazer.push(substituir(global, 'Date', datasFalsas(ambiente)));
  return () => desfazer.reverse().forEach(refazer => refazer());
}

function dispararOsGatilhos(ambiente, partes) {
  (ambiente.cena.gatilhos || []).forEach((gatilho, posicao) => {
    if (ambiente.gatilhosUsados.has(posicao) || !gatilho.quando(partes)) return;
    ambiente.gatilhosUsados.add(posicao);
    gatilho.fazer(ambiente);
  });
}

function criarAmbiente(cena) {
  const pastaDeDados = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-farm-pagina-'));
  const ambiente = { cena, pastaDeDados, chamadas: [], janelas: [], contextos: [], canais: {}, lancamentos: 0, sessoes: {}, sorteios: 0, datas: 0, gatilhosUsados: new Set(), sortear: semente() };
  ambiente.anotar = (...partes) => {
    ambiente.chamadas.push(partes);
    dispararOsGatilhos(ambiente, partes);
  };
  return ambiente;
}

function normalizador(pastaDeDados) {
  const trocas = [[pastaDeDados, '<dados>']];
  return valor => {
    const serializado = JSON.stringify(valor === undefined ? null : valor, (_, item) => {
      if (item === undefined) return '<undefined>';
      if (item instanceof Error) return { erro: item.name, mensagem: item.message };
      return typeof item === 'string' ? marcarCaminhos(item, trocas).replace(/\\/g, '/') : item;
    });
    return JSON.parse(serializado);
  };
}

const chamarOTratador = (tratador, authInfo) => {
  const registro = { impedidos: 0, respostas: [] };
  const evento = { preventDefault: () => { registro.impedidos += 1; } };
  tratador(evento, { host: 'proxy.test' }, authInfo, (...argumentos) => registro.respostas.push(argumentos));
  return registro;
};

const tratadoresDeLogin = ambiente => Object.fromEntries(Object.entries(ambiente.sessoes).map(([nome, sessao]) => [nome, (sessao.ouvintes.login || []).map(tratador => ({
  comoProxy: chamarOTratador(tratador, { isProxy: true }),
  semSerProxy: chamarOTratador(tratador, { isProxy: false }),
}))]));

const situacaoDosPerfis = servico => servico.profiles.map(({ id, status, email }) => ({ id, status, email }));

async function encenar(cena) {
  const ambiente = criarAmbiente(cena);
  const desfazer = [interceptarOsRequiresDoFarm(ambiente), ajustarOProcesso(ambiente), anotarConsole(ambiente)];
  let resultado;
  let perfis;
  try {
    esquecerOsModulosDoFarm();
    const Servico = require('../browserFarmService');
    const servico = new Servico(null);
    ambiente.servico = servico;
    servico.profiles = JSON.parse(JSON.stringify(cena.perfis));
    resultado = await cena.roteiro({ servico, ambiente });
    perfis = situacaoDosPerfis(servico);
  } catch (erro) {
    resultado = erro;
  } finally {
    desfazer.reverse().forEach(refazer => refazer());
  }
  const normalizar = normalizador(ambiente.pastaDeDados);
  const registro = { resultado: normalizar(resultado), perfis: normalizar(perfis), sorteios: ambiente.sorteios, chamadas: normalizar(ambiente.chamadas) };
  fs.rmSync(ambiente.pastaDeDados, { recursive: true, force: true });
  return registro;
}

const rodarUmPerfilDaCorrida = (servico, perfil, { endereco, acao, atraso, comentario }, runId) => servico._runSingleProfile(perfil, { targetUrl: endereco, action: acao, actionDelay: atraso, commentText: comentario }, runId);

module.exports = { encenar, tratadoresDeLogin, rodarUmPerfilDaCorrida };
