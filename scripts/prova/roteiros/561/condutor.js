'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const { TAMANHOS, BOTOES_DO_PAINEL, ACOES } = require('./conferir');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const DIST = path.resolve(argumento('dist'));
const DADOS = argumento('dados');
const SAIDA = argumento('saida');
const PRAZO_EM_MS = 300000;
const ESPERA_DA_ABERTURA_EM_MS = 6000;
const ESPERA_DO_CLIQUE_EM_MS = 1200;
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

fs.mkdirSync(DADOS, { recursive: true });
app.setPath('userData', DADOS);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

const ESTADO_DO_STUDIO = `(() => {
  const visivel = (elemento) => {
    const caixa = elemento.getBoundingClientRect();
    if (!caixa.width || !caixa.height) return false;
    const topo = document.elementFromPoint(caixa.left + caixa.width / 2, caixa.top + caixa.height / 2);
    return Boolean(topo) && (elemento.contains(topo) || topo.contains(elemento));
  };
  const textosVisiveis = (raiz) => {
    const linhas = [];
    const caminhante = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    for (let no = caminhante.nextNode(); no; no = caminhante.nextNode()) {
      if (no.textContent.trim() && no.parentElement && visivel(no.parentElement)) linhas.push(no.parentElement.textContent.replace(/\\s+/g, ' ').trim());
    }
    return [...new Set(linhas)];
  };
  const janela = { largura: innerWidth, altura: innerHeight };
  const palco = document.querySelector('.studio-palco');
  const nucleo = textosVisiveis(document.body).filter((linha) => /Núcleo Pro/i.test(linha));
  if (!palco || !visivel(palco)) return { aberto: false, janela, nucleo };
  const moldura = palco.closest('.studio-moldura');
  const caixa = moldura.getBoundingClientRect();
  const gerador = palco.querySelector('webview');
  const visor = palco.querySelector('.studio-visor');
  return {
    aberto: true,
    janela,
    nucleo,
    caixa: { x: Math.round(caixa.left), y: Math.round(caixa.top), largura: Math.round(caixa.width), altura: Math.round(caixa.height) },
    botoes: [...palco.querySelectorAll('button')].filter(visivel).map((botao) => botao.textContent.trim() || botao.title),
    titulo: [...palco.querySelectorAll('h1')].map((h1) => h1.innerText.replace(/\\s+/g, ' ').trim()),
    gerador: gerador ? { src: gerador.getAttribute('src'), particao: gerador.getAttribute('partition') } : null,
    corDoPalco: getComputedStyle(palco).getPropertyValue('--cor').trim(),
    bordaDoVisor: visor ? getComputedStyle(visor).borderTopColor : null,
  };
})()`;

const centroDoBotao = (nomes) => `(() => {
  const nomes = ${JSON.stringify(nomes)};
  const nomeDo = (botao) => (botao.textContent || '').replace(/\\s+/g, ' ').trim() || botao.title;
  const alvo = [...document.querySelectorAll('button')].find((botao) => nomes.some((nome) => nomeDo(botao).toLocaleUpperCase('pt-BR').startsWith(nome.toLocaleUpperCase('pt-BR')) || botao.title === nome));
  if (!alvo) return null;
  alvo.scrollIntoView({ block: 'center' });
  const caixa = alvo.getBoundingClientRect();
  const x = Math.round(caixa.left + caixa.width / 2);
  const y = Math.round(caixa.top + caixa.height / 2);
  const topo = document.elementFromPoint(x, y);
  return topo && alvo.contains(topo) ? { x, y, nome: nomeDo(alvo) } : null;
})()`;

async function clicarComOMouse(janela, nomes) {
  const ponto = await janela.webContents.executeJavaScript(centroDoBotao(nomes));
  if (!ponto) return null;
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) janela.webContents.sendInputEvent({ type, x: ponto.x, y: ponto.y, button: 'left', clickCount: 1 });
  await esperar(ESPERA_DO_CLIQUE_EM_MS);
  return ponto.nome;
}

async function apertarEsc(janela) {
  for (const type of ['keyDown', 'keyUp']) janela.webContents.sendInputEvent({ type, keyCode: 'Escape' });
  await esperar(ESPERA_DO_CLIQUE_EM_MS);
  return 'Esc';
}

const estado = (janela) => janela.webContents.executeJavaScript(ESTADO_DO_STUDIO);

async function fotografar(janela, tamanho, nome) {
  const arquivo = path.join(SAIDA, `studio-${nome}-${tamanho.largura}x${tamanho.altura}.png`);
  const imagem = await janela.webContents.capturePage();
  fs.writeFileSync(arquivo, imagem.resize({ width: tamanho.largura, height: tamanho.altura }).toPNG());
  return arquivo;
}

async function abrirOStudio(janela) {
  const botao = await clicarComOMouse(janela, BOTOES_DO_PAINEL);
  return { botao, estado: await estado(janela) };
}

async function fazerAcao(janela, acao) {
  const aberto = await abrirOStudio(janela);
  const passos = [];
  for (const passo of acao.passos) {
    const feito = passo === 'Esc' ? await apertarEsc(janela) : await clicarComOMouse(janela, [passo]);
    passos.push({ passo, feito, estado: await estado(janela) });
  }
  if ((await estado(janela)).aberto) await apertarEsc(janela);
  return { nome: acao.nome, abriu: aberto.estado.aberto, passos };
}

async function percorrer(tamanho) {
  const janela = new BrowserWindow({ show: false, width: tamanho.largura, height: tamanho.altura, useContentSize: true, webPreferences: { offscreen: true } });
  try {
    await janela.loadFile(path.join(DIST, 'index.html'));
    await esperar(ESPERA_DA_ABERTURA_EM_MS);
    const painel = await estado(janela);
    const abertura = await abrirOStudio(janela);
    const foto = await fotografar(janela, tamanho, 'aberto');
    await apertarEsc(janela);
    const acoes = [];
    for (const acao of ACOES) acoes.push(await fazerAcao(janela, acao));
    return { ...tamanho, painel, abertura, foto, acoes };
  } finally {
    janela.destroy();
  }
}

async function conduzir() {
  fs.mkdirSync(SAIDA, { recursive: true });
  const diario = { plataforma: process.platform, eletron: process.versions.electron, tamanhos: [] };
  for (const tamanho of TAMANHOS) diario.tamanhos.push(await percorrer(tamanho));
  fs.writeFileSync(path.join(SAIDA, 'diario.json'), JSON.stringify(diario, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  app.exit(1);
});
