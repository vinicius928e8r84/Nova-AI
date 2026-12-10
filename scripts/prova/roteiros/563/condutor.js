'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const { TAMANHOS, ESCRITOS, CAMPOS, ABAS_DA_FAZENDA, ABAS_DOS_AJUSTES } = require('./dados');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const DIST = path.resolve(argumento('dist'));
const DADOS = argumento('dados');
const SAIDA = argumento('saida');
const PRAZO_EM_MS = 300000;
const ESPERA_DA_ABERTURA_EM_MS = 4000;
const ESPERA_DO_PASSO_EM_MS = 700;
const ESPERA_DO_FIM_DA_FAZENDA_EM_MS = 6000;
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

fs.mkdirSync(DADOS, { recursive: true });
app.setPath('userData', DADOS);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

const AJUDA_NA_PAGINA = `(() => {
  const noTopo = (elemento) => {
    const caixa = elemento.getBoundingClientRect();
    if (!caixa.width || !caixa.height) return false;
    const x = Math.min(Math.max(caixa.left + caixa.width / 2, 0), innerWidth - 1);
    const y = Math.min(Math.max(caixa.top + caixa.height / 2, 0), innerHeight - 1);
    const topo = document.elementFromPoint(x, y);
    return Boolean(topo) && (elemento.contains(topo) || topo.contains(elemento));
  };
  const texto = (elemento) => (elemento.innerText || elemento.getAttribute('aria-label') || elemento.title || '').replace(/\\s+/g, ' ').trim();
  const comeca = (elemento, procurado) => texto(elemento).toLocaleUpperCase('pt-BR').startsWith(procurado.toLocaleUpperCase('pt-BR'));
  const aVista = (elemento) => { elemento.scrollIntoView({ block: 'center', inline: 'center' }); return noTopo(elemento); };
  const botao = (procurado) => [...document.querySelectorAll('button, summary, a')].find((elemento) => comeca(elemento, procurado) && aVista(elemento));
  const campo = (marca) => [...document.querySelectorAll('input, textarea')].find((elemento) => (elemento.placeholder === marca || elemento.getAttribute('aria-label') === marca) && aVista(elemento));
  const valorNativo = (elemento) => Object.getOwnPropertyDescriptor(Object.getPrototypeOf(elemento), 'value').set;
  window.__prova = {
    noTopo,
    clicar: (procurado) => {
      const alvo = botao(procurado);
      if (!alvo) return false;
      alvo.click();
      return 'visível';
    },
    abrirOsAjustes: () => {
      const todos = [...document.querySelectorAll('button')].filter((elemento) => elemento.title === 'Ajustes' || elemento.innerText.trim().toUpperCase() === 'AJUSTES');
      const alvo = todos.find(noTopo);
      if (!alvo) return false;
      alvo.click();
      return 'visível';
    },
    escrever: (marca, valor) => {
      const alvo = campo(marca);
      if (!alvo) return null;
      valorNativo(alvo).call(alvo, String(valor));
      alvo.dispatchEvent(new Event('input', { bubbles: true }));
      alvo.dispatchEvent(new Event('change', { bubbles: true }));
      return alvo.value;
    },
    valor: (marca) => { const alvo = campo(marca); return alvo ? alvo.value : null; },
    tem: (procurado) => Boolean(botao(procurado)),
    campos: (marcas) => Object.fromEntries(marcas.map((marca) => [marca, Boolean(campo(marca))])),
    botoes: (nomes) => Object.fromEntries(nomes.map((nome) => [nome, Boolean(botao(nome))])),
    mostra: (trecho) => noTopo(document.body) && document.body.innerText.toLocaleUpperCase('pt-BR').includes(trecho.toLocaleUpperCase('pt-BR')),
    caixa: (seletor) => { const alvo = document.querySelector(seletor); if (!alvo) return null; const c = alvo.getBoundingClientRect(); return { x: c.left, y: c.top, largura: c.width, altura: c.height }; },
    fundo: (seletor) => { const alvo = document.querySelector(seletor); return alvo ? getComputedStyle(alvo).backgroundColor : null; },
    aberto: (seletor) => { const alvo = document.querySelector(seletor); return alvo ? alvo.open : null; },
    contar: (seletor) => document.querySelectorAll(seletor).length,
    pressionado: (procurado) => { const alvo = botao(procurado); return alvo ? alvo.getAttribute('aria-pressed') : null; },
    pedidos: () => window.electronAPI.pedidos.slice(),
  };
  return true;
})()`;

