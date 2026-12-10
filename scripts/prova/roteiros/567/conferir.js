'use strict';

const LARGURA_DO_MD = 768;
const JANELAS = [
  { largura: 1400, altura: 900 },
  { largura: 1080, altura: 800 },
  { largura: 768, altura: 800 },
  { largura: 767, altura: 800 },
];
const ERRO_DE_CODIGO = /No handler registered|is not a function|Cannot read prop|is not defined/;

const nomeDaJanela = ({ largura, altura }) => `${largura}x${altura}`;
const ehLarga = ({ largura }) => largura >= LARGURA_DO_MD;
const visiveis = (medida) => medida.botoes.filter((botao) => botao.visivel);
const doBotaoDaColuna = (botao) => botao.texto.toUpperCase() === 'AJUSTES';
const doBotaoDaBarra = (botao) => botao.titulo === 'Ajustes';
const BOTAO_DA_COLUNA = { nome: 'o AJUSTES da coluna de status', confere: doBotaoDaColuna };
const BOTAO_DA_BARRA = { nome: 'o ícone de Ajustes da barra de cima', confere: doBotaoDaBarra };
const botaoEsperado = (medida) => (ehLarga(medida) ? BOTAO_DA_COLUNA : BOTAO_DA_BARRA);

function medidaDe(diario, janela) {
  return (diario.janelas || []).find((medida) => nomeDaJanela(medida) === nomeDaJanela(janela));
}

function problemasDaPagina(medida) {
  const [largura, altura] = medida.pagina;
  return largura === medida.largura && altura === medida.altura ? [] : [`a página ficou com ${largura}x${altura}`];
}

function problemasDoClique(medida) {
  const esperado = botaoEsperado(medida);
  const achados = visiveis(medida);
  if (achados.length !== 1) return [`esperava 1 botão de Ajustes visível e achei ${achados.length}`];
  if (!esperado.confere(achados[0])) return [`o botão visível não é ${esperado.nome}: ${JSON.stringify(achados[0])}`];
  const problemas = medida.abriuOsAjustes ? [] : ['o clique do mouse no centro do botão não abriu os Ajustes'];
  const erros = (medida.erros || []).filter((erro) => ERRO_DE_CODIGO.test(erro));
  return erros.length ? [...problemas, `erro de código no console: ${JSON.stringify(erros)}`] : problemas;
}

function problemasDaMedida(medida) {
  return [...problemasDaPagina(medida), ...problemasDoClique(medida)];
}

function problemasDaMainNaJanela(medida) {
  if (!ehLarga(medida)) return problemasDaMedida(medida);
  const achados = visiveis(medida);
  return achados.length ? [`já mostra ${achados.length} botão de Ajustes visível; a conferência do head não provaria nada`] : [];
}

function problemasPorJanela(diario, lado, conferirAMedida) {
  return JANELAS.flatMap((janela) => {
    const medida = medidaDe(diario, janela);
    const problemas = medida ? conferirAMedida(medida) : ['a janela não foi medida'];
    return problemas.map((problema) => `${lado} ${nomeDaJanela(janela)}: ${problema}`);
  });
}

function problemasDaComparacao(main, head) {
  return [...problemasPorJanela(main, 'main', problemasDaMainNaJanela), ...problemasPorJanela(head, 'head', problemasDaMedida)];
}

function linhaDaMedida(lado, medida) {
  const clicado = medida.clicado;
  if (!clicado) return `${lado} ${nomeDaJanela(medida)} (zoom do app ${medida.zoomDoApp}, medido em ${medida.zoom}): nenhum botão de Ajustes visível (${medida.botoes.length} no DOM, todos escondidos)`;
  const nome = clicado.texto || `title=${clicado.titulo}`;
  const resultado = medida.abriuOsAjustes ? 'abriu os Ajustes' : 'não abriu os Ajustes';
  return `${lado} ${nomeDaJanela(medida)} (zoom do app ${medida.zoomDoApp}, medido em ${medida.zoom}): botão "${nome}" visível em ${clicado.x},${clicado.y} (${clicado.largura}x${clicado.altura}), clicado com o mouse no centro, ${resultado}`;
}

function resumoDaComparacao(main, head) {
  return [main, head].flatMap((diario) => diario.janelas.map((medida) => linhaDaMedida(diario.lado, medida)));
}

module.exports = { JANELAS, ehLarga, nomeDaJanela, problemasDaComparacao, resumoDaComparacao };
