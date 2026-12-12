'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const pagina = require('./pagina');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const DIST = path.resolve(argumento('dist'));
const DADOS = argumento('dados');
const SAIDA = argumento('saida');
const LADO = argumento('lado');
const TAMANHOS = argumento('tamanhos').split(',').map((texto) => texto.split('x').map(Number));
const PRAZO_EM_MS = 300000;
const ESPERA_DA_ABERTURA_EM_MS = 6000;
const ESPERA_DO_CLIQUE_EM_MS = 700;
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

fs.mkdirSync(DADOS, { recursive: true });
app.setPath('userData', DADOS);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

async function fotografar(janela, nome, [largura, altura]) {
  const arquivo = path.join(SAIDA, `${LADO}-${largura}x${altura}-${nome}.png`);
  janela.webContents.invalidate();
  await esperar(400);
  const imagem = await janela.webContents.capturePage();
  fs.writeFileSync(arquivo, imagem.resize({ width: largura, height: altura }).toPNG());
  return arquivo;
}

async function rodar(janela, codigo, espera = ESPERA_DO_CLIQUE_EM_MS) {
  const resposta = await janela.webContents.executeJavaScript(codigo).catch((erro) => {
    throw new Error(`a página recusou ${codigo.slice(0, 160)}: ${erro.message}`);
  });
  await esperar(espera);
  return resposta;
}

async function abrirATela(janela) {
  await janela.loadFile(path.join(DIST, 'index.html'));
  await esperar(ESPERA_DA_ABERTURA_EM_MS);
  await rodar(janela, pagina.clicarNoBotao('Criar vídeo com IA'));
  return rodar(janela, pagina.TELA_ABERTA, 0);
}

async function passarPelasAbas(janela, tamanho) {
  const abas = [];
  for (const aba of pagina.ABAS) {
    const clicou = await rodar(janela, pagina.clicarNoBotao(aba));
    const controles = await rodar(janela, pagina.CONTROLES, 300);
    const tela = await rodar(janela, pagina.TELA_ABERTA, 0);
    const foto = await fotografar(janela, `aba-${pagina.ABAS.indexOf(aba) + 1}`, tamanho);
    const respostas = await rodar(janela, pagina.RESPONDER, 300);
    const escritos = await rodar(janela, pagina.ESCREVER, 400);
    abas.push({ aba, clicou, abaMarcada: tela.abaMarcada || '', controles, respostas, guardados: await rodar(janela, pagina.CONFERIR_ESCRITOS, 0), escritos, foto });
  }
  return abas;
}

async function conferirOsMais(janela) {
  await rodar(janela, pagina.FECHAR_OS_MAIS, 300);
  await rodar(janela, pagina.clicarNoBotao('Criador de IA'));
  const ajusteFino = await rodar(janela, pagina.abrirEFecharDeNovo('ajuste-fino', 'input[type=range]', '61'));
  await rodar(janela, pagina.clicarNoBotao('Foto ➔ Vídeo'));
  const chaveKling = await rodar(janela, pagina.abrirEFecharDeNovo('chave-kling', 'input', 'chave-de-prova-560'));
  return { ajusteFino, chaveKling };
}

async function conferirExportados(janela, tamanho) {
  await rodar(janela, pagina.clicarNoBotao('Arquivos exportados 0'));
  const exportados = await rodar(janela, pagina.EXPORTADOS, 0);
  return { ...exportados, foto: await fotografar(janela, 'arquivos-exportados', tamanho) };
}

async function conferirAVolta(janela) {
  const pelaPilula = await rodar(janela, pagina.clicarNoBotao('← Painel'));
  const depoisDaPilula = await rodar(janela, pagina.TELA_ABERTA, 0);
  await abrirATela(janela);
  janela.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  janela.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  await esperar(ESPERA_DO_CLIQUE_EM_MS);
  return { pelaPilula, depoisDaPilula, depoisDoEsc: await rodar(janela, pagina.TELA_ABERTA, 0) };
}

async function conduzirNoTamanho(tamanho) {
  const [largura, altura] = tamanho;
  const janela = new BrowserWindow({ show: false, width: largura, height: altura, useContentSize: true, webPreferences: { offscreen: true } });
  try {
    const aberta = await abrirATela(janela);
    const fotoDaAbertura = await fotografar(janela, 'tela', tamanho);
    const medida = { largura, altura, janela: await rodar(janela, '[innerWidth, innerHeight]', 0), aberta, fotoDaAbertura, abas: await passarPelasAbas(janela, tamanho) };
    if (LADO !== 'head') return medida;
    await abrirATela(janela);
    Object.assign(medida, await conferirOsMais(janela));
    medida.exportados = await conferirExportados(janela, tamanho);
    medida.volta = await conferirAVolta(janela);
    return medida;
  } finally {
    janela.destroy();
  }
}

async function conduzir() {
  fs.mkdirSync(SAIDA, { recursive: true });
  const diario = { lado: LADO, plataforma: process.platform, eletron: process.versions.electron, tamanhos: [] };
  for (const tamanho of TAMANHOS) diario.tamanhos.push(await conduzirNoTamanho(tamanho));
  fs.writeFileSync(path.join(SAIDA, `diario-${LADO}.json`), JSON.stringify(diario, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  process.stderr.write(String(erro && erro.stack ? erro.stack : erro));
  app.exit(1);
});
