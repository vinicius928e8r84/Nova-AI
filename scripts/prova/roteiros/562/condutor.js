'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const { TAMANHOS, PLATAFORMAS, ABAS, ABAS_QUE_RESPONDEM, naoClicar } = require('./conferir');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const DIST = path.resolve(argumento('dist'));
const DADOS = argumento('dados');
const SAIDA = argumento('saida');
const LADO = argumento('lado');
const PRAZO_EM_MS = 900000;
const ESPERA_DA_ABERTURA_EM_MS = 6000;
const ESPERA_DO_CLIQUE_EM_MS = 350;
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

fs.mkdirSync(DADOS, { recursive: true });
fs.mkdirSync(SAIDA, { recursive: true });
app.setPath('userData', DADOS);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

const naPagina = (janela, codigo) => janela.webContents.executeJavaScript(codigo);
const pedir = (janela, funcao, ...argumentos) => naPagina(janela, `window.__p562.${funcao}(${argumentos.map((valor) => JSON.stringify(valor)).join(',')})`);

async function fotografar(janela, tamanho, nome) {
  const arquivo = path.join(SAIDA, `${LADO}-${tamanho.largura}x${tamanho.altura}-${nome}.png`);
  const imagem = await janela.webContents.capturePage();
  fs.writeFileSync(arquivo, imagem.resize({ width: tamanho.largura, height: tamanho.altura }).toPNG());
  return arquivo;
}

async function clicarE(janela, funcao, ...argumentos) {
  const feito = await pedir(janela, funcao, ...argumentos);
  await esperar(ESPERA_DO_CLIQUE_EM_MS);
  return feito;
}

async function abrirNaAba(janela, plataforma, aba) {
  if (!(await pedir(janela, 'aberta'))) await clicarE(janela, 'abrir');
  await clicarE(janela, 'clicarNa', plataforma);
  return clicarE(janela, 'clicarNa', aba);
}

async function respostasDaAba(janela, plataforma, aba) {
  const respostas = [];
  await abrirNaAba(janela, plataforma, aba);
  const total = await pedir(janela, 'quantos');
  for (let indice = 0; indice < total; indice += 1) {
    await abrirNaAba(janela, plataforma, aba);
    const inventario = await pedir(janela, 'inventario');
    if (!inventario[indice] || naoClicar(inventario[indice].chave)) continue;
    const clique = await pedir(janela, 'clicarNoIndice', indice);
    if (!clique) continue;
    await esperar(ESPERA_DO_CLIQUE_EM_MS);
    respostas.push({ nome: clique.nome, ...(await pedir(janela, 'respondeu', clique.antes)) });
  }
  return respostas;
}

async function percorrerAsAbas(janela, tamanho, plataforma) {
  const abas = {};
  for (const aba of ABAS) {
    const achou = await abrirNaAba(janela, plataforma, aba);
    abas[aba] = { achou, controles: await pedir(janela, 'inventario'), foto: await fotografar(janela, tamanho, `${plataforma}-${aba}`.replace(/\s+/g, '-').toLowerCase()) };
  }
  return abas;
}

async function voltaAoPainel(janela, jeito) {
  await abrirNaAba(janela, 'iPhone', 'Dispositivos');
  if (jeito === 'Esc') janela.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  else await pedir(janela, 'clicarNa', jeito);
  await esperar(ESPERA_DO_CLIQUE_EM_MS);
  return !(await pedir(janela, 'aberta'));
}

async function abrirAJanela(tamanho) {
  const janela = new BrowserWindow({
    show: false,
    width: tamanho.largura,
    height: tamanho.altura,
    useContentSize: true,
    webPreferences: { offscreen: true, preload: path.join(__dirname, 'ponte-de-prova.js'), contextIsolation: false, sandbox: false },
  });
  await janela.loadFile(path.join(DIST, 'index.html'));
  await esperar(ESPERA_DA_ABERTURA_EM_MS);
  return janela;
}

async function verNoTamanho(tamanho, comRespostas) {
  const janela = await abrirAJanela(tamanho);
  try {
    const visto = { ...tamanho, abriu: await clicarE(janela, 'abrir'), plataformas: {}, respostas: {} };
    visto.estilo = await pedir(janela, 'estilo');
    visto.fotoDaAbertura = await fotografar(janela, tamanho, 'aberta');
    for (const plataforma of PLATAFORMAS) visto.plataformas[plataforma] = await percorrerAsAbas(janela, tamanho, plataforma);
    for (const plataforma of comRespostas ? PLATAFORMAS : []) {
      for (const aba of ABAS_QUE_RESPONDEM) visto.respostas[`${plataforma} · ${aba}`] = await respostasDaAba(janela, plataforma, aba);
    }
    visto.voltaPeloBotao = { 'Voltar': await voltaAoPainel(janela, 'Voltar'), '← Painel': await voltaAoPainel(janela, '← Painel') };
    visto.voltaPeloEsc = await voltaAoPainel(janela, 'Esc');
    return visto;
  } finally {
    janela.destroy();
  }
}

async function conduzir() {
  const diario = { lado: LADO, plataforma: process.platform, eletron: process.versions.electron, tamanhos: [] };
  for (const [indice, tamanho] of TAMANHOS.entries()) diario.tamanhos.push(await verNoTamanho(tamanho, indice === 0));
  fs.writeFileSync(path.join(SAIDA, `${LADO}-diario.json`), JSON.stringify(diario, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  app.exit(1);
});
