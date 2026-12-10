'use strict';

const ANTES = require('./antes.json');

const TAMANHOS_EXIGIDOS = ['1920x1080', '1280x800'];
const FUNDO_DO_ENCENARIO = 'rgb(11, 11, 13)';
const COR_DA_BRASA = '#ff6a3d';
const CONTADORES = ['ARQUIVOS EXPORTADOS', 'CLIPES YT CRIADOS', 'FAIXAS DE ÁUDIO MIXADAS'];
const ARQUIVO_ESCONDIDO = 'campo de arquivo escondido';
const limpa = (texto) => String(texto || '').replace(/[→\s]+/g, ' ').trim();
const chave = ({ nome, desligado }) => `${nome}\u0000${desligado}`;
const semOsDe = (lista, outra) => {
  const chaves = new Set(outra.map(chave));
  return lista.filter((controle) => !chaves.has(chave(controle)));
};
const nomes = (lista) => lista.map(({ nome }) => nome).join('\n');

const se = (falhou, problema) => (falhou ? [problema] : []);

function abaClicada(medida) {
  return se(!medida.clicou, `não achei a aba ${medida.aba}`);
}

function abaMarcada(medida) {
  const marcada = limpa(medida.abaMarcada);
  return se(marcada !== medida.aba, `depois do clique a aba marcada é "${marcada}"`);
}

function controlesQueSumiram(medida, antes) {
  return semOsDe(antes.controles, medida.controles).map(({ nome, desligado }) => `sumiu ou mudou de estado o ${nome}${desligado ? ' (desligado)' : ''}`);
}

function controlesNovos(medida, antes) {
  return semOsDe(medida.controles, antes.controles).map(({ nome }) => `apareceu ${nome}, que não existia antes`);
}

function ordemDosControles(medida, antes) {
  return se(mesmosControlesForaDeOrdem(medida, antes), 'os controles mudaram de ordem');
}

function controlesCobertos(medida) {
  return medida.controles.filter(estaCoberto).map(({ nome, coberto }) => `o ${nome} está coberto por ${coberto}`);
}

function botoesMudos(medida, antes) {
  return naoResponderam(medida, antes).map((nome) => `o ${nome} não respondeu ao clique`);
}

function camposQueEsqueceram(medida) {
  return medida.guardados.filter(({ guardou }) => !guardou).map(({ campo }) => `o campo ${campo} não guardou o que foi escrito`);
}

const CONFERENCIAS_DA_ABA = [abaClicada, abaMarcada, controlesQueSumiram, controlesNovos, ordemDosControles, controlesCobertos, botoesMudos, camposQueEsqueceram];

function mesmosControlesForaDeOrdem(medida, antes) {
  const mesmos = semOsDe(antes.controles, medida.controles).length + semOsDe(medida.controles, antes.controles).length === 0;
  return mesmos && nomes(medida.controles) !== nomes(antes.controles);
}

function estaCoberto({ coberto }) {
  return Boolean(coberto) && coberto !== ARQUIVO_ESCONDIDO;
}

function naoResponderam(medida, antes) {
  const responderam = new Set(medida.respostas.filter(({ respondeu }) => respondeu).map(({ nome }) => nome));
  return antes.respondem.filter((nome) => !responderam.has(nome));
}

function problemasDaAba(rotulo, medida) {
  const antes = ANTES[medida.aba];
  if (!antes) return [`${rotulo}: a aba ${medida.aba} não existia antes`];
  return CONFERENCIAS_DA_ABA.flatMap((conferir) => conferir(medida, antes)).map((problema) => `${rotulo}: ${problema}`);
}

const DEFEITOS_DO_MAIS = [
  ['fechadoNoInicio', 'já começa aberto'],
  ['abriuNumClique', 'não abriu com um clique'],
  ['fechou', 'não fechou com o segundo clique'],
  ['guardou', 'perdeu o valor ao fechar e abrir'],
];

function problemasDoMais(nome, mais) {
  if (!mais || !mais.existe) return [`não achei ${nome}`];
  return DEFEITOS_DO_MAIS.filter(([campo]) => !mais[campo]).map(([, defeito]) => `${nome} ${defeito}`);
}

function voltouAoPainel(tela) {
  return Boolean(tela) && !tela.aberta && tela.painel;
}

