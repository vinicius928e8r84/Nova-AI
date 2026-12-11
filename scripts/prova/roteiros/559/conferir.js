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

function problemasDoConteudoNovo(head, tela) {
  if (!head.novidades) return [`o conteúdo novo da #${PR_QUE_MUDA_TELAS} (roteiro 563) não foi medido`];
  const faltas = [...faltaNaTela(head.novidades.botoes, tela.botoes, 'o botão'), ...faltaNaTela(head.novidades.textos, tela.textos, 'o texto')];
  return faltas.map((falta) => `o que a #${PR_QUE_MUDA_TELAS} promete (roteiro 563) não apareceu: ${falta}`);
}

function problemasDoTexto(main, head, destino) {
  if (TELAS_QUE_A_576_MUDA[destino.id]) return problemasDoConteudoNovo(head, TELAS_QUE_A_576_MUDA[destino.id]);
  return head.destino === main.destino ? [] : [`abriu "${head.destino}" e o botão da main abre "${main.destino}"`];
}

function problemasDoJeito(main, head, destino) {
  const problemas = [];
  if (destino.jeito && jeitoMedido(head.cobertura) !== destino.jeito) problemas.push(`abriu em ${jeitoMedido(head.cobertura)} e devia abrir em ${destino.jeito}`);
  if (Math.abs(head.cobertura - main.cobertura) > FOLGA_DA_COBERTURA) problemas.push(`cobre ${porcento(head.cobertura)} da página e o botão da main cobre ${porcento(main.cobertura)}`);
  return [...problemas, ...problemasDoTexto(main, head, destino)];
}

function problemasDoDestino(main, head, destino) {
  const daMain = problemasDoClique(main, { head: destino.main });
  const doHead = problemasDoClique(head, destino);
  const comparacao = daMain.length + doHead.length ? [] : problemasDoJeito(main, head, destino);
  return [...daMain.map((problema) => `main: ${problema}`), ...doHead.map((problema) => `head: ${problema}`), ...comparacao];
}

function problemasDaComparacao(main, head) {
  return JANELAS.flatMap((janela) => DESTINOS.flatMap((destino) => {
    const problemas = problemasDoDestino(medidaDe(main, janela, destino), medidaDe(head, janela, destino), destino);
    return problemas.map((problema) => `${nomeDaJanela(janela)} ${destino.id}: ${problema}`);
  }));
}

function linhaDoDestino(janela, destino, head) {
  if (!head || !head.clicado) return `${nomeDaJanela(janela)} ${destino.id}: sem medida do head`;
  const { x, y } = head.clicado;
  return `${nomeDaJanela(janela)} "${destino.head}" clicado com o mouse em ${x},${y}: abriu "${head.destino}" em ${jeitoMedido(head.cobertura)} (${porcento(head.cobertura)} da página)`;
}

function resumoDaComparacao(head) {
  return JANELAS.flatMap((janela) => DESTINOS.map((destino) => linhaDoDestino(janela, destino, medidaDe(head, janela, destino))));
}

module.exports = { JANELAS, DESTINOS, PR_QUE_MUDA_TELAS, TELAS_QUE_A_576_MUDA, nomeDaJanela, problemasDaComparacao, resumoDaComparacao };
