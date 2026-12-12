'use strict';

const JANELAS = [
  { largura: 1920, altura: 1080 },
  { largura: 1280, altura: 800 },
];
const DESTINOS = [
  { id: 'criar-video', jeito: 'tela cheia', main: 'UPLOAD DE VÍDEO POR IA', head: 'CRIAR VÍDEO COM IA' },
  { id: 'studio', jeito: 'janela', main: 'NOVA STUDIO', head: 'ENCENARIO STUDIO' },
  { id: 'camera-falsa', jeito: 'janela', main: 'CÂMERA FALSA', head: 'CÂMERA FALSA' },
  { id: 'ponte', jeito: 'janela', main: 'PONTE DE CÂMERA AO VIVO', head: 'PONTE DE CÂMERA AO VIVO' },
  { id: 'controle', jeito: 'janela', main: 'CONTROLE DO CELULAR', head: 'CONTROLE DO CELULAR' },
  { id: 'fazenda', jeito: 'tela cheia', main: 'FAZENDA DE NAVEGADORES', head: 'FAZENDA DE NAVEGADORES' },
  { id: 'ajustes', jeito: null, main: 'AJUSTES', head: 'AJUSTES' },
];
const PR_QUE_MUDA_TELAS = 576;
const TELAS_QUE_A_576_MUDA = {
  fazenda: { botoes: ['← Painel', 'Cópia de segurança', 'Restaurar', 'Iniciar fazenda'], textos: ['Destino e ação', 'Ritmo', 'Resumo da Fila'] },
  ajustes: { botoes: ['← Painel', 'Sair'], textos: ['Central de Controle'] },
};
const PR_QUE_MUDA_A_MOLDURA = 573;
const TELAS_QUE_A_573_MUDA = {
  controle: {
    botoes: ['← Painel', 'Dispositivos', 'Controles', 'Aplicativos', 'Navegador', 'Identidade simulada', 'Sequestro de Câmera'],
    textos: ['Encenario', 'Controle do Celular', 'Plataforma'],
  },
};
const PR_QUE_MUDA_O_CRIAR_VIDEO = 575;
const TELAS_QUE_A_575_MUDA = {
  'criar-video': {
    botoes: ['← Painel', 'Criador de IA', 'Foto ➔ Vídeo', 'Recortador Seguro', 'Mesclador de Vídeos', 'Arquivos exportados'],
    textos: ['Encenario', '01 · Vídeo por IA', 'Criar vídeo com IA', 'Suíte e Estúdio de Vídeo'],
  },
};
const EXCECOES = [
  { pr: PR_QUE_MUDA_TELAS, roteiro: 563, telas: TELAS_QUE_A_576_MUDA, permitidas: ['fazenda', 'ajustes'], coberturaDaMain: true },
  { pr: PR_QUE_MUDA_A_MOLDURA, roteiro: 562, telas: TELAS_QUE_A_573_MUDA, permitidas: ['controle'], coberturaDaMain: false },
  { pr: PR_QUE_MUDA_O_CRIAR_VIDEO, roteiro: 560, telas: TELAS_QUE_A_575_MUDA, permitidas: ['criar-video'], coberturaDaMain: true },
];
const COBERTURA_DA_TELA_CHEIA = 1;
const FOLGA_DA_COBERTURA = 0.02;
const ERRO_DE_CODIGO = /No handler registered|is not a function|Cannot read prop|is not defined/;
const ERRO_QUE_JA_EXISTE = /mermaid is not defined/;

const nomeDaJanela = ({ largura, altura }) => `${largura}x${altura}`;
const porcento = (fracao) => `${Math.round(fracao * 100)}%`;
const jeitoMedido = (cobertura) => (cobertura >= COBERTURA_DA_TELA_CHEIA ? 'tela cheia' : 'janela');

function medidaDe(diario, janela, destino) {
  const daJanela = (diario.janelas || []).find((medida) => nomeDaJanela(medida) === nomeDaJanela(janela));
  return daJanela ? daJanela.destinos.find((medida) => medida.id === destino.id) : undefined;
}

function errosDeCodigo(medida) {
  const deCodigo = (medida.erros || []).filter((erro) => ERRO_DE_CODIGO.test(erro));
  return deCodigo.filter((erro) => !ERRO_QUE_JA_EXISTE.test(erro));
}

function problemasDoClique(medida, destino) {
  if (!medida) return ['não foi medido'];
  if (!medida.clicado) return [`nenhum botão "${destino.head}" visível`];
  const problemas = medida.cobertura > 0 ? [] : ['o clique do mouse não abriu nada por cima do painel'];
  const erros = errosDeCodigo(medida);
  return erros.length ? [...problemas, `erro de código no console: ${JSON.stringify(erros)}`] : problemas;
}

