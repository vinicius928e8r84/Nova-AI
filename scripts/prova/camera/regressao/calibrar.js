'use strict';

const path = require('path');
const { APPS, BUNDLES } = require('./cenarios');
const { toquesSemCoordenada } = require('./toques');

const ESPERA_DO_APP = 6000;
const PASSO_DA_GRADE_NO_APARELHO_GRANDE = 100;
const PASSO_DA_GRADE_NO_APARELHO_PEQUENO = 50;
const LARGURA_DO_APARELHO_GRANDE = 1000;
const CONSULTA_DA_PAGINA = 'modo=ciclos&vezes=1';

const passoDaGrade = captura => (captura[0] > LARGURA_DO_APARELHO_GRANDE ? PASSO_DA_GRADE_NO_APARELHO_GRANDE : PASSO_DA_GRADE_NO_APARELHO_PEQUENO);

async function abrirOApp(aparelho, app) {
  if (app === 'safari') return aparelho.abrirPagina(CONSULTA_DA_PAGINA);
  return aparelho.abrir(BUNDLES[app]);
}

async function calibrarOApp({ aparelho, desenharGrade, modelo, toques, pasta, app }) {
  const captura = toques[modelo].captura;
  const bruta = path.join(pasta, `${app}.png`);
  const comGrade = path.join(pasta, `${app}-grade.png`);
  await abrirOApp(aparelho, app);
  await aparelho.esperar(ESPERA_DO_APP);
  await aparelho.capturar(bruta);
  await desenharGrade(bruta, comGrade, passoDaGrade(captura));
  await aparelho.abrir(BUNDLES.inicio);
  const nomes = Object.keys(toques[modelo].toques).filter(nome => nome.startsWith(`${app}.`));
  return { app, imagem: comGrade, pendentes: toquesSemCoordenada(toques, modelo, nomes) };
}

async function calibrar({ apps = APPS, ...contexto }) {
  if (!contexto.toques[contexto.modelo]) throw new Error(`o modelo ${contexto.modelo} não está em toques.json: acrescente a chave com a captura dele antes de calibrar`);
  const capturas = [];
  for (const app of apps) capturas.push(await calibrarOApp({ ...contexto, app }));
  return capturas;
}

function linhasDaCalibracao(capturas) {
  return capturas.map(({ app, imagem, pendentes }) => `calibrar | ${app} | ${imagem} | ${pendentes.length ? `toques a preencher: ${pendentes.join(', ')}` : 'todos os toques já têm coordenada'}`);
}

module.exports = { calibrar, linhasDaCalibracao };
