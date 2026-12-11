'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PAINEIS, ABA_DA_SUITE, CANAIS_QUE_SAIRAM, rotuloDoPainel, PISO_DE_BOTOES_DA_TELA_INICIAL, botoesAbaixoDoPiso, semAjustesNaJanelaEstreita, resumoDosCliques, botoesMortos, ajustesSemCentral, ehBotaoDoPainelNovo } = require('./pagina');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const NUMERO = 514;
const PARTE = argumento('parte');
const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const TEMPO_DO_ELETRON_EM_MS = 480000;
const MENU_QUE_SAIU = ['GRAVAÇÃO DE TELA', 'BAIXADOR NOVA', 'ESTÚDIO DE FOTOS', 'SINAIS DE NEGOCIAÇÃO'];
const CARTOES_QUE_SAIRAM = ['Captura de Tela HD', 'Baixador de Mídia de Todos os Formatos', 'Síntese de Imagem por IA', 'Scanner EMA de 1 Min'];
const CHAVES_QUE_SAIRAM = ['onOpenDownloader', 'onYtFloatingDownload', 'screenRecorder'];
const CANAIS_DE_VIDEO_COM_IA_E_CAMERA = /kling|youtube|voice|virtual-cam|cam-?live|physical-mobile|studio|rtmp|ios|veo|exported-files/i;
const CANAIS_DO_ASSISTENTE_QUE_A_504_TIROU = ['get-nova-voice', 'save-nova-voice'];
const SEM_MANIPULADOR = /No handler registered/;
const ERRO_DE_CODIGO = /No handler registered|is not a function|Cannot read prop|is not defined/;
const mostra = (tela, texto) => tela.toLocaleUpperCase('pt-BR').includes(texto.toLocaleUpperCase('pt-BR'));

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO}-`));
  const pasta = path.join(base, `prova-${NUMERO}-${PARTE}`);
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  return { pasta, criada: !process.env.NOVA_LOTE_DADOS && base };
}

const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));

function ambienteDoApp(dados) {
  const casa = path.join(dados, 'casa');
  const temporaria = path.join(dados, 'tmp');
  fs.mkdirSync(temporaria, { recursive: true });
  fs.mkdirSync(casa, { recursive: true });
  const ambiente = { ...process.env, HOME: casa, USERPROFILE: casa, TMPDIR: temporaria, TEMP: temporaria, TMP: temporaria };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  delete ambiente.GEMINI_API_KEY;
  return ambiente;
}

function rodarOEletron(args, ambiente) {
  return new Promise((resolver, rejeitar) => {
    const filho = spawn(eletron(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: ambiente });
    const saida = [];
    filho.stdout.on('data', (pedaco) => saida.push(pedaco));
    filho.stderr.on('data', (pedaco) => saida.push(pedaco));
    const prazo = setTimeout(() => filho.kill(), TEMPO_DO_ELETRON_EM_MS);
    filho.on('error', rejeitar);
    filho.on('close', (codigo) => {
      clearTimeout(prazo);
      if (codigo === 0) return resolver();
      rejeitar(new Error(`o Electron saiu com ${codigo}: ${Buffer.concat(saida).toString('utf8').slice(-2500)}`));
    });
  });
}

async function verNoApp({ lado, raiz, pasta }) {
  const dados = path.join(pasta, `${lado}-dados`);
  const saida = path.join(pasta, `${lado}-saida`);
  const args = [path.join(__dirname, 'condutor.js'), '--raiz', raiz, '--dados', dados, '--saida', saida, '--parte', PARTE, '--lado', lado, '--use-mock-keychain'];
  await rodarOEletron(args, ambienteDoApp(dados));
  return JSON.parse(fs.readFileSync(path.join(saida, 'diario.json'), 'utf8'));
}

const soNaPrimeira = (primeira, segunda) => primeira.filter((item) => !segunda.includes(item));
const nomeSemForma = (nome) => nome.toLocaleUpperCase('pt-BR').replace(/\s+/g, '');

function botoesQueAMainNaoTem(main, head) {
  assert.ok(main.abriuASuite, `main: não achei o botão ${ABA_DA_SUITE}, que abre a suíte de ferramentas`);
  const daMain = new Set([...main.botoes, ...main.botoesComASuite].map(nomeSemForma));
  return head.botoes.filter((nome) => !daMain.has(nomeSemForma(nome)) && !ehBotaoDoPainelNovo(nome));
}

function conferirBotoes(main, head) {
  const faltamNaMain = MENU_QUE_SAIU.filter((texto) => !mostra(main.textoDaTelaInicial, texto));
  assert.deepStrictEqual(faltamNaMain, [], `main: a tela inicial não mostrou ${faltamNaMain.join(', ')}; a conferência do head não provaria nada`);
  const sobrasNoHead = [...MENU_QUE_SAIU, ...CARTOES_QUE_SAIRAM].filter((texto) => mostra(head.textoDaTelaInicial, texto));
  assert.deepStrictEqual(sobrasNoHead, [], `head: a tela inicial ainda mostra ${sobrasNoHead.join(', ')}`);
  const sumiram = soNaPrimeira(main.botoes, head.botoes);
  const apareceram = botoesQueAMainNaoTem(main, head);
  assert.deepStrictEqual(apareceram, [], `head: botões novos que a main não tem nem na tela inicial nem na suíte de ferramentas (aba ${ABA_DA_SUITE}): ${JSON.stringify(apareceram)}`);
  return sumiram;
}

function conferirPonte(main, head) {
  const sairam = soNaPrimeira(main.chavesDaPonte, head.chavesDaPonte);
  for (const chave of CHAVES_QUE_SAIRAM) assert.ok(sairam.includes(chave), `head: a ponte ainda tem ${chave} (ou a main não tinha)`);
  const dasOutrasFuncoes = sairam.filter((chave) => CANAIS_DE_VIDEO_COM_IA_E_CAMERA.test(chave));
  assert.deepStrictEqual(dasOutrasFuncoes, [], `head: sumiram da ponte chaves de vídeo com IA ou de câmera: ${dasOutrasFuncoes.join(', ')}`);
  return sairam;
}

function conferirCanais(main, head) {
  for (const canal of CANAIS_QUE_SAIRAM) {
    assert.ok(main.canaisRegistrados.includes(canal), `main: o canal ${canal} não existe; a conferência do head não provaria nada`);
    assert.ok(!head.canaisRegistrados.includes(canal), `head: o canal ${canal} ainda está registrado`);
    assert.ok(SEM_MANIPULADOR.test(head.canaisQueSairam[canal]), `head: o canal ${canal} ainda responde (${head.canaisQueSairam[canal]})`);
  }
  const deVideoEDeCamera = main.canaisRegistrados.filter((canal) => CANAIS_DE_VIDEO_COM_IA_E_CAMERA.test(canal) && !CANAIS_DO_ASSISTENTE_QUE_A_504_TIROU.includes(canal));
  const perdidos = soNaPrimeira(deVideoEDeCamera, head.canaisRegistrados);
  assert.deepStrictEqual(perdidos, [], `head: canais de vídeo com IA ou de câmera que a main tem e o head perdeu: ${perdidos.join(', ')}`);
  for (const canal of Object.keys(head.canaisQueFicam)) assert.strictEqual(head.canaisQueFicam[canal], 'respondeu', `head: o canal ${canal} deveria continuar (${head.canaisQueFicam[canal]})`);
  return deVideoEDeCamera;
}

async function provarSemFuncoes(pasta) {
  const main = await verNoApp({ lado: 'main', raiz: raizDaMain, pasta });
  const head = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta });
  const botoes = conferirBotoes(main, head);
  const chaves = conferirPonte(main, head);
  const preservados = conferirCanais(main, head);
  const erros = head.errosDaAbertura.filter((erro) => ERRO_DE_CODIGO.test(erro));
  assert.deepStrictEqual(erros, [], `head: o console da abertura tem erro de código: ${JSON.stringify(erros)}`);
  console.log(`main: a tela inicial mostra ${MENU_QUE_SAIU.join(', ')}; os canais ${CANAIS_QUE_SAIRAM.join(', ')} existem`);
  console.log(`head: a tela inicial sem nenhum desses botões nem os cartões ${CARTOES_QUE_SAIRAM.join(', ')}; botões que sumiram em relação à main ${JSON.stringify(botoes)}; chaves da ponte que sumiram ${JSON.stringify(chaves)}`);
  console.log(`head: os 7 canais respondem "${SEM_MANIPULADOR.source}"; ${Object.keys(head.canaisQueFicam).join(', ')} seguem respondendo; os ${preservados.length} canais de vídeo com IA e câmera da main seguem registrados`);
  return 'no app inteiro (main.js real, dados temporários) a tela inicial da main mostra os botões do Baixador, do Estúdio de fotos, dos Sinais de negociação e da Gravação de tela e a do head não mostra nem eles nem os cartões dessas funções, os 7 canais dessas funções e as 3 chaves da ponte deixaram de existir no head, e nenhum canal de vídeo com IA ou de câmera sumiu';
}

function conferirPaineis(lado, diario) {
  for (const esperado of PAINEIS) {
    const { textos } = esperado;
    const rotulo = rotuloDoPainel(esperado, lado);
    const painel = diario.paineis.find((item) => item.rotulo === rotulo);
    assert.ok(painel && painel.clicou, `${lado}: não achei o botão ${rotulo}`);
    const faltam = textos.filter((texto) => !mostra(painel.texto, texto));
    assert.deepStrictEqual(faltam, [], `${lado}: o painel ${rotulo} não mostrou ${faltam.join(', ')}`);
    const erros = painel.erros.filter((erro) => ERRO_DE_CODIGO.test(erro));
    assert.deepStrictEqual(erros, [], `${lado}: o painel ${rotulo} deu erro de código no console: ${JSON.stringify(erros)}`);
    console.log(`${lado}: ${rotulo} abriu com ${textos.map((texto) => `"${texto}"`).join(', ')}; erros de código no console ${JSON.stringify(erros)}`);
  }
}

async function provarPaineis(pasta) {
  const main = await verNoApp({ lado: 'main', raiz: raizDaMain, pasta });
  const head = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta });
  conferirPaineis('main', main);
  conferirPaineis('head', head);
  return 'no app inteiro (main.js real, dados temporários) abrem, na main e no head, os painéis de criação de vídeo com IA (ENVIO COM IA), CÂMERA VIRTUAL, PONTE DE CÂMERA MÓVEL, CONTROLE DO CELULAR (iPhone e Android) e NOVA STUDIO, cada um com o mesmo conteúdo e sem erro de código no console';
}

function conferirCliques(lado, diario) {
  assert.strictEqual(botoesAbaixoDoPiso(diario.cliques), false, `${lado}: a tela inicial tem de ter ao menos ${PISO_DE_BOTOES_DA_TELA_INICIAL} botões e só achei ${diario.cliques.length}`);
  const semBotao = diario.cliques.filter((clique) => !clique.clicou);
  assert.deepStrictEqual(semBotao, [], `${lado}: botões que sumiram ao recarregar: ${JSON.stringify(semBotao.map((clique) => clique.nome))}`);
  const comErro = diario.cliques.filter((clique) => clique.erros.some((erro) => ERRO_DE_CODIGO.test(erro)));
  assert.deepStrictEqual(comErro, [], `${lado}: botões com erro de código no console: ${JSON.stringify(comErro.map((clique) => [clique.nome, clique.erros]))}`);
  return botoesMortos(diario.cliques).map((clique) => clique.nome);
}

async function provarBotoes(pasta) {
  const head = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta });
  const parados = conferirCliques('head', head);
  assert.deepStrictEqual(parados, [], `head: botões que não fazem nada: ${JSON.stringify(parados)}`);
  assert.strictEqual(semAjustesNaJanelaEstreita(head.cliques), false, 'head: o clique do Ajustes do ícone na janela estreita não aconteceu');
  const semCentral = ajustesSemCentral(head.cliques);
  assert.deepStrictEqual(semCentral, [], `head: o Ajustes sozinho não abriu a Central: ${JSON.stringify(semCentral.map((clique) => clique.numero))}`);
  const estreitos = head.cliques.filter((clique) => clique.naJanelaEstreita).map((clique) => clique.nome);
  console.log(`head: ${head.cliques.length} botões da tela inicial clicados, ${resumoDosCliques(head.cliques)}, e nenhum dá erro de código: ${JSON.stringify(head.cliques.map((clique) => clique.nome))}; clicados na janela estreita (barra de baixo): ${JSON.stringify(estreitos)}`);
  return `no app inteiro do head (main.js real, dados temporários) dos ${head.cliques.length} botões da tela inicial, ${resumoDosCliques(head.cliques)} e o Ajustes do ícone abre a Central na janela estreita, e nenhum deixa erro de código no console`;
}

const PARTES = {
  'sem-funcoes': provarSemFuncoes,
  paineis: provarPaineis,
  botoes: provarBotoes,
};

async function principal() {
  assert.ok(PARTES[PARTE], `--parte deve ser uma de: ${Object.keys(PARTES).join(', ')}`);
  const { pasta, criada } = pastaDeTrabalho();
  try {
    const resumo = await PARTES[PARTE](pasta);
    if (resumo) console.log(`PASSOU: ${resumo}`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal().catch((erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exit(1);
});
