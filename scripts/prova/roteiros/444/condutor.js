'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const RAIZ = argumento('raiz');
const DADOS = argumento('dados');
const SAIDA = argumento('saida');
const PARTE = argumento('parte');
const ENDERECO_DO_VIDEO = argumento('video');
const PASTAS_DO_APP = ['userData', 'appData', 'documents', 'downloads', 'desktop', 'videos', 'music', 'pictures', 'logs'];
const PRAZO_EM_MS = 300000;
const TENTATIVAS_DA_JANELA = 240;
const PAUSA_EM_MS = 500;
const ESPERA_DA_TELA_EM_MS = 5000;
const TENTATIVAS_DO_DOWNLOAD = 240;
const NIVEL_DE_ERRO = 3;
const RELOGIO = /^\d{2}:\d{2}:\d{2}( [AP]M)?$/;
const FIM_DO_DOWNLOAD = /status:\s*(complete|error)/i;
const ERRO_DA_CHAVE_DA_VOZ = /Gemini API Key/;
const TENTATIVAS_DA_VOZ = 60;
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

for (const nome of PASTAS_DO_APP) {
  fs.mkdirSync(path.join(DADOS, nome), { recursive: true });
  app.setPath(nome, path.join(DADOS, nome));
}

const diario = { plataforma: process.platform, eletron: process.versions.electron, parte: PARTE, erros: [] };

app.on('web-contents-created', (_evento, conteudo) => {
  conteudo.on('console-message', (_mensagem, nivel, texto) => {
    if (nivel >= NIVEL_DE_ERRO) diario.erros.push(texto);
  });
});

require(path.join(RAIZ, 'app', 'electron', 'main.js'));

const PAGINA_PRONTA = "typeof window.electronAPI === 'object' && Boolean(document.getElementById('root')) && document.getElementById('root').children.length > 0";

async function acharAJanela() {
  for (let vez = 0; vez < TENTATIVAS_DA_JANELA; vez++) {
    const janela = BrowserWindow.getAllWindows().find((aberta) => /^https?:/.test(aberta.webContents.getURL()));
    if (janela && await janela.webContents.executeJavaScript(PAGINA_PRONTA).catch(() => false)) return janela;
    await esperar(PAUSA_EM_MS);
  }
  throw new Error('a janela principal não abriu');
}

const clicarNoTexto = (rotulo) => `(() => {
  const comOTexto = [...document.querySelectorAll('body *')].filter((elemento) => (elemento.innerText || '').trim() === ${JSON.stringify(rotulo)});
  const folha = comOTexto.find((elemento) => ![...elemento.children].some((filho) => comOTexto.includes(filho)));
  if (!folha) return false;
  (folha.closest('button, a, [role="button"]') || folha).click();
  return true;
})()`;

const preencherOEndereco = (endereco) => `(() => {
  const campo = document.querySelector('input[placeholder="https://youtube.com/watch?v=..."]');
  if (!campo) return false;
  const definir = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  definir.call(campo, ${JSON.stringify(endereco)});
  campo.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
})()`;

const CLICAR_EM_BAIXAR = `(() => {
  const botao = document.getElementById('btn-start-download');
  if (!botao || botao.disabled) return false;
  botao.click();
  return true;
})()`;

const textoDaTela = (janela) => janela.webContents.executeJavaScript('document.body.innerText');

function errosDesde(inicio) {
  return diario.erros.slice(inicio);
}

async function verTelaInicial(janela) {
  diario.chavesDoPreload = await janela.webContents.executeJavaScript('Object.keys(window.electronAPI).sort()');
}

async function abrirConfiguracoes(janela) {
  const errosAntes = diario.erros.length;
  diario.clicouEmAjustes = await janela.webContents.executeJavaScript(clicarNoTexto('Ajustes'));
  await esperar(ESPERA_DA_TELA_EM_MS);
  diario.textoDasConfiguracoes = await textoDaTela(janela);
  diario.clicouNaSecaoApi = await janela.webContents.executeJavaScript(clicarNoTexto('API'));
  await esperar(ESPERA_DA_TELA_EM_MS);
  diario.textoDaSecaoApi = await textoDaTela(janela);
  diario.errosDasConfiguracoes = errosDesde(errosAntes);
}