async function fotografar(janela, nome, tamanho, { doTopo = true } = {}) {
  if (doTopo) await janela.webContents.executeJavaScript("document.querySelectorAll('.rolo, .ficha, .aba-corpo').forEach((elemento) => { elemento.scrollTop = 0; })");
  await esperar(ESPERA_DO_PASSO_EM_MS);
  const arquivo = path.join(SAIDA, `${tamanho.largura}x${tamanho.altura}-${nome}.png`);
  const imagem = await janela.webContents.capturePage();
  fs.writeFileSync(arquivo, imagem.resize({ width: tamanho.largura, height: tamanho.altura }).toPNG());
  return arquivo;
}

function preparar(janela) {
  const naPagina = (codigo) => janela.webContents.executeJavaScript(codigo);
  const chamar = (funcao, ...argumentos) => naPagina(`window.__prova.${funcao}(${argumentos.map((valor) => JSON.stringify(valor)).join(',')})`);
  const passo = async (funcao, ...argumentos) => {
    const resposta = await chamar(funcao, ...argumentos);
    await esperar(ESPERA_DO_PASSO_EM_MS);
    return resposta;
  };
  const tecla = async (codigo) => {
    janela.webContents.sendInputEvent({ type: 'keyDown', keyCode: codigo });
    janela.webContents.sendInputEvent({ type: 'keyUp', keyCode: codigo });
    await esperar(ESPERA_DO_PASSO_EM_MS);
  };
  const abrir = async () => {
    await janela.loadFile(path.join(DIST, 'index.html'));
    await esperar(ESPERA_DA_ABERTURA_EM_MS);
    await naPagina(AJUDA_NA_PAGINA);
    janela.webContents.focus();
  };
  return { chamar, passo, tecla, abrir };
}

