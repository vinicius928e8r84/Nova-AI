'use strict';

const path = require('path');
const { APPS, BUNDLES, PROCESSOS_FECHADOS_ANTES_DE_ABRIR } = require('./cenarios');
const { toqueDe, toquesSemCoordenada } = require('./toques');

const ESPERA_DO_APP = 6000;
const ESPERA_DEPOIS_DO_TOQUE = 2000;
const PASSO_DA_GRADE_NO_APARELHO_GRANDE = 100;
const PASSO_DA_GRADE_NO_APARELHO_PEQUENO = 50;
const LARGURA_DO_APARELHO_GRANDE = 1000;
const CONSULTA_DA_PAGINA = 'modo=ciclos&vezes=1';

const TELAS_DEPOIS_DE_UM_TOQUE = {
  camera: [{ tela: 'camera-video', toque: 'camera.modoVideo', toques: ['camera.modoFotoNoVideo'], volta: 'camera.modoFotoNoVideo', ficouEm: 'a Câmera ficou no modo vídeo: volte ao modo foto à mão antes da próxima prova' }],
  instagram: [{ tela: 'instagram-historia', toque: 'instagram.abrirCamera', toques: ['instagram.cameraDaHistoria'], volta: null, ficouEm: null }],
};

const passoDaGrade = captura => (captura[0] > LARGURA_DO_APARELHO_GRANDE ? PASSO_DA_GRADE_NO_APARELHO_GRANDE : PASSO_DA_GRADE_NO_APARELHO_PEQUENO);

async function abrirOApp(aparelho, app) {
  if (app === 'safari') return aparelho.abrirPagina(CONSULTA_DA_PAGINA);
  if (PROCESSOS_FECHADOS_ANTES_DE_ABRIR[app]) await aparelho.fechar(PROCESSOS_FECHADOS_ANTES_DE_ABRIR[app]);
  return aparelho.abrir(BUNDLES[app]);
}

async function capturarComGrade({ aparelho, desenharGrade, modelo, toques, pasta }, nome) {
  const bruta = path.join(pasta, `${nome}.png`);
  const comGrade = path.join(pasta, `${nome}-grade.png`);
  await aparelho.capturar(bruta);
  await desenharGrade(bruta, comGrade, passoDaGrade(toques[modelo].captura));
  return comGrade;
}

async function tocarONome(aparelho, toque) {
  await aparelho.tocar(toque.x, toque.y);
  await aparelho.esperar(ESPERA_DEPOIS_DO_TOQUE);
}

async function calibrarATelaDepoisDoToque(contexto, app, { tela, toque, toques, volta: toqueDaVolta, ficouEm }) {
  const { aparelho, modelo } = contexto;
  const coordenada = toqueDe(contexto.toques, modelo, toque);
  if (!coordenada) return null;
  await abrirOApp(aparelho, app);
  await aparelho.esperar(ESPERA_DO_APP);
  await tocarONome(aparelho, coordenada);
  const imagem = await capturarComGrade(contexto, tela);
  const pendentes = toquesSemCoordenada(contexto.toques, modelo, toques);
  const volta = toqueDaVolta ? toqueDe(contexto.toques, modelo, toqueDaVolta) : null;
  if (volta) await tocarONome(aparelho, volta);
  await aparelho.abrir(BUNDLES.inicio);
  return { app, imagem, pendentes, toques, aviso: volta || !toqueDaVolta ? null : ficouEm };
}

async function calibrarOApp(contexto, app) {
  const { aparelho, modelo, toques } = contexto;
  await abrirOApp(aparelho, app);
  await aparelho.esperar(ESPERA_DO_APP);
  const imagem = await capturarComGrade(contexto, app);
  await aparelho.abrir(BUNDLES.inicio);
  const extras = [];
  for (const tela of TELAS_DEPOIS_DE_UM_TOQUE[app] || []) {
    const captura = await calibrarATelaDepoisDoToque(contexto, app, tela);
    if (captura) extras.push(captura);
  }
  const daOutraTela = new Set(extras.flatMap(captura => captura.toques));
  const nomes = Object.keys(toques[modelo].toques).filter(nome => nome.startsWith(`${app}.`) && !daOutraTela.has(nome));
  return [{ app, imagem, pendentes: toquesSemCoordenada(toques, modelo, nomes), toques: nomes, aviso: null }, ...extras];
}

async function calibrar({ apps = APPS, ...contexto }) {
  if (!contexto.toques[contexto.modelo]) throw new Error(`o modelo ${contexto.modelo} não está em toques.json: acrescente a chave com a captura dele antes de calibrar`);
  const capturas = [];
  for (const app of apps) capturas.push(...await calibrarOApp(contexto, app));
  return capturas;
}

const comAviso = (texto, aviso) => (aviso ? `${texto}; ${aviso}` : texto);

function linhasDaCalibracao(capturas) {
  return capturas.map(({ app, imagem, pendentes, aviso }) => comAviso(`calibrar | ${app} | ${imagem} | ${pendentes.length ? `toques a preencher: ${pendentes.join(', ')}` : 'todos os toques já têm coordenada'}`, aviso));
}

module.exports = { calibrar, comAviso, linhasDaCalibracao };