async function esperarOFimDoDownload(janela) {
  for (let vez = 0; vez < TENTATIVAS_DO_DOWNLOAD; vez++) {
    const texto = await textoDaTela(janela);
    const fim = texto.match(FIM_DO_DOWNLOAD);
    if (fim) return { status: fim[1].toUpperCase(), texto };
    await esperar(PAUSA_EM_MS);
  }
  return { status: 'SEM FIM', texto: await textoDaTela(janela) };
}

async function baixarVideoCurto(janela) {
  const errosAntes = diario.erros.length;
  diario.clicouNoBaixador = await janela.webContents.executeJavaScript(clicarNoTexto('BAIXADOR NOVA'));
  await esperar(ESPERA_DA_TELA_EM_MS);
  diario.textoDoBaixador = await textoDaTela(janela);
  diario.preencheuOEndereco = await janela.webContents.executeJavaScript(preencherOEndereco(ENDERECO_DO_VIDEO));
  await esperar(PAUSA_EM_MS);
  diario.clicouEmBaixar = await janela.webContents.executeJavaScript(CLICAR_EM_BAIXAR);
  diario.download = diario.clicouEmBaixar ? await esperarOFimDoDownload(janela) : { status: 'NÃO COMEÇOU', texto: '' };
  diario.errosDoBaixador = errosDesde(errosAntes);
}

const CONTAR_O_MICROFONE = `(() => {
  window.provaDaVoz = { pedidosDoMicrofone: 0 };
  navigator.mediaDevices.getUserMedia = () => {
    window.provaDaVoz.pedidosDoMicrofone += 1;
    return Promise.reject(new DOMException('microfone negado pela prova', 'NotAllowedError'));
  };
  return true;
})()`;

async function esperarOErroDaChave(errosAntes) {
  for (let vez = 0; vez < TENTATIVAS_DA_VOZ; vez++) {
    const erro = errosDesde(errosAntes).find((texto) => ERRO_DA_CHAVE_DA_VOZ.test(texto));
    if (erro) return erro;
    await esperar(PAUSA_EM_MS);
  }
  return null;
}

async function conectarAVozSemChave(janela) {
  diario.chaveDoGemini = await janela.webContents.executeJavaScript("window.electronAPI.invoke('get-gemini-token').then((resposta) => resposta ?? null)");
  diario.contouOMicrofone = await janela.webContents.executeJavaScript(CONTAR_O_MICROFONE);
  const errosAntes = diario.erros.length;
  diario.clicouNaVoz = await janela.webContents.executeJavaScript(clicarNoTexto('Potência de IA'));
  diario.erroDaChave = diario.clicouNaVoz ? await esperarOErroDaChave(errosAntes) : null;
  await esperar(ESPERA_DA_TELA_EM_MS);
  diario.textoDepoisDaVoz = await textoDaTela(janela);
  diario.pedidosDoMicrofone = await janela.webContents.executeJavaScript('window.provaDaVoz.pedidosDoMicrofone');
  diario.errosDaVoz = errosDesde(errosAntes);
}

const PARTES = {
  'tela-inicial': verTelaInicial,
  configuracoes: abrirConfiguracoes,
  baixador: baixarVideoCurto,
  voz: conectarAVozSemChave,
};

async function conduzir() {
  const janela = await acharAJanela();
  await esperar(ESPERA_DA_TELA_EM_MS);
  diario.textoDaTelaInicial = await textoDaTela(janela);
  const linhas = diario.textoDaTelaInicial.split('\n').map((linha) => linha.trim()).filter(Boolean);
  diario.menu = linhas.slice(0, Math.max(0, linhas.findIndex((linha) => RELOGIO.test(linha))));
  diario.errosDaAbertura = diario.erros.slice();
  await PARTES[PARTE](janela);
  fs.mkdirSync(SAIDA, { recursive: true });
  fs.writeFileSync(path.join(SAIDA, 'diario.json'), JSON.stringify(diario, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  app.exit(1);
});