async function provarAFazenda(janela, tamanho, pagina) {
  const { chamar, passo, tecla, abrir } = pagina;
  const fazenda = { abas: [] };
  await abrir();
  fazenda.abriu = await passo('clicar', 'Fazenda de Navegadores');
  fazenda.caixa = await chamar('caixa', '.tela-da-fazenda');
  fazenda.fundo = await chamar('fundo', '.tela-da-fazenda');
  fazenda.rodapeRepeteONome = await chamar('mostra', 'Fazenda de Navegadores Automação');
  for (const aba of ABAS_DA_FAZENDA) {
    const clique = await passo('clicar', aba.aba);
    const foto = await fotografar(janela, `fazenda-${fazenda.abas.length + 1}`, tamanho);
    fazenda.abas.push({
      aba: aba.aba, clique, foto, pressionada: await chamar('pressionado', aba.aba),
      campos: await chamar('campos', aba.campos), botoes: await chamar('botoes', aba.botoes),
    });
  }
  await passo('clicar', 'Controle da fazenda');
  const respostas = {};
  respostas.url = await passo('escrever', CAMPOS.url, ESCRITOS.url);
  respostas.reconhecida = await chamar('mostra', 'detected');
  respostas.comentarAntes = await chamar('pressionado', 'Comentar');
  await passo('clicar', 'Comentar');
  respostas.comentarDepois = await chamar('pressionado', 'Comentar');
  respostas.caixaDoComentario = await passo('escrever', CAMPOS.comentario, ESCRITOS.comentario);
  respostas.lote = await passo('escrever', CAMPOS.lote, ESCRITOS.lote);
  respostas.loteMostrado = await chamar('mostra', 'Lote Simultâneo');
  respostas.perfilAntes = await chamar('pressionado', 'Profile-01');
  await passo('clicar', 'Profile-01');
  respostas.perfilDepois = await chamar('pressionado', 'Profile-01');
  await passo('clicar', 'Nenhum');
  respostas.perfilDepoisDeNenhum = await chamar('pressionado', 'Profile-01');
  await passo('clicar', 'Painel de perfis');
  respostas.linhasAntes = await chamar('contar', '.tela-da-fazenda tbody tr');
  await passo('clicar', 'Adicionar perfil');
  respostas.linhasDepois = await chamar('contar', '.tela-da-fazenda tbody tr');
  await passo('clicar', 'Controle da fazenda');
  await passo('clicar', 'Todos');
  respostas.perfilDepoisDeTodos = await chamar('pressionado', 'Profile-01');
  await passo('clicar', 'Iniciar fazenda');
  respostas.registrosDepoisDeIniciar = await chamar('contar', '.tela-da-fazenda .registro');
  respostas.abaDepoisDeIniciar = await chamar('pressionado', 'Registros ao Vivo');
  await passo('clicar', 'Controle da fazenda');
  respostas.pararAparece = await chamar('tem', 'Parar fazenda');
  await passo('clicar', 'Parar fazenda');
  respostas.iniciarVolta = await chamar('tem', 'Iniciar fazenda');
  await passo('clicar', 'Registros ao Vivo');
  await esperar(ESPERA_DO_FIM_DA_FAZENDA_EM_MS);
  respostas.registrosAntesDeLimpar = await chamar('contar', '.tela-da-fazenda .registro');
  await passo('clicar', 'Limpar');
  respostas.registrosDepoisDeLimpar = await chamar('contar', '.tela-da-fazenda .registro');
  fazenda.respostas = respostas;
  await tecla('Escape');
  fazenda.depoisDoEsc = { aberta: Boolean(await chamar('caixa', '.tela-da-fazenda')), painel: await chamar('tem', 'Fazenda de Navegadores') };
  await passo('clicar', 'Fazenda de Navegadores');
  fazenda.reabriu = Boolean(await chamar('caixa', '.tela-da-fazenda'));
  await passo('clicar', '← Painel');
  fazenda.depoisDoPainel = { aberta: Boolean(await chamar('caixa', '.tela-da-fazenda')), painel: await chamar('tem', 'Fazenda de Navegadores') };
  return fazenda;
}

