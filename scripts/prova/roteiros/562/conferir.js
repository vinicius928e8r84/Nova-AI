'use strict';

const TAMANHOS = [
  { largura: 1280, altura: 800 },
  { largura: 1920, altura: 1080 },
];
const PLATAFORMAS = ['iPhone', 'Android'];
const ABAS = ['Dispositivos', 'Controles', 'Aplicativos', 'Navegador', 'Identidade simulada', 'Sequestro de Câmera'];
const ABAS_QUE_RESPONDEM = ABAS.filter((aba) => aba !== 'Sequestro de Câmera');
const NOMES_NOVOS = new Map([['VOLTAR', '← PAINEL']]);
const NAO_CLICAR = new Set(['VOLTAR', '← PAINEL', ...ABAS.map((aba) => aba.toLocaleUpperCase('pt-BR'))]);
const ICONES_DA_JANELA = /lucide-(x|minimize-2|maximize-2)(\s|$)/;
const CANAL_DO_CONTROLE = /^(physical-mobile|spoofer|iphone|dialog|shell):/;
const CANAIS_DE_FUNDO = new Set(['physical-mobile:get-status']);
const ANIL = '#8ea2ff';
const FUNDO = 'rgb(11, 11, 13)';
const PREPARO_DO_IPHONE = 'physical_mobile/iphone-hosts.json';

const semContador = (chave) => chave.replace(/\s*\(\d+\)$/, '').replace(/\s+\d+$/, '');
const nomeDeHoje = (chave) => NOMES_NOVOS.get(chave) || chave;
const naoClicar = (chave) => NAO_CLICAR.has(semContador(chave)) || ICONES_DA_JANELA.test(chave);
const contar = (lista) => lista.reduce((conta, chave) => conta.set(chave, (conta.get(chave) || 0) + 1), new Map());

function faltasNaAba(rotulo, antes, depois) {
  const conta = contar(depois.controles.map((controle) => semContador(controle.chave)));
  const problemas = [];
  for (const [chave, vezes] of contar(antes.controles.map((controle) => nomeDeHoje(semContador(controle.chave))))) {
    if ((conta.get(chave) || 0) < vezes) problemas.push(`${rotulo}: falta "${chave}" (antes ${vezes}, depois ${conta.get(chave) || 0})`);
  }
  return problemas;
}

function travadosNaAba(rotulo, antes, depois) {
  const usaveis = new Set(antes.controles.filter((controle) => controle.ligado && controle.clicavel).map((controle) => nomeDeHoje(semContador(controle.chave))));
  const travados = depois.controles.filter((controle) => usaveis.has(semContador(controle.chave)) && !(controle.ligado && controle.clicavel));
  return travados.map((controle) => `${rotulo}: "${controle.chave}" estava ligado e à mão antes e agora está ${controle.ligado ? 'coberto' : 'desligado'}`);
}

function problemasDasAbas(tamanhoAntes, tamanhoDepois) {
  const problemas = [];
  for (const plataforma of PLATAFORMAS) {
    for (const aba of ABAS) {
      const rotulo = `${tamanhoDepois.largura}×${tamanhoDepois.altura} ${plataforma} · ${aba}`;
      const antes = tamanhoAntes.plataformas[plataforma][aba];
      const depois = tamanhoDepois.plataformas[plataforma][aba];
      if (!depois.achou) problemas.push(`${rotulo}: a aba não foi achada`);
      problemas.push(...faltasNaAba(rotulo, antes, depois), ...travadosNaAba(rotulo, antes, depois));
    }
  }
  return problemas;
}

const canaisDoControle = (resposta) => [...new Set(resposta.canais)].filter((canal) => CANAL_DO_CONTROLE.test(canal) && !CANAIS_DE_FUNDO.has(canal)).sort();
const respondeu = (resposta) => resposta.mudou || canaisDoControle(resposta).length > 0;
const assinatura = (resposta) => `${nomeDeHoje(semContador(resposta.nome))} → ${respondeu(resposta) ? canaisDoControle(resposta).join(',') || 'muda a tela' : 'nada'}`;

const mesmoBotao = (antes, depois) => nomeDeHoje(semContador(antes.nome)) === semContador(depois.nome);
const mesmosCanais = (antes, depois) => canaisDoControle(antes).every((canal) => canaisDoControle(depois).includes(canal));
const respondeIgual = (antes, depois) => mesmoBotao(antes, depois) && mesmosCanais(antes, depois);

