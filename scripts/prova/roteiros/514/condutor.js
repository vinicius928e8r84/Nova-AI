'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain } = require('electron');
const pagina = require('./pagina');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const RAIZ = argumento('raiz');
const DADOS = argumento('dados');
const SAIDA = argumento('saida');
const PARTE = argumento('parte');
const LADO = argumento('lado');
const PASTAS_DO_APP = ['userData', 'appData', 'documents', 'downloads', 'desktop', 'videos', 'music', 'pictures', 'logs'];
const PRAZO_EM_MS = 400000;
const TENTATIVAS_DA_JANELA = 240;
const PAUSA_EM_MS = 500;
const ESPERA_DA_TELA_EM_MS = 4000;
const ESPERA_DO_CLIQUE_EM_MS = 1800;
const NIVEL_DE_ERRO = 3;
const JANELA_ESTREITA = { screenPosition: 'mobile', screenSize: { width: 430, height: 900 }, viewSize: { width: 430, height: 900 }, deviceScaleFactor: 0, scale: 1 };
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

async function acharAJanela() {
  for (let vez = 0; vez < TENTATIVAS_DA_JANELA; vez++) {
    const janela = BrowserWindow.getAllWindows().find((aberta) => /^https?:/.test(aberta.webContents.getURL()));
    if (janela && await janela.webContents.executeJavaScript(pagina.PAGINA_PRONTA).catch(() => false)) return janela;
    await esperar(PAUSA_EM_MS);
  }
  throw new Error('a janela principal não abriu');
}

const executar = (janela, codigo) => janela.webContents.executeJavaScript(codigo);
const textoDaTela = (janela) => executar(janela, 'document.body.innerText');
const errosDesde = (inicio) => diario.erros.slice(inicio);

async function recarregar(janela) {
  janela.webContents.reloadIgnoringCache();
  await esperar(PAUSA_EM_MS);
  for (let vez = 0; vez < TENTATIVAS_DA_JANELA; vez++) {
    if (await executar(janela, pagina.PAGINA_PRONTA).catch(() => false)) return esperar(ESPERA_DA_TELA_EM_MS);
    await esperar(PAUSA_EM_MS);
  }
  throw new Error('a janela principal não voltou depois de recarregar');
}

const canaisRegistrados = () => Array.from(ipcMain._invokeHandlers.keys()).sort();

async function verTelaInicial(janela) {
  diario.botoes = await executar(janela, pagina.NOMES_DOS_BOTOES);
  diario.chavesDaPonte = await executar(janela, pagina.CHAVES_DA_PONTE);
  diario.canaisRegistrados = canaisRegistrados();
  diario.canaisQueSairam = {};
  if (LADO === 'head') {
    for (const canal of pagina.CANAIS_QUE_SAIRAM) diario.canaisQueSairam[canal] = await executar(janela, pagina.chamarCanal(canal));
  }
  diario.canaisQueFicam = {};
  for (const canal of pagina.CANAIS_QUE_FICAM) diario.canaisQueFicam[canal] = await executar(janela, pagina.chamarCanal(canal));
  diario.abriuASuite = await executar(janela, pagina.clicarNoBotaoDeNome(pagina.ABA_DA_SUITE));
  await esperar(ESPERA_DO_CLIQUE_EM_MS);
  diario.botoesComASuite = await executar(janela, pagina.NOMES_DOS_BOTOES);
}

async function abrirOsPaineis(janela) {
  diario.paineis = [];
  for (const painel of pagina.PAINEIS) {
    const rotulo = pagina.rotuloDoPainel(painel, LADO);
    await recarregar(janela);
    const errosAntes = diario.erros.length;
    const clicou = await executar(janela, pagina.clicarNoBotaoDeNome(rotulo));
    await esperar(ESPERA_DO_CLIQUE_EM_MS);
    diario.paineis.push({ rotulo, clicou, texto: await textoDaTela(janela), erros: errosDesde(errosAntes) });
  }
}

async function medirOClique(janela, numero, errosAntes) {
  const antes = await executar(janela, pagina.ASSINATURA_DA_TELA);
  const clicou = await executar(janela, pagina.clicarNoBotaoDeNumero(numero));
  await esperar(ESPERA_DO_CLIQUE_EM_MS);
  const depois = await executar(janela, pagina.ASSINATURA_DA_TELA);
  return { clicou, mudouATela: antes !== depois, erros: errosDesde(errosAntes), textoDepois: await textoDaTela(janela) };
}

async function medirNaJanelaEstreita(janela, numero, nome) {
  const errosAntes = diario.erros.length;
  janela.webContents.enableDeviceEmulation(JANELA_ESTREITA);
  try {
    await esperar(PAUSA_EM_MS);
    if (!pagina.BOTOES_MEDIDOS_SEM_OS_IRMAOS.includes(nome)) await executar(janela, pagina.clicarNosIrmaosDoBotao(numero));
    await esperar(ESPERA_DO_CLIQUE_EM_MS);
    return await medirOClique(janela, numero, errosAntes);
  } finally {
    janela.webContents.disableDeviceEmulation();
  }
}

async function clicarEmCadaBotao(janela) {
  diario.cliques = [];
  const total = (await executar(janela, pagina.NOMES_DOS_BOTOES)).length;
  for (let numero = 0; numero < total; numero++) {
    await recarregar(janela);
    const nome = (await executar(janela, pagina.NOMES_DOS_BOTOES))[numero];
    const naJanelaEstreita = await executar(janela, pagina.botaoOculto(numero));
    const medida = naJanelaEstreita ? await medirNaJanelaEstreita(janela, numero, nome) : await medirOClique(janela, numero, diario.erros.length);
    diario.cliques.push({ numero, nome, naJanelaEstreita, ...medida });
  }
}

const PARTES = {
  'sem-funcoes': verTelaInicial,
  paineis: abrirOsPaineis,
  botoes: clicarEmCadaBotao,
};

async function conduzir() {
  const janela = await acharAJanela();
  await esperar(ESPERA_DA_TELA_EM_MS);
  diario.textoDaTelaInicial = await textoDaTela(janela);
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
