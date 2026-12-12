'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { JANELAS, DESTINOS, PR_QUE_MUDA_TELAS, TELAS_QUE_A_576_MUDA, PR_QUE_MUDA_A_MOLDURA, TELAS_QUE_A_573_MUDA, PR_QUE_MUDA_O_CRIAR_VIDEO, TELAS_QUE_A_575_MUDA, EXCECOES, promessaDaTela, nomeDaJanela, problemasDaComparacao, resumoDaComparacao } = require('../roteiros/559/conferir');
const { ABAS_DA_FAZENDA, ABAS_DOS_AJUSTES } = require('../roteiros/563/dados');
const { ABAS } = require('../roteiros/562/conferir');

const TEXTO_DO_DESTINO = {
  'criar-video': 'Voltar Nova Automation SUÍTE E ESTÚDIO DE VÍDEO',
  studio: 'Voltar Nova Pro CoreATIVO',
  'camera-falsa': 'Voltar FALSIFICADOR DE VÍDEO MÓVEL',
  ponte: 'Voltar PONTE DE CÂMERA AO VIVO',
  controle: 'Voltar CONTROLE DO CELULAR',
  fazenda: 'Voltar FAZENDA DE NAVEGADORES',
  ajustes: 'CENTRAL DE CONTROLE',
};
const TEXTO_NOVO_DO_DESTINO = {
  'criar-video': '← Painel Encenario 01 · Vídeo por IA Criar vídeo com IA Suíte e Es',
  fazenda: '← Painel Encenario Cópia de segurança Restaurar Fazenda de N',
  ajustes: '← Painel Encenario Sair CENTRAL DE CONTROLE Ajustes Configur',
  controle: '← Painel Encenario Controle do Celular Plataforma iPhone',
};
const COBERTURA = { 'tela cheia': 1, janela: 0.4, null: 1 };
const COBERTURA_DA_MOLDURA_NOVA = 0.7;
const tudoAchado = (marcas) => Object.fromEntries(marcas.map((marca) => [marca, true]));
const novidadesAchadas = (destino) => ({ botoes: tudoAchado(promessaDaTela(destino.id).botoes), textos: tudoAchado(promessaDaTela(destino.id).textos) });
const CONTROLE_SEM_O_PROMETIDO = { destino: TEXTO_NOVO_DO_DESTINO.controle, cobertura: COBERTURA_DA_MOLDURA_NOVA };

function medida(destino, lado, mudar = {}) {
  const daPr = promessaDaTela(destino.id);
  const base = { id: destino.id, clicado: { x: 500, y: 600, visivel: true }, cobertura: COBERTURA[destino.jeito], destino: TEXTO_DO_DESTINO[destino.id], erros: [] };
  const novo = daPr && lado === 'head' ? { destino: TEXTO_NOVO_DO_DESTINO[destino.id], novidades: novidadesAchadas(destino) } : {};
  if (lado === 'head' && destino.id === 'controle') novo.cobertura = COBERTURA_DA_MOLDURA_NOVA;
  return { ...base, ...novo, ...mudar };
}

function diario(lado, mudar = () => ({})) {
  return { lado, janelas: JANELAS.map((janela) => ({ ...janela, destinos: DESTINOS.map((destino) => medida(destino, lado, mudar(janela, destino))) })) };
}

const MAIN = diario('main');
const HEAD = diario('head');
const so = (nome, id, mudanca) => (janela, destino) => (nomeDaJanela(janela) === nome && destino.id === id ? mudanca : {});

test('as janelas são 1920x1080 e 1280x800 e os destinos são as seis linhas e os Ajustes, com o jeito de abrir de cada um', () => {
  assert.deepEqual(JANELAS.map(nomeDaJanela), ['1920x1080', '1280x800']);
  assert.deepEqual(DESTINOS.map(({ id, jeito }) => [id, jeito]), [['criar-video', 'tela cheia'], ['studio', 'janela'], ['camera-falsa', 'janela'], ['ponte', 'janela'], ['controle', 'janela'], ['fazenda', 'tela cheia'], ['ajustes', null]]);
  assert.ok(DESTINOS.every(({ main, head }) => main === main.toUpperCase() && head === head.toUpperCase()));
});

