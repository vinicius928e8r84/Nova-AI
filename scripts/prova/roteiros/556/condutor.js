'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const { TAMANHOS, TELAS } = require('./telas');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const DIST = path.resolve(argumento('dist'));
const DADOS = argumento('dados');
const SAIDA = argumento('saida');
const PRAZO_EM_MS = 300000;
const ESPERA_DA_ABERTURA_EM_MS = 6000;
const ESPERA_DO_CLIQUE_EM_MS = 1500;
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

fs.mkdirSync(DADOS, { recursive: true });
app.setPath('userData', DADOS);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

const TEXTO_VISIVEL = `(() => {
  const noTopo = (elemento, caixa) => {
    const x = Math.min(Math.max(caixa.left + caixa.width / 2, 0), innerWidth - 1);
    const y = Math.min(Math.max(caixa.top + caixa.height / 2, 0), innerHeight - 1);
    const topo = document.elementFromPoint(x, y);
    return Boolean(topo) && (elemento.contains(topo) || topo.contains(elemento));
  };
  const naJanela = (caixa) => caixa.width > 0 && caixa.height > 0 && caixa.right > 0 && caixa.bottom > 0 && caixa.left < innerWidth && caixa.top < innerHeight;
  const linhas = [];
  const caminhante = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let no = caminhante.nextNode(); no; no = caminhante.nextNode()) {
    if (!no.textContent.trim() || !no.parentElement) continue;
    const faixa = document.createRange();
    faixa.selectNodeContents(no);
    if ([...faixa.getClientRects()].some((caixa) => naJanela(caixa) && noTopo(no.parentElement, caixa))) linhas.push(no.textContent.trim());
  }
  for (const campo of document.querySelectorAll('input[placeholder], textarea[placeholder]')) {
    const caixa = campo.getBoundingClientRect();
    if (!campo.value && naJanela(caixa) && noTopo(campo, caixa)) linhas.push(campo.placeholder);
  }
  return { texto: linhas.join('\\n'), largura: innerWidth, altura: innerHeight };
})()`;

const clicar = ({ seletor, botao, mesmoEscondido }) => `(() => {
  const noTopo = (elemento) => {
    const caixa = elemento.getBoundingClientRect();
    if (!caixa.width || !caixa.height) return false;
    const topo = document.elementFromPoint(caixa.left + caixa.width / 2, caixa.top + caixa.height / 2);
    return Boolean(topo) && elemento.contains(topo);
  };
  const comOTexto = (candidato) => (candidato.innerText || '').replace(/\\s+/g, ' ').trim().toLocaleUpperCase('pt-BR').startsWith(${JSON.stringify(botao || '')}.toLocaleUpperCase('pt-BR'));
  const candidatos = ${seletor ? `[...document.querySelectorAll(${JSON.stringify(seletor)})]` : `[...document.querySelectorAll('button')].filter(comOTexto)`};
  const alvo = candidatos.find(noTopo) || (${Boolean(mesmoEscondido)} && candidatos[0]);
  if (!alvo) return false;
  alvo.click();
  return noTopo(alvo) ? 'visível' : 'escondido';
})()`;

const rolarAte = (texto) => `(() => {
  const alvo = [...document.querySelectorAll('input[placeholder], textarea[placeholder]')].find((campo) => campo.placeholder.includes(${JSON.stringify(texto)}));
  if (!alvo) return false;
  const mais = alvo.closest('details');
  if (mais) mais.open = true;
  alvo.scrollIntoView({ block: 'center' });
  return 'visível';
})()`;

const naPagina = (passo) => (passo.rolarAte ? rolarAte(passo.rolarAte) : clicar(passo));

async function fotografar(janela, nome, tamanho) {
  const arquivo = path.join(SAIDA, `${tamanho.largura}x${tamanho.altura}-${nome}.png`);
  const imagem = await janela.webContents.capturePage();
  fs.writeFileSync(arquivo, imagem.resize({ width: tamanho.largura, height: tamanho.altura }).toPNG());
  return { arquivo, ...imagem.getSize() };
}

async function abrirAsTelas(tamanho) {
  const janela = new BrowserWindow({ show: false, width: tamanho.largura, height: tamanho.altura, useContentSize: true, webPreferences: { offscreen: true } });
  const telas = [];
  try {
    for (const tela of TELAS) {
      await janela.loadFile(path.join(DIST, 'index.html'));
      await esperar(ESPERA_DA_ABERTURA_EM_MS);
      const cliques = [];
      for (const passo of tela.passos) {
        cliques.push(await janela.webContents.executeJavaScript(naPagina(passo)));
        await esperar(ESPERA_DO_CLIQUE_EM_MS);
      }
      const vista = await janela.webContents.executeJavaScript(TEXTO_VISIVEL);
      telas.push({ nome: tela.nome, cliques, ...vista, foto: await fotografar(janela, tela.nome, tamanho) });
    }
  } finally {
    janela.destroy();
  }
  return telas;
}

async function conduzir() {
  fs.mkdirSync(SAIDA, { recursive: true });
  const diario = { plataforma: process.platform, eletron: process.versions.electron, tamanhos: [] };
  for (const tamanho of TAMANHOS) diario.tamanhos.push({ ...tamanho, telas: await abrirAsTelas(tamanho) });
  fs.writeFileSync(path.join(SAIDA, 'diario.json'), JSON.stringify(diario, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  app.exit(1);
});
