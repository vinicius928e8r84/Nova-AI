'use strict';

const fs = require('fs');
const Module = require('module');
const path = require('path');
const { criarMedidorDeRequires } = require('./requires');
const { criarMarcas, interfaceEstaUtilizavel } = require('./marcas');
const { criarRelogio } = require('./relogio');

const INTERVALO_DA_LEITURA = 20;
const ESPERA_MAXIMA = Number(process.env.NOVA_MEDICAO_LIMITE || 60000);
const PASTAS_REDIRECIONADAS = ['userData', 'sessionData', 'documents', 'downloads', 'desktop', 'temp'];
const LEITURA_DA_PAGINA = `(() => {
  const raiz = document.getElementById('root');
  const pintura = performance.getEntriesByName('first-contentful-paint')[0];
  return {
    filhos: raiz ? raiz.children.length : 0,
    controles: document.querySelectorAll('button,input,textarea,select,a[href]').length,
    telaDeCarga: document.body.innerText.includes('CARGA.SISTEMA'),
    pintura: pintura ? performance.timeOrigin + pintura.startTime : null,
  };
})()`;

const estado = { finalizado: false, preparado: false };
const raizDoApp = fs.realpathSync(path.resolve(process.env.NOVA_MEDICAO_APP));
const relogio = criarRelogio();
const marcas = criarMarcas(relogio.agora);
const medidor = criarMedidorDeRequires({ Module, raiz: raizDoApp, agora: relogio.agora });

function redirecionarPastas(app, pasta) {
  PASTAS_REDIRECIONADAS.forEach(nome => {
    const destino = path.join(pasta, nome);
    fs.mkdirSync(destino, { recursive: true });
    app.setPath(nome, destino);
  });
}

function gravar(concluida) {
  if (estado.finalizado) return;
  estado.finalizado = concluida;
  const resultado = { concluida, eletron: process.versions.electron, instantes: marcas.instantes(), ...medidor.resultado() };
  fs.writeFileSync(process.env.NOVA_MEDICAO_SAIDA, JSON.stringify(resultado));
}

function lerAPagina(conteudo) {
  return conteudo.executeJavaScript(LEITURA_DA_PAGINA).catch(() => null);
}

async function acompanharAPagina(conteudo) {
  for (;;) {
    const leitura = await lerAPagina(conteudo);
    if (leitura && leitura.pintura) marcas.marcarEm('primeira_pintura', relogio.daEpoca(leitura.pintura));
    if (interfaceEstaUtilizavel(leitura)) break;
    await new Promise(resolve => setTimeout(resolve, INTERVALO_DA_LEITURA));
  }
  marcas.marcar('interface_utilizavel');
  gravar(true);
}

function acompanharAJanela(janela) {
  const conteudo = janela.webContents;
  janela.on('show', () => marcas.marcar('janela_mostrada'));
  janela.once('ready-to-show', () => marcas.marcar('janela_pronta_para_mostrar'));
  conteudo.on('did-start-loading', () => marcas.marcar('pagina_carregando'));
  conteudo.on('did-finish-load', () => marcas.marcar('pagina_carregada'));
  conteudo.once('dom-ready', () => {
    marcas.marcar('dom_pronto');
    acompanharAPagina(conteudo);
  });
}

function acompanharOApp(app) {
  app.whenReady().then(() => {
    const { primeiroInicio, ultimoFim } = medidor.limites();
    marcas.marcarEm('main_comecou', primeiroInicio);
    marcas.marcarEm('requires_prontos', ultimoFim);
    marcas.marcar('app_pronto');
  });
  app.on('browser-window-created', (evento, janela) => {
    marcas.marcar('janela_criada');
    acompanharAJanela(janela);
  });
}

function capturarOElectron() {
  const medido = Module._load;
  Module._load = function carregar(pedido, pai, ehPrincipal) {
    const resultado = medido.call(this, pedido, pai, ehPrincipal);
    if (pedido === 'electron' && !estado.preparado) {
      estado.preparado = true;
      prepararOElectron(resultado);
    }
    return resultado;
  };
}

function prepararOElectron({ app }) {
  redirecionarPastas(app, process.env.NOVA_MEDICAO_DADOS);
  acompanharOApp(app);
  setTimeout(() => gravar(false), ESPERA_MAXIMA).unref();
}

function iniciar() {
  delete process.env.NODE_OPTIONS;
  marcas.marcar('gancho_carregado');
  medidor.ligar();
  capturarOElectron();
}

if (process.type === 'browser') iniciar();