test('o head que abre a mesma tela da main, do mesmo jeito, passa e o resumo diz onde clicou e o que abriu', () => {
  assert.deepEqual(problemasDaComparacao(MAIN, HEAD), []);
  const resumo = resumoDaComparacao(HEAD);
  assert.equal(resumo.length, JANELAS.length * DESTINOS.length);
  assert.match(resumo[0], /^1920x1080 "CRIAR VÍDEO COM IA" clicado com o mouse em 500,600: abriu "← Painel Encenario 01 · Vídeo por IA .*" em tela cheia \(100% da página\)$/);
});

const listasCom = (pr, telasAMais) => EXCECOES.map((excecao) => (excecao.pr === pr ? { ...excecao, telas: { ...excecao.telas, ...telasAMais } } : excecao));

const DESVIOS = {
  'o head sem o botão visível': [MAIN, diario('head', so('1280x800', 'studio', { clicado: null })), /^1280x800 studio: head: nenhum botão "ENCENARIO STUDIO" visível$/],
  'o clique do head que não abre nada': [MAIN, diario('head', so('1920x1080', 'ponte', { cobertura: 0 })), /^1920x1080 ponte: head: o clique do mouse não abriu nada/],
  'a linha de janela que abre em tela cheia': [diario('main', so('1920x1080', 'controle', { cobertura: 1 })), diario('head', so('1920x1080', 'controle', { cobertura: 1 })), /^1920x1080 controle: abriu em tela cheia e devia abrir em janela$/],
  'a linha de tela cheia que abre em janela': [MAIN, diario('head', so('1280x800', 'fazenda', { cobertura: 0.5 })), /^1280x800 fazenda: abriu em janela e devia abrir em tela cheia$/],
  'a cobertura diferente da main': [MAIN, diario('head', so('1280x800', 'camera-falsa', { cobertura: 0.6 })), /^1280x800 camera-falsa: cobre 60% da página e o botão da main cobre 40%$/],
  'outra tela no lugar da de hoje': [MAIN, diario('head', so('1920x1080', 'camera-falsa', { destino: 'Voltar PONTE DE CÂMERA AO VIVO' })), /^1920x1080 camera-falsa: abriu "Voltar PONTE DE CÂMERA AO VIVO" e o botão da main abre "Voltar FALSIFICADOR DE VÍDEO MÓVEL"$/],
  'uma quarta tela diferente da main, fora das duas listas, mesmo com o texto novo do Controle do Celular': [MAIN, diario('head', so('1920x1080', 'ponte', { destino: TEXTO_NOVO_DO_DESTINO.controle })), /^1920x1080 ponte: abriu "← Painel Encenario Controle do Celular Plataforma iPhone" e o botão da main abre "Voltar PONTE DE CÂMERA AO VIVO"$/],
  'uma tela fora das duas listas com a cobertura da moldura nova do Controle do Celular': [MAIN, diario('head', so('1280x800', 'ponte', { cobertura: COBERTURA_DA_MOLDURA_NOVA })), /^1280x800 ponte: cobre 70% da página e o botão da main cobre 40%$/],
  'o Controle do Celular com o texto da main e sem o que o roteiro 562 promete': [MAIN, diario('head', so('1920x1080', 'controle', { destino: TEXTO_DO_DESTINO.controle, novidades: { botoes: {}, textos: {} } })), /^1920x1080 controle: o que a #573 promete \(roteiro 562\) não apareceu: falta o botão "← Painel"$/],
  'o Controle do Celular sem a aba Sequestro de Câmera': [MAIN, diario('head', so('1280x800', 'controle', { novidades: { botoes: { ...tudoAchado(TELAS_QUE_A_573_MUDA.controle.botoes), 'Sequestro de Câmera': false }, textos: tudoAchado(TELAS_QUE_A_573_MUDA.controle.textos) } })), /^1280x800 controle: o que a #573 promete \(roteiro 562\) não apareceu: falta o botão "Sequestro de Câmera"$/],
  'o Controle do Celular sem o texto Plataforma': [MAIN, diario('head', so('1920x1080', 'controle', { novidades: { botoes: tudoAchado(TELAS_QUE_A_573_MUDA.controle.botoes), textos: { Encenario: true, 'Controle do Celular': true, Plataforma: false } } })), /^1920x1080 controle: o que a #573 promete \(roteiro 562\) não apareceu: falta o texto "Plataforma"$/],
  'o Controle do Celular sem a medida do que o roteiro 562 promete': [MAIN, diario('head', so('1280x800', 'controle', { novidades: undefined })), /^1280x800 controle: o conteúdo novo da #573 \(roteiro 562\) não foi medido$/],
  'o Controle do Celular sem o botão visível': [MAIN, diario('head', so('1920x1080', 'controle', { clicado: null })), /^1920x1080 controle: head: nenhum botão "CONTROLE DO CELULAR" visível$/],
  'o Controle do Celular em tela cheia, mesmo com a moldura nova': [MAIN, diario('head', so('1280x800', 'controle', { cobertura: 1 })), /^1280x800 controle: abriu em tela cheia e devia abrir em janela$/],
  'uma tela fora das listas com o texto novo do Criar vídeo': [MAIN, diario('head', so('1920x1080', 'studio', { destino: TEXTO_NOVO_DO_DESTINO['criar-video'] })), /^1920x1080 studio: abriu "← Painel Encenario 01 · Vídeo por IA Criar vídeo com IA Suíte e Es" e o botão da main abre "Voltar Nova Pro CoreATIVO"$/],
  'o Criar vídeo com o texto da main e sem o que o roteiro 560 promete': [MAIN, diario('head', so('1920x1080', 'criar-video', { destino: TEXTO_DO_DESTINO['criar-video'], novidades: { botoes: {}, textos: {} } })), /^1920x1080 criar-video: o que a #575 promete \(roteiro 560\) não apareceu: falta o botão "← Painel"$/],
  'o Criar vídeo sem uma das quatro abas': [MAIN, diario('head', so('1280x800', 'criar-video', { novidades: { botoes: { ...tudoAchado(TELAS_QUE_A_575_MUDA['criar-video'].botoes), 'Mesclador de Vídeos': false }, textos: tudoAchado(TELAS_QUE_A_575_MUDA['criar-video'].textos) } })), /^1280x800 criar-video: o que a #575 promete \(roteiro 560\) não apareceu: falta o botão "Mesclador de Vídeos"$/],
  'o Criar vídeo sem a pílula Arquivos exportados': [MAIN, diario('head', so('1920x1080', 'criar-video', { novidades: { botoes: { ...tudoAchado(TELAS_QUE_A_575_MUDA['criar-video'].botoes), 'Arquivos exportados': false }, textos: tudoAchado(TELAS_QUE_A_575_MUDA['criar-video'].textos) } })), /^1920x1080 criar-video: o que a #575 promete \(roteiro 560\) não apareceu: falta o botão "Arquivos exportados"$/],
  'o Criar vídeo sem o texto 01 · Vídeo por IA': [MAIN, diario('head', so('1280x800', 'criar-video', { novidades: { botoes: tudoAchado(TELAS_QUE_A_575_MUDA['criar-video'].botoes), textos: { ...tudoAchado(TELAS_QUE_A_575_MUDA['criar-video'].textos), '01 · Vídeo por IA': false } } })), /^1280x800 criar-video: o que a #575 promete \(roteiro 560\) não apareceu: falta o texto "01 · Vídeo por IA"$/],
  'o Criar vídeo sem a medida do que o roteiro 560 promete': [MAIN, diario('head', so('1920x1080', 'criar-video', { novidades: undefined })), /^1920x1080 criar-video: o conteúdo novo da #575 \(roteiro 560\) não foi medido$/],
  'o Criar vídeo que abre em janela': [MAIN, diario('head', so('1920x1080', 'criar-video', { cobertura: 0.5 })), /^1920x1080 criar-video: abriu em janela e devia abrir em tela cheia$/],
  'o Criar vídeo sem o botão visível': [MAIN, diario('head', so('1280x800', 'criar-video', { clicado: null })), /^1280x800 criar-video: head: nenhum botão "CRIAR VÍDEO COM IA" visível$/],
  'uma lista da #575 com uma tela a mais': [MAIN, HEAD, /^lista de exceção: a lista da #575 nomeia "studio", que só pode ser criar-video$/, listasCom(575, { studio: { botoes: [], textos: [] } })],
  'a tela do Criar vídeo também na lista da #573': [MAIN, HEAD, /^lista de exceção: a tela "criar-video" está em duas listas de exceção$/, listasCom(573, { 'criar-video': TELAS_QUE_A_575_MUDA['criar-video'] })],
  'uma lista da #573 com uma tela a mais': [MAIN, HEAD, /^lista de exceção: a lista da #573 nomeia "studio", que só pode ser controle$/, listasCom(573, { studio: { botoes: [], textos: [] } })],
  'uma lista da #576 com uma tela a mais': [MAIN, HEAD, /^lista de exceção: a lista da #576 nomeia "ponte", que só pode ser fazenda e ajustes$/, listasCom(576, { ponte: { botoes: [], textos: [] } })],
  'a mesma tela nas duas listas': [MAIN, HEAD, /^lista de exceção: a tela "fazenda" está em duas listas de exceção$/, listasCom(573, { fazenda: TELAS_QUE_A_576_MUDA.fazenda })],
  'uma terceira tela diferente da main, fora da exceção da #576, mesmo com o texto novo da Fazenda': [MAIN, diario('head', so('1280x800', 'camera-falsa', { destino: TEXTO_NOVO_DO_DESTINO.fazenda })), /^1280x800 camera-falsa: abriu "← Painel Encenario Cópia de segurança Restaurar Fazenda de N" e o botão da main abre "Voltar FALSIFICADOR DE VÍDEO MÓVEL"$/],
  'a Fazenda com o texto da main e sem o conteúdo novo': [MAIN, diario('head', so('1920x1080', 'fazenda', { destino: TEXTO_DO_DESTINO.fazenda, novidades: { botoes: {}, textos: {} } })), /^1920x1080 fazenda: o que a #576 promete \(roteiro 563\) não apareceu: falta o botão "← Painel"$/],
  'os Ajustes sem o botão Sair novo': [MAIN, diario('head', so('1280x800', 'ajustes', { novidades: { botoes: { '← Painel': true, Sair: false }, textos: tudoAchado(TELAS_QUE_A_576_MUDA.ajustes.textos) } })), /^1280x800 ajustes: o que a #576 promete \(roteiro 563\) não apareceu: falta o botão "Sair"$/],
  'a Fazenda sem o texto novo': [MAIN, diario('head', so('1280x800', 'fazenda', { novidades: { botoes: tudoAchado(TELAS_QUE_A_576_MUDA.fazenda.botoes), textos: { 'Destino e ação': true } } })), /^1280x800 fazenda: o que a #576 promete \(roteiro 563\) não apareceu: falta o texto "Ritmo"$/],
  'a Fazenda sem a medida do conteúdo novo': [MAIN, diario('head', so('1920x1080', 'fazenda', { novidades: undefined })), /^1920x1080 fazenda: o conteúdo novo da #576 \(roteiro 563\) não foi medido$/],
  'os Ajustes que não cobrem a página como na main': [MAIN, diario('head', so('1280x800', 'ajustes', { cobertura: 0.5 })), /^1280x800 ajustes: cobre 50% da página e o botão da main cobre 100%$/],
  'o erro de código no console': [MAIN, diario('head', so('1920x1080', 'criar-video', { erros: ['TypeError: x is not a function'] })), /^1920x1080 criar-video: head: erro de código no console/],
  'a main sem o botão de hoje': [diario('main', so('1920x1080', 'ajustes', { clicado: null })), HEAD, /^1920x1080 ajustes: main: nenhum botão "AJUSTES" visível$/],
  'o destino sem medida': [MAIN, { lado: 'head', janelas: [] }, /^1920x1080 criar-video: head: não foi medido$/],
};

for (const [caso, [main, head, mensagem, listas]] of Object.entries(DESVIOS)) {
  test(`a conferência reprova ${caso}`, () => {
    const problemas = problemasDaComparacao(main, head, listas);
    assert.ok(problemas.some((problema) => mensagem.test(problema)), JSON.stringify(problemas));
  });
}

test('as exceções nomeiam só a Fazenda e os Ajustes (#576), com botões que o roteiro 563 confere, só o Controle do Celular (#573), com o que o roteiro 562 confere, e só o Criar vídeo (#575), com o que o roteiro 560 confere, cada uma com ao menos um texto novo', () => {
  assert.equal(PR_QUE_MUDA_TELAS, 576);
  assert.equal(PR_QUE_MUDA_A_MOLDURA, 573);
  assert.equal(PR_QUE_MUDA_O_CRIAR_VIDEO, 575);
  assert.deepEqual(Object.keys(TELAS_QUE_A_576_MUDA), ['fazenda', 'ajustes']);
  assert.deepEqual(Object.keys(TELAS_QUE_A_573_MUDA), ['controle']);
  assert.deepEqual(Object.keys(TELAS_QUE_A_575_MUDA), ['criar-video']);
  assert.deepEqual(EXCECOES.map(({ pr, roteiro, permitidas }) => [pr, roteiro, permitidas]), [[576, 563, ['fazenda', 'ajustes']], [573, 562, ['controle']], [575, 560, ['criar-video']]]);
  assert.deepEqual(EXCECOES.map(({ coberturaDaMain }) => coberturaDaMain), [true, false, true]);
  const botoesDoRoteiro = (abas) => abas.flatMap((aba) => aba.botoes);
  assert.ok(TELAS_QUE_A_576_MUDA.fazenda.botoes.every((marca) => botoesDoRoteiro(ABAS_DA_FAZENDA).includes(marca)));
  assert.ok(TELAS_QUE_A_576_MUDA.ajustes.botoes.every((marca) => botoesDoRoteiro(ABAS_DOS_AJUSTES).includes(marca)));
  assert.ok(TELAS_QUE_A_576_MUDA.fazenda.textos.length && TELAS_QUE_A_576_MUDA.ajustes.textos.length && TELAS_QUE_A_573_MUDA.controle.textos.length && TELAS_QUE_A_575_MUDA['criar-video'].textos.length);
  assert.deepEqual(TELAS_QUE_A_573_MUDA.controle.botoes, ['← Painel', ...ABAS]);
  assert.ok(Object.keys(promessaDaTela('controle')).length && !promessaDaTela('ponte') && !promessaDaTela('studio'));
  assert.deepEqual(problemasDaComparacao(MAIN, HEAD, EXCECOES), []);
});

test('a Fazenda, os Ajustes e o Criar vídeo com o texto novo e o conteúdo novo, e o Controle do Celular com a moldura nova, passam mesmo com o texto e a cobertura diferentes dos da main, e as outras três telas seguem iguais à main', () => {
  const head = diario('head');
  for (const janela of head.janelas) {
    const destino = (id) => janela.destinos.find((medida) => medida.id === id);
    assert.notEqual(destino('fazenda').destino, TEXTO_DO_DESTINO.fazenda);
    assert.notEqual(destino('ajustes').destino, TEXTO_DO_DESTINO.ajustes);
    assert.notEqual(destino('controle').destino, TEXTO_DO_DESTINO.controle);
    assert.notEqual(destino('criar-video').destino, TEXTO_DO_DESTINO['criar-video']);
    assert.equal(destino('criar-video').cobertura, COBERTURA['tela cheia']);
    assert.notEqual(destino('controle').cobertura, COBERTURA.janela);
  }
  assert.deepEqual(problemasDaComparacao(MAIN, head), []);
});

test('o Controle do Celular com a cobertura nova e sem nada do que o roteiro 562 promete reprova uma vez por promessa', () => {
  const sem = diario('head', so('1920x1080', 'controle', { ...CONTROLE_SEM_O_PROMETIDO, novidades: { botoes: {}, textos: {} } }));
  const problemas = problemasDaComparacao(MAIN, sem);
  assert.equal(problemas.length, TELAS_QUE_A_573_MUDA.controle.botoes.length + TELAS_QUE_A_573_MUDA.controle.textos.length);
  assert.ok(problemas.every((problema) => /^1920x1080 controle: o que a #573 promete \(roteiro 562\) não apareceu: falta /.test(problema)));
});

test('o erro do mermaid, que já existe sem o painel, não reprova', () => {
  const head = diario('head', so('1920x1080', 'studio', { erros: ['Uncaught ReferenceError: mermaid is not defined'] }));
  assert.deepEqual(problemasDaComparacao(MAIN, head), []);
});
