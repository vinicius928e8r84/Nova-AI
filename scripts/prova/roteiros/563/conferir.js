'use strict';

const { TAMANHOS, FUNDO_DO_PALCO, LIDOS, ESCRITOS, PEDIDOS_ESPERADOS } = require('./dados');

const faltando = (marcas) => Object.entries(marcas || {}).filter(([, achado]) => !achado).map(([marca]) => marca);
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function problemasDaAba(rotulo, aba) {
  const problemas = [];
  if (aba.clique !== 'visível') problemas.push(`${rotulo}, aba ${aba.aba}: o botão da aba não estava visível`);
  else if (aba.pressionada !== 'true') problemas.push(`${rotulo}, aba ${aba.aba}: o clique não marcou a aba`);
  for (const [tipo, marcas] of [['texto', aba.mostra], ['campo', aba.campos], ['botão', aba.botoes]]) {
    const faltam = faltando(marcas);
    if (faltam.length) problemas.push(`${rotulo}, aba ${aba.aba}: falta ${tipo} ${faltam.map((marca) => `"${marca}"`).join(', ')}`);
  }
  return problemas;
}

const voltouAoPainel = (depois) => igual(depois, { aberta: false, painel: true });
const telaInteira = ({ largura, altura }) => ({ x: 0, y: 0, largura, altura });
const relidosQueForamGuardados = () => ({ motor: ESCRITOS.motor, youtube: ESCRITOS.youtube, segredo: ESCRITOS.segredo, video: true });
const respostasDe = (tela) => tela.respostas || {};

function falhas(rotulo, verificacoes, ...alvo) {
  return verificacoes.filter(([confere]) => !confere(...alvo)).map(([, problema]) => `${rotulo}: ${problema(...alvo)}`);
}

const sobreAsRespostas = (tabela) => tabela.map(([confere, problema]) => [(tela) => confere(respostasDe(tela)), () => problema]);

const RESPOSTAS_DA_FAZENDA = [
  [(r) => r.url === ESCRITOS.url, 'o campo da URL não guardou o que foi escrito'],
  [(r) => r.reconhecida === true, 'a URL escrita não foi reconhecida'],
  [(r) => r.comentarAntes === 'false' && r.comentarDepois === 'true', 'o clique em Comentar não escolheu a ação'],
  [(r) => r.caixaDoComentario === ESCRITOS.comentario, 'a caixa do comentário não apareceu ou não guardou o texto'],
  [(r) => r.lote === ESCRITOS.lote, 'o controle do lote não mudou'],
  [(r) => r.perfilAntes === 'false' && r.perfilDepois === 'true', 'o clique no perfil não o selecionou'],
  [(r) => r.perfilDepoisDeNenhum === 'false', 'Nenhum não tirou a seleção'],
  [(r) => r.perfilDepoisDeTodos === 'true', 'Todos não selecionou os perfis'],
  [(r) => r.linhasDepois === r.linhasAntes + 1, 'Adicionar perfil não pôs uma linha na tabela'],
  [(r) => r.registrosDepoisDeIniciar > 0 && r.abaDepoisDeIniciar === 'true', 'Iniciar fazenda não levou aos registros com linhas'],
  [(r) => r.pararAparece === true && r.iniciarVolta === true, 'Parar fazenda não apareceu durante a corrida ou Iniciar não voltou'],
  [(r) => r.registrosAntesDeLimpar > 0 && r.registrosDepoisDeLimpar === 0, 'Limpar não esvaziou os registros'],
];

const VERIFICACOES_DA_FAZENDA = [
  [(fazenda, tamanho) => igual(fazenda.caixa, telaInteira(tamanho)), (fazenda) => `a Fazenda não abriu em tela cheia (${JSON.stringify(fazenda.caixa)})`],
  [(fazenda) => fazenda.fundo === FUNDO_DO_PALCO, (fazenda) => `o fundo da Fazenda é ${fazenda.fundo}, não o do palco (${FUNDO_DO_PALCO})`],
  [(fazenda) => !fazenda.rodapeRepeteONome, () => 'a Fazenda ainda tem o rodapé que repete o nome da tela'],
  ...sobreAsRespostas(RESPOSTAS_DA_FAZENDA),
  [(fazenda) => voltouAoPainel(fazenda.depoisDoEsc), () => 'Esc não fechou a Fazenda de volta ao painel'],
  [(fazenda) => fazenda.reabriu === true, () => 'a Fazenda não reabriu depois do Esc'],
  [(fazenda) => voltouAoPainel(fazenda.depoisDoPainel), () => '← Painel não fechou a Fazenda de volta ao painel'],
];

function problemasDaFazenda(rotulo, fazenda, tamanho) {
  if (fazenda.abriu !== 'visível') return [`${rotulo}: o botão Fazenda de Navegadores do painel não estava visível`];
  return [...falhas(rotulo, VERIFICACOES_DA_FAZENDA, fazenda, tamanho), ...fazenda.abas.flatMap((aba) => problemasDaAba(rotulo, aba))];
}