const faltaNaTela = (achados, esperados, tipo) => esperados.filter((marca) => !(achados && achados[marca] === true)).map((marca) => `falta ${tipo} "${marca}"`);

const excecaoDaTela = (id, excecoes) => excecoes.find((excecao) => id in excecao.telas);
const promessaDaTela = (id, excecoes = EXCECOES) => {
  const excecao = excecaoDaTela(id, excecoes);
  return excecao ? excecao.telas[id] : undefined;
};

function problemasDoConteudoNovo(head, tela, { pr, roteiro }) {
  if (!head.novidades) return [`o conteúdo novo da #${pr} (roteiro ${roteiro}) não foi medido`];
  const faltas = [...faltaNaTela(head.novidades.botoes, tela.botoes, 'o botão'), ...faltaNaTela(head.novidades.textos, tela.textos, 'o texto')];
  return faltas.map((falta) => `o que a #${pr} promete (roteiro ${roteiro}) não apareceu: ${falta}`);
}

function problemasDoTexto(main, head, destino, excecoes) {
  const excecao = excecaoDaTela(destino.id, excecoes);
  if (excecao) return problemasDoConteudoNovo(head, excecao.telas[destino.id], excecao);
  return head.destino === main.destino ? [] : [`abriu "${head.destino}" e o botão da main abre "${main.destino}"`];
}

function problemasDoJeito(main, head, destino, excecoes) {
  const excecao = excecaoDaTela(destino.id, excecoes);
  const problemas = [];
  if (destino.jeito && jeitoMedido(head.cobertura) !== destino.jeito) problemas.push(`abriu em ${jeitoMedido(head.cobertura)} e devia abrir em ${destino.jeito}`);
  const coberturaLivre = excecao && !excecao.coberturaDaMain;
  if (!coberturaLivre && Math.abs(head.cobertura - main.cobertura) > FOLGA_DA_COBERTURA) problemas.push(`cobre ${porcento(head.cobertura)} da página e o botão da main cobre ${porcento(main.cobertura)}`);
  return [...problemas, ...problemasDoTexto(main, head, destino, excecoes)];
}

function problemasDoDestino(main, head, destino, excecoes) {
  const daMain = problemasDoClique(main, { head: destino.main });
  const doHead = problemasDoClique(head, destino);
  const comparacao = daMain.length + doHead.length ? [] : problemasDoJeito(main, head, destino, excecoes);
  return [...daMain.map((problema) => `main: ${problema}`), ...doHead.map((problema) => `head: ${problema}`), ...comparacao];
}

function problemasDasListas(excecoes) {
  const nomes = excecoes.flatMap((excecao) => Object.keys(excecao.telas));
  const repetidas = nomes.filter((nome, indice) => nomes.indexOf(nome) !== indice);
  const demais = excecoes.flatMap((excecao) => Object.keys(excecao.telas).filter((nome) => !excecao.permitidas.includes(nome)).map((nome) => `a lista da #${excecao.pr} nomeia "${nome}", que só pode ser ${excecao.permitidas.join(' e ')}`));
  return [...demais, ...repetidas.map((nome) => `a tela "${nome}" está em duas listas de exceção`)];
}

function problemasDaComparacao(main, head, excecoes = EXCECOES) {
  const dasListas = problemasDasListas(excecoes).map((problema) => `lista de exceção: ${problema}`);
  const dasTelas = JANELAS.flatMap((janela) => DESTINOS.flatMap((destino) => {
    const problemas = problemasDoDestino(medidaDe(main, janela, destino), medidaDe(head, janela, destino), destino, excecoes);
    return problemas.map((problema) => `${nomeDaJanela(janela)} ${destino.id}: ${problema}`);
  }));
  return [...dasListas, ...dasTelas];
}

function linhaDoDestino(janela, destino, head) {
  if (!head || !head.clicado) return `${nomeDaJanela(janela)} ${destino.id}: sem medida do head`;
  const { x, y } = head.clicado;
  return `${nomeDaJanela(janela)} "${destino.head}" clicado com o mouse em ${x},${y}: abriu "${head.destino}" em ${jeitoMedido(head.cobertura)} (${porcento(head.cobertura)} da página)`;
}

function resumoDaComparacao(head) {
  return JANELAS.flatMap((janela) => DESTINOS.map((destino) => linhaDoDestino(janela, destino, medidaDe(head, janela, destino))));
}

module.exports = { JANELAS, DESTINOS, PR_QUE_MUDA_TELAS, TELAS_QUE_A_576_MUDA, PR_QUE_MUDA_A_MOLDURA, TELAS_QUE_A_573_MUDA, PR_QUE_MUDA_O_CRIAR_VIDEO, TELAS_QUE_A_575_MUDA, EXCECOES, promessaDaTela, nomeDaJanela, problemasDaComparacao, resumoDaComparacao };