function telaCheia({ aberta }) {
  return se(!aberta.cheia, 'a tela não ocupa a janela inteira');
}

function fundoDoEncenario({ aberta }) {
  return se(aberta.fundo !== FUNDO_DO_ENCENARIO, `o fundo é ${aberta.fundo}, não o do encenario.css (${FUNDO_DO_ENCENARIO})`);
}

function corDaBrasa({ aberta }) {
  return se(aberta.cor !== COR_DA_BRASA, `a cor do palco é "${aberta.cor}", não a brasa (${COR_DA_BRASA})`);
}

function abasPercorridas({ abas }) {
  const faltam = Object.keys(ANTES).filter((aba) => !abas.some((medida) => medida.aba === aba));
  return se(faltam.length > 0, `o roteiro não passou por ${faltam.join(', ')}`);
}

function ajusteFinoDaVoz({ ajusteFino }) {
  return problemasDoMais('o Ajuste fino da voz', ajusteFino);
}

function chaveKlingNoMais({ chaveKling }) {
  return problemasDoMais('a chave Kling', chaveKling);
}

function contadoresNosExportados({ exportados }) {
  return problemasDosExportados(exportados || {});
}

function voltaPelaPilula({ volta = {} }) {
  const voltou = Boolean(volta.pelaPilula) && voltouAoPainel(volta.depoisDaPilula);
  return se(!voltou, '"← Painel" não voltou ao painel');
}

function voltaPeloEsc({ volta = {} }) {
  return se(!voltouAoPainel(volta.depoisDoEsc), 'Esc não voltou ao painel');
}

const CONFERENCIAS_DA_TELA = [telaCheia, fundoDoEncenario, corDaBrasa, abasPercorridas, ajusteFinoDaVoz, chaveKlingNoMais, contadoresNosExportados, voltaPelaPilula, voltaPeloEsc];

function problemasDosExportados(exportados) {
  const problemas = [];
  if (!exportados.visivel) problemas.push('Arquivos exportados não abriu');
  else if (exportados.dados.map(([nome]) => nome).join('|') !== CONTADORES.join('|')) problemas.push(`os contadores em Arquivos exportados são ${JSON.stringify(exportados.dados)}`);
  if (exportados.noTopoDaTela) problemas.push('os contadores ainda estão no topo da tela');
  return problemas;
}

function problemasDoTamanho(medida) {
  const rotulo = `${medida.largura}×${medida.altura}`;
  const naJanela = medida.janela.join('x') === `${medida.largura}x${medida.altura}`;
  const problemas = naJanela ? [] : [`${rotulo}: a página abriu em ${medida.janela.join('×')}`];
  if (!medida.aberta.aberta) return [...problemas, `${rotulo}: o Criar vídeo com IA não abriu`];
  const daTela = CONFERENCIAS_DA_TELA.flatMap((conferir) => conferir(medida)).map((problema) => `${rotulo}: ${problema}`);
  const dasAbas = medida.abas.flatMap((aba) => problemasDaAba(rotulo, aba));
  return [...problemas, ...daTela.slice(0, 4), ...dasAbas, ...daTela.slice(4)];
}

function problemasDoDiario(diario) {
  if (diario.falha) return [`o condutor parou: ${diario.falha}`];
  const medidos = diario.tamanhos.map(({ largura, altura }) => `${largura}x${altura}`);
  const faltam = TAMANHOS_EXIGIDOS.filter((tamanho) => !medidos.includes(tamanho)).map((tamanho) => `não houve rodada em ${tamanho}`);
  return [...faltam, ...diario.tamanhos.flatMap(problemasDoTamanho)];
}

function resumoDaAba({ aba, controles, respostas }) {
  return `${aba} (${controles.length} controles, ${respostas.filter(({ respondeu }) => respondeu).length} responderam ao clique)`;
}

function resumoDoDiario(diario) {
  return diario.tamanhos.map((medida) => `${medida.largura}×${medida.altura}: tela cheia na brasa; ${medida.abas.map(resumoDaAba).join('; ')}; Ajuste fino da voz e chave Kling abrem num clique e guardam o valor; contadores em Arquivos exportados; "← Painel" e Esc voltam ao painel`);
}

module.exports = { TAMANHOS_EXIGIDOS, problemasDoDiario, resumoDoDiario };