const RESPOSTAS_DOS_AJUSTES = [
  [(r) => r.chaveDoMotorLida === LIDOS.motor, 'a chave do motor não veio do get-gemini-token'],
  [(r) => r.chaveDoYoutubeLida === LIDOS.youtube && r.segredoLido === LIDOS.segredo, 'a Automação do YouTube não leu as chaves do get-youtube-settings'],
  [(r) => r.guiaFechadoNaAbertura === true, 'o guia do YouTube já abre aberto, antes dos campos'],
  [(r) => r.guiaAbertoNumClique === true && r.guiaMostraOPasso === true, 'o guia do YouTube não abriu num clique'],
  [(r) => r.videoEscolhido === true, 'Escolher Vídeo não mostrou o arquivo escolhido'],
  [(r) => r.avisoDeSalvo === true, 'Salvar Configuração do YouTube não mostrou o aviso de salvo'],
];

const pedidosQueContam = (pedidos = []) => pedidos.filter((pedido) => PEDIDOS_ESPERADOS.some((esperado) => esperado.canal === pedido.canal));

const VERIFICACOES_DOS_AJUSTES = [
  [(ajustes) => ajustes.fundo === FUNDO_DO_PALCO, (ajustes) => `o fundo dos Ajustes é ${ajustes.fundo}, não o do palco (${FUNDO_DO_PALCO})`],
  ...sobreAsRespostas(RESPOSTAS_DOS_AJUSTES),
  [(ajustes) => igual(pedidosQueContam(respostasDe(ajustes).pedidos), PEDIDOS_ESPERADOS), (ajustes) => `os Ajustes pediram ${JSON.stringify(pedidosQueContam(respostasDe(ajustes).pedidos))}, e o esperado era ${JSON.stringify(PEDIDOS_ESPERADOS)}`],
  [(ajustes) => ajustes.depoisDoEsc === false, () => 'Esc não fechou os Ajustes'],
  [(ajustes) => ajustes.reabriu === true, () => 'os Ajustes não reabriram depois do Esc'],
  [(ajustes) => igual(ajustes.relidosAoReabrir, relidosQueForamGuardados()), (ajustes) => `ao reabrir, os Ajustes leram ${JSON.stringify(ajustes.relidosAoReabrir)}, não o que foi guardado`],
  [(ajustes) => ajustes.depoisDoPainel === false, () => '← Painel não fechou os Ajustes'],
  [(ajustes) => ajustes.depoisDoSair === false, () => 'Sair não fechou os Ajustes'],
];

function problemasDosAjustes(rotulo, ajustes) {
  if (ajustes.abriu !== 'visível') return [`${rotulo}: nenhum botão de Ajustes estava visível no painel`];
  if (!ajustes.caixa) return [`${rotulo}: os Ajustes não abriram`];
  return [...falhas(rotulo, VERIFICACOES_DOS_AJUSTES, ajustes), ...ajustes.abas.flatMap((aba) => problemasDaAba(rotulo, aba))];
}

function problemasDoTamanho(tamanho) {
  const rotulo = `${tamanho.largura}×${tamanho.altura}`;
  const naPagina = igual(tamanho.janelaDaPagina, telaInteira(tamanho)) ? [] : [`${rotulo}: a página abriu em ${JSON.stringify(tamanho.janelaDaPagina)}`];
  return [...naPagina, ...problemasDaFazenda(`${rotulo}, Fazenda`, tamanho.fazenda, tamanho), ...problemasDosAjustes(`${rotulo}, Ajustes`, tamanho.ajustes)];
}

const medidasDe = (tamanhos = []) => tamanhos.map(({ largura, altura }) => [largura, altura]);

function problemasDoDiario(diario) {
  if (diario.falha) return [`o condutor parou: ${diario.falha}`];
  const medidos = medidasDe(diario.tamanhos);
  const pedidos = medidasDe(TAMANHOS);
  if (!igual(medidos, pedidos)) return [`o condutor mediu ${JSON.stringify(medidos)}, e o roteiro pede ${JSON.stringify(pedidos)}`];
  return diario.tamanhos.flatMap(problemasDoTamanho);
}

const contar = (abas, campo) => abas.reduce((soma, aba) => soma + Object.keys(aba[campo] || {}).length, 0);

function resumoDoDiario(diario) {
  return diario.tamanhos.flatMap(({ largura, altura, fazenda, ajustes }) => [
    `${largura}×${altura}, Fazenda: tela cheia no fundo ${fazenda.fundo}; ${fazenda.abas.length} abas, ${contar(fazenda.abas, 'campos')} campos e ${contar(fazenda.abas, 'botoes')} botões achados; URL, ação, comentário, lote, perfil, Todos, Nenhum, Adicionar, Iniciar, Parar e Limpar responderam; Esc e ← Painel voltaram ao painel; fotos ${fazenda.abas.map((aba) => aba.foto).join(', ')}`,
    `${largura}×${altura}, Ajustes: palco solto no fundo ${ajustes.fundo}; ${ajustes.abas.length} abas, ${contar(ajustes.abas, 'campos')} campos e ${contar(ajustes.abas, 'botoes')} botões achados; chaves lidas e guardadas (${PEDIDOS_ESPERADOS.map((pedido) => pedido.canal).join(', ')}) e relidas ao reabrir; guia do YouTube fechado na abertura e aberto num clique; Esc, ← Painel e Sair fecharam; fotos ${ajustes.abas.map((aba) => aba.foto).concat(ajustes.respostas.fotoDoGuia).join(', ')}`,
  ]);
}

module.exports = { problemasDoDiario, resumoDoDiario };