async function provarOsAjustes(janela, tamanho, pagina) {
  const { chamar, passo, tecla, abrir } = pagina;
  const ajustes = { abas: [] };
  await abrir();
  ajustes.abriu = await passo('abrirOsAjustes');
  ajustes.caixa = await chamar('caixa', '.tela-dos-ajustes');
  ajustes.fundo = await chamar('fundo', '.tela-dos-ajustes');
  for (const aba of ABAS_DOS_AJUSTES) {
    const clique = await passo('clicar', aba.aba);
    const foto = await fotografar(janela, `ajustes-${ajustes.abas.length + 1}`, tamanho);
    const mostra = {};
    for (const trecho of aba.mostra) mostra[trecho] = await chamar('mostra', trecho);
    ajustes.abas.push({
      aba: aba.aba, clique, foto, pressionada: await chamar('pressionado', aba.aba), mostra,
      campos: await chamar('campos', aba.campos), botoes: await chamar('botoes', aba.botoes),
    });
  }
  const respostas = {};
  await passo('clicar', 'api');
  respostas.chaveDoMotorLida = await chamar('valor', CAMPOS.motor);
  await passo('escrever', CAMPOS.motor, ESCRITOS.motor);
  await passo('clicar', 'Atualizar Registros');
  await passo('clicar', 'Automação do YouTube');
  respostas.guiaFechadoNaAbertura = (await chamar('aberto', '.tela-dos-ajustes details.mais')) === false;
  respostas.chaveDoYoutubeLida = await chamar('valor', CAMPOS.youtube);
  respostas.segredoLido = await chamar('valor', CAMPOS.segredo);
  await passo('clicar', 'Setup Guide / Tareeqa');
  respostas.guiaAbertoNumClique = await chamar('aberto', '.tela-dos-ajustes details.mais');
  respostas.guiaMostraOPasso = await chamar('mostra', 'YouTube Data API v3');
  respostas.fotoDoGuia = await fotografar(janela, 'ajustes-guia-do-youtube', tamanho, { doTopo: false });
  await passo('escrever', CAMPOS.youtube, ESCRITOS.youtube);
  await passo('escrever', CAMPOS.segredo, ESCRITOS.segredo);
  await passo('clicar', 'Escolher Vídeo');
  respostas.videoEscolhido = await chamar('mostra', path.posix.basename(ESCRITOS.video));
  await passo('clicar', 'Salvar Configuração do YouTube');
  respostas.avisoDeSalvo = await chamar('mostra', 'Ajustes do YouTube salvos com segurança!');
  await passo('clicar', 'INICIAR UPLOAD DO YOUTUBE AGORA');
  respostas.pedidos = await chamar('pedidos');
  ajustes.respostas = respostas;
  await tecla('Escape');
  ajustes.depoisDoEsc = Boolean(await chamar('caixa', '.tela-dos-ajustes'));
  await passo('abrirOsAjustes');
  ajustes.reabriu = Boolean(await chamar('caixa', '.tela-dos-ajustes'));
  await passo('clicar', 'api');
  ajustes.relidosAoReabrir = { motor: await chamar('valor', CAMPOS.motor) };
  await passo('clicar', 'Automação do YouTube');
  ajustes.relidosAoReabrir.youtube = await chamar('valor', CAMPOS.youtube);
  ajustes.relidosAoReabrir.segredo = await chamar('valor', CAMPOS.segredo);
  ajustes.relidosAoReabrir.video = await chamar('mostra', path.posix.basename(ESCRITOS.video));
  await passo('clicar', '← Painel');
  ajustes.depoisDoPainel = Boolean(await chamar('caixa', '.tela-dos-ajustes'));
  await passo('abrirOsAjustes');
  await passo('clicar', 'Sair');
  ajustes.depoisDoSair = Boolean(await chamar('caixa', '.tela-dos-ajustes'));
  return ajustes;
}

async function provarNoTamanho(tamanho) {
  const janela = new BrowserWindow({
    show: false, width: tamanho.largura, height: tamanho.altura, useContentSize: true,
    webPreferences: { offscreen: true, contextIsolation: false, sandbox: false, preload: path.join(__dirname, 'ponte-de-mentira.js') },
  });
  const abertasPorFora = [];
  janela.webContents.setWindowOpenHandler(({ url }) => {
    abertasPorFora.push(url);
    return { action: 'deny' };
  });
  try {
    const pagina = preparar(janela);
    const fazenda = await provarAFazenda(janela, tamanho, pagina);
    const ajustes = await provarOsAjustes(janela, tamanho, pagina);
    const janelaDaPagina = await pagina.chamar('caixa', 'body');
    return { ...tamanho, janelaDaPagina, abertasPorFora, fazenda, ajustes };
  } finally {
    janela.destroy();
  }
}

async function conduzir() {
  fs.mkdirSync(SAIDA, { recursive: true });
  const diario = { plataforma: process.platform, eletron: process.versions.electron, tamanhos: [] };
  for (const tamanho of TAMANHOS) diario.tamanhos.push(await provarNoTamanho(tamanho));
  fs.writeFileSync(path.join(SAIDA, 'diario.json'), JSON.stringify(diario, null, 2));
}

setTimeout(() => app.exit(3), PRAZO_EM_MS).unref();
app.whenReady().then(conduzir).then(() => app.exit(0), (erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  app.exit(1);
});