function problemasDasRespostas(tamanhoAntes, tamanhoDepois) {
  const problemas = [];
  for (const [rotulo, antes] of Object.entries(tamanhoAntes.respostas)) {
    const depois = (tamanhoDepois.respostas[rotulo] || []).filter(respondeu);
    for (const esperado of antes.filter(respondeu)) {
      if (!depois.some((resposta) => respondeIgual(esperado, resposta))) problemas.push(`${rotulo}: antes "${assinatura(esperado)}" e depois não`);
    }
  }
  return problemas;
}

function problemasDaMoldura(tamanho) {
  const rotulo = `${tamanho.largura}×${tamanho.altura}`;
  const problemas = [];
  if (!tamanho.abriu) problemas.push(`${rotulo}: o botão do painel não abriu o Controle do Celular`);
  if (!tamanho.voltaPeloBotao['← Painel']) problemas.push(`${rotulo}: "← Painel" não voltou ao painel`);
  if (!tamanho.voltaPeloEsc) problemas.push(`${rotulo}: Esc não voltou ao painel`);
  if (!tamanho.estilo || tamanho.estilo.cor !== ANIL) problemas.push(`${rotulo}: a moldura não está no palco anil (${JSON.stringify(tamanho.estilo)})`);
  if (tamanho.estilo && tamanho.estilo.fundo !== FUNDO) problemas.push(`${rotulo}: o fundo da moldura é ${tamanho.estilo.fundo}, não ${FUNDO}`);
  return problemas;
}

function problemasDaComparacao(antes, depois) {
  const problemas = [];
  for (const [indice, tamanhoDepois] of depois.tamanhos.entries()) {
    const tamanhoAntes = antes.tamanhos[indice];
    if (!tamanhoAntes.voltaPeloBotao.Voltar) problemas.push(`${tamanhoAntes.largura}×${tamanhoAntes.altura}: na main o Voltar não fechou, a prova não serve`);
    problemas.push(...problemasDaMoldura(tamanhoDepois), ...problemasDasAbas(tamanhoAntes, tamanhoDepois), ...problemasDasRespostas(tamanhoAntes, tamanhoDepois));
  }
  return problemas;
}

const oQueOCartaoMostrou = (botoes) => (botoes && botoes.length ? botoes.map((botao) => `"${botao}"`).join(', ') : 'nenhum cartão do iPhone na aba Dispositivos');

function problemasDoAparelho(antes, depois) {
  const problemas = [];
  if (!depois.aparelhos.some((aparelho) => aparelho.ios)) problemas.push('nenhum iPhone conectado: a prova com o aparelho não serve');
  if (!depois.abriu) problemas.push('com o iPhone: o botão do painel não abriu o Controle do Celular');
  if (!depois.abrirControle) problemas.push(`com o iPhone: o cartão não mostra "Abrir controle" (mostrou ${oQueOCartaoMostrou(depois.cartaoDoIphone)})`);
  for (const aba of ABAS_QUE_RESPONDEM) {
    const rotulo = `com o iPhone · ${aba}`;
    if (!depois.abas[aba].achou) problemas.push(`${rotulo}: a aba não foi achada`);
    problemas.push(...faltasNaAba(rotulo, antes.abas[aba], depois.abas[aba]), ...travadosNaAba(rotulo, antes.abas[aba], depois.abas[aba]));
  }
  return problemas;
}

function resumoDaComparacao(antes, depois) {
  return depois.tamanhos.map((tamanho, indice) => {
    const controles = PLATAFORMAS.flatMap((plataforma) => ABAS.map((aba) => tamanho.plataformas[plataforma][aba].controles.length));
    const respostas = Object.values(antes.tamanhos[indice].respostas).flat().filter(respondeu).length;
    const cliques = indice === 0 ? `${respostas} botões que respondiam antes conferidos` : 'os cliques ficam no primeiro tamanho';
    return `${tamanho.largura}×${tamanho.altura}: ${controles.reduce((soma, n) => soma + n, 0)} controles vistos em ${PLATAFORMAS.length * ABAS.length} abas; ${cliques}; ← Painel ${tamanho.voltaPeloBotao['← Painel'] ? 'volta' : 'não volta'}; Esc ${tamanho.voltaPeloEsc ? 'volta' : 'não volta'}`;
  });
}

module.exports = { PREPARO_DO_IPHONE, TAMANHOS, PLATAFORMAS, ABAS, ABAS_QUE_RESPONDEM, naoClicar, problemasDaComparacao, problemasDoAparelho, resumoDaComparacao };
