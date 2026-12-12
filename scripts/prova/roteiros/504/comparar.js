'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PAINEIS, PISO_DE_BOTOES_DA_TELA_INICIAL, botoesAbaixoDoPiso, semAjustesNaJanelaEstreita, resumoDosCliques, botoesMortos, ajustesSemCentral } = require('./pagina');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const NUMERO = 504;
const PARTE = argumento('parte');
const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const TEMPO_DO_ELETRON_EM_MS = 480000;
const TEXTOS_DA_MAIN = ['Potência de IA', 'Cérebro', 'Conversas'];
const TEXTOS_DO_ASSISTENTE = [...TEXTOS_DA_MAIN, 'Nova Sessão', 'Limpar sessão de chat'];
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
  const args = [path.join(__dirname, 'condutor.js'), '--raiz', raiz, '--dados', dados, '--saida', saida, '--parte', PARTE, '--use-mock-keychain'];
  await rodarOEletron(args, ambienteDoApp(dados));
  return JSON.parse(fs.readFileSync(path.join(saida, 'diario.json'), 'utf8'));
}

async function provarSemAssistente(pasta) {
  const main = await verNoApp({ lado: 'main', raiz: raizDaMain, pasta });
  const head = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta });
  const faltamNaMain = TEXTOS_DA_MAIN.filter((texto) => !mostra(main.textoDaTelaInicial, texto));
  assert.deepStrictEqual(faltamNaMain, [], `main: a tela inicial não mostrou ${faltamNaMain.join(', ')}; a conferência do head não provaria nada`);
  const sobrasNoHead = TEXTOS_DO_ASSISTENTE.filter((texto) => mostra(head.textoDaTelaInicial, texto));
  assert.deepStrictEqual(sobrasNoHead, [], `head: a tela inicial ainda mostra ${sobrasNoHead.join(', ')}`);
  for (const canal of Object.keys(head.canaisQueSairam)) {
    assert.ok(SEM_MANIPULADOR.test(head.canaisQueSairam[canal]), `head: o canal ${canal} ainda responde (${head.canaisQueSairam[canal]})`);
    assert.ok(!SEM_MANIPULADOR.test(main.canaisQueSairam[canal]), `main: o canal ${canal} não existe (${main.canaisQueSairam[canal]}); a conferência do head não provaria nada`);
  }
  for (const canal of Object.keys(head.canaisQueFicam)) assert.strictEqual(head.canaisQueFicam[canal], 'respondeu', `head: o canal ${canal} deveria continuar (${head.canaisQueFicam[canal]})`);
  const erros = head.errosDaAbertura.filter((erro) => ERRO_DE_CODIGO.test(erro));
  assert.deepStrictEqual(erros, [], `head: o console da abertura tem erro de código: ${JSON.stringify(erros)}`);
  console.log(`main: a tela inicial mostra ${TEXTOS_DA_MAIN.join(', ')}; os canais ${Object.keys(main.canaisQueSairam).join(', ')} existem`);
  console.log(`head: a tela inicial sem nenhum de ${TEXTOS_DO_ASSISTENTE.join(', ')}; esses canais respondem "${SEM_MANIPULADOR.source}"; ${Object.keys(head.canaisQueFicam).join(' e ')} seguem respondendo; botões ${JSON.stringify(head.botoes.filter(Boolean))}`);
  return 'no app inteiro (main.js real, dados temporários) a tela inicial da main mostra o assistente e a do head não, e os canais do assistente deixaram de existir no head enquanto a chave do Gemini e a versão do app seguem respondendo';
}

async function provarPaineis(pasta) {
  const head = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta });
  for (const { rotulo, textos } of PAINEIS) {
    const painel = head.paineis.find((item) => item.rotulo === rotulo);
    assert.ok(painel && painel.clicou, `head: não achei o botão ${rotulo}`);
    const faltam = textos.filter((texto) => !mostra(painel.texto, texto));
    assert.deepStrictEqual(faltam, [], `head: o painel ${rotulo} não mostrou ${faltam.join(', ')}`);
    const erros = painel.erros.filter((erro) => ERRO_DE_CODIGO.test(erro));
    assert.deepStrictEqual(erros, [], `head: o painel ${rotulo} deu erro de código no console: ${JSON.stringify(erros)}`);
    console.log(`head: ${rotulo} abriu com ${textos.map((texto) => `"${texto}"`).join(', ')}; erros de código no console ${JSON.stringify(erros)}`);
  }
  return 'no app inteiro do head (main.js real, dados temporários) abrem os painéis Criar vídeo com IA, Câmera Falsa, Ponte de Câmera ao Vivo, Controle do Celular (iPhone e Android) e Encenario Studio, cada um com o seu conteúdo e sem erro de código no console';
}

async function provarBotoes(pasta) {
  const head = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta });
  assert.strictEqual(botoesAbaixoDoPiso(head.cliques), false, `head: a tela inicial tem de ter ao menos ${PISO_DE_BOTOES_DA_TELA_INICIAL} botões e só achei ${head.cliques.length}`);
  const semBotao = head.cliques.filter((clique) => !clique.clicou);
  assert.deepStrictEqual(semBotao, [], `head: botões que sumiram ao recarregar: ${JSON.stringify(semBotao.map((clique) => clique.nome))}`);
  const mortos = botoesMortos(head.cliques);
  assert.deepStrictEqual(mortos, [], `head: botões que não fazem nada: ${JSON.stringify(mortos.map((clique) => clique.nome))}`);
  assert.strictEqual(semAjustesNaJanelaEstreita(head.cliques), false, 'head: o clique do Ajustes do ícone na janela estreita não aconteceu');
  const semCentral = ajustesSemCentral(head.cliques);
  assert.deepStrictEqual(semCentral, [], `head: o Ajustes sozinho não abriu a Central: ${JSON.stringify(semCentral.map((clique) => clique.numero))}`);
  const comErro = head.cliques.filter((clique) => clique.erros.some((erro) => ERRO_DE_CODIGO.test(erro)));
  assert.deepStrictEqual(comErro, [], `head: botões com erro de código no console: ${JSON.stringify(comErro.map((clique) => [clique.nome, clique.erros]))}`);
  const estreitos = head.cliques.filter((clique) => clique.naJanelaEstreita).map((clique) => clique.nome);
  console.log(`head: ${head.cliques.length} botões da tela inicial clicados, ${resumoDosCliques(head.cliques)}, e nenhum dá erro de código: ${JSON.stringify(head.cliques.map((clique) => clique.nome))}; clicados na janela estreita (barra de baixo): ${JSON.stringify(estreitos)}`);
  return `no app inteiro do head (main.js real, dados temporários) dos ${head.cliques.length} botões da tela inicial, ${resumoDosCliques(head.cliques)} e o Ajustes do ícone abre a Central na janela estreita, e nenhum deixa erro de código no console`;
}

const PARTES = {
  'sem-assistente': provarSemAssistente,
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
