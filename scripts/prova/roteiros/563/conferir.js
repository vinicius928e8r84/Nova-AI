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

const RESPOSTAS_DA_FAZENDA = [
  ['url', (r) => r.url === ESCRITOS.url, 'o campo da URL não guardou o que foi escrito'],
  ['reconhecida', (r) => r.reconhecida === true, 'a URL escrita não foi reconhecida'],
  ['comentar', (r) => r.comentarAntes === 'false' && r.comentarDepois === 'true', 'o clique em Comentar não escolheu a ação'],
  ['comentário', (r) => r.caixaDoComentario === ESCRITOS.comentario, 'a caixa do comentário não apareceu ou não guardou o texto'],
  ['lote', (r) => r.lote === ESCRITOS.lote, 'o controle do lote não mudou'],
  ['perfil', (r) => r.perfilAntes === 'false' && r.perfilDepois === 'true', 'o clique no perfil não o selecionou'],
  ['nenhum', (r) => r.perfilDepoisDeNenhum === 'false', 'Nenhum não tirou a seleção'],
  ['todos', (r) => r.perfilDepoisDeTodos === 'true', 'Todos não selecionou os perfis'],
  ['adicionar', (r) => r.linhasDepois === r.linhasAntes + 1, 'Adicionar perfil não pôs uma linha na tabela'],
  ['iniciar', (r) => r.registrosDepoisDeIniciar > 0 && r.abaDepoisDeIniciar === 'true', 'Iniciar fazenda não levou aos registros com linhas'],
  ['parar', (r) => r.pararAparece === true && r.iniciarVolta === true, 'Parar fazenda não apareceu durante a corrida ou Iniciar não voltou'],
  ['limpar', (r) => r.registrosAntesDeLimpar > 0 && r.registrosDepoisDeLimpar === 0, 'Limpar não esvaziou os registros'],
];

function problemasDaFazenda(rotulo, fazenda, tamanho) {
  const problemas = [];
  if (fazenda.abriu !== 'visível') return [`${rotulo}: o botão Fazenda de Navegadores do painel não estava visível`];
  if (!igual(fazenda.caixa, { x: 0, y: 0, largura: tamanho.largura, altura: tamanho.altura })) problemas.push(`${rotulo}: a Fazenda não abriu em tela cheia (${JSON.stringify(fazenda.caixa)})`);
  if (fazenda.fundo !== FUNDO_DO_PALCO) problemas.push(`${rotulo}: o fundo da Fazenda é ${fazenda.fundo}, não o do palco (${FUNDO_DO_PALCO})`);
  if (fazenda.rodapeRepeteONome) problemas.push(`${rotulo}: a Fazenda ainda tem o rodapé que repete o nome da tela`);
  for (const aba of fazenda.abas) problemas.push(...problemasDaAba(rotulo, aba));
  for (const [, confere, problema] of RESPOSTAS_DA_FAZENDA) if (!confere(fazenda.respostas || {})) problemas.push(`${rotulo}: ${problema}`);
  if (!fazenda.depoisDoEsc || fazenda.depoisDoEsc.aberta || !fazenda.depoisDoEsc.painel) problemas.push(`${rotulo}: Esc não fechou a Fazenda de volta ao painel`);
  if (!fazenda.reabriu) problemas.push(`${rotulo}: a Fazenda não reabriu depois do Esc`);
  if (!fazenda.depoisDoPainel || fazenda.depoisDoPainel.aberta || !fazenda.depoisDoPainel.painel) problemas.push(`${rotulo}: ← Painel não fechou a Fazenda de volta ao painel`);
  return problemas;
}

const RESPOSTAS_DOS_AJUSTES = [
  ['motor lido', (r) => r.chaveDoMotorLida === LIDOS.motor, 'a chave do motor não veio do get-gemini-token'],
  ['youtube lido', (r) => r.chaveDoYoutubeLida === LIDOS.youtube && r.segredoLido === LIDOS.segredo, 'a Automação do YouTube não leu as chaves do get-youtube-settings'],
  ['guia fechado', (r) => r.guiaFechadoNaAbertura === true, 'o guia do YouTube já abre aberto, antes dos campos'],
  ['guia num clique', (r) => r.guiaAbertoNumClique === true && r.guiaMostraOPasso === true, 'o guia do YouTube não abriu num clique'],
  ['vídeo', (r) => r.videoEscolhido === true, 'Escolher Vídeo não mostrou o arquivo escolhido'],
  ['salvo', (r) => r.avisoDeSalvo === true, 'Salvar Configuração do YouTube não mostrou o aviso de salvo'],
];

function problemasDosPedidos(rotulo, pedidos) {
  const feitos = (pedidos || []).filter((pedido) => PEDIDOS_ESPERADOS.some((esperado) => esperado.canal === pedido.canal));
  return igual(feitos, PEDIDOS_ESPERADOS) ? [] : [`${rotulo}: os Ajustes pediram ${JSON.stringify(feitos)}, e o esperado era ${JSON.stringify(PEDIDOS_ESPERADOS)}`];
}

function problemasDosAjustes(rotulo, ajustes) {
  const problemas = [];
  if (ajustes.abriu !== 'visível') return [`${rotulo}: nenhum botão de Ajustes estava visível no painel`];
  if (!ajustes.caixa) return [`${rotulo}: os Ajustes não abriram`];
  if (ajustes.fundo !== FUNDO_DO_PALCO) problemas.push(`${rotulo}: o fundo dos Ajustes é ${ajustes.fundo}, não o do palco (${FUNDO_DO_PALCO})`);
  for (const aba of ajustes.abas) problemas.push(...problemasDaAba(rotulo, aba));
  for (const [, confere, problema] of RESPOSTAS_DOS_AJUSTES) if (!confere(ajustes.respostas || {})) problemas.push(`${rotulo}: ${problema}`);
  problemas.push(...problemasDosPedidos(rotulo, (ajustes.respostas || {}).pedidos));
  if (ajustes.depoisDoEsc !== false) problemas.push(`${rotulo}: Esc não fechou os Ajustes`);
  if (!ajustes.reabriu) problemas.push(`${rotulo}: os Ajustes não reabriram depois do Esc`);
  const relidos = { motor: ESCRITOS.motor, youtube: ESCRITOS.youtube, segredo: ESCRITOS.segredo, video: true };
  if (!igual(ajustes.relidosAoReabrir, relidos)) problemas.push(`${rotulo}: ao reabrir, os Ajustes leram ${JSON.stringify(ajustes.relidosAoReabrir)}, não o que foi guardado`);
  if (ajustes.depoisDoPainel !== false) problemas.push(`${rotulo}: ← Painel não fechou os Ajustes`);
  if (ajustes.depoisDoSair !== false) problemas.push(`${rotulo}: Sair não fechou os Ajustes`);
  return problemas;
}

function problemasDoDiario(diario) {
  if (diario.falha) return [`o condutor parou: ${diario.falha}`];
  const medidos = (diario.tamanhos || []).map(({ largura, altura }) => [largura, altura]);
  const pedidos = TAMANHOS.map(({ largura, altura }) => [largura, altura]);
  if (!igual(medidos, pedidos)) return [`o condutor mediu ${JSON.stringify(medidos)}, e o roteiro pede ${JSON.stringify(pedidos)}`];
  const problemas = [];
  for (const tamanho of diario.tamanhos) {
    const rotulo = `${tamanho.largura}×${tamanho.altura}`;
    if (!igual(tamanho.janelaDaPagina, { x: 0, y: 0, largura: tamanho.largura, altura: tamanho.altura })) problemas.push(`${rotulo}: a página abriu em ${JSON.stringify(tamanho.janelaDaPagina)}`);
    problemas.push(...problemasDaFazenda(`${rotulo}, Fazenda`, tamanho.fazenda, tamanho));
    problemas.push(...problemasDosAjustes(`${rotulo}, Ajustes`, tamanho.ajustes));
  }
  return problemas;
}

const contar = (abas, campo) => abas.reduce((soma, aba) => soma + Object.keys(aba[campo] || {}).length, 0);

function resumoDoDiario(diario) {
  return diario.tamanhos.flatMap(({ largura, altura, fazenda, ajustes }) => [
    `${largura}×${altura}, Fazenda: tela cheia no fundo ${fazenda.fundo}; ${fazenda.abas.length} abas, ${contar(fazenda.abas, 'campos')} campos e ${contar(fazenda.abas, 'botoes')} botões achados; URL, ação, comentário, lote, perfil, Todos, Nenhum, Adicionar, Iniciar, Parar e Limpar responderam; Esc e ← Painel voltaram ao painel; fotos ${fazenda.abas.map((aba) => aba.foto).join(', ')}`,
    `${largura}×${altura}, Ajustes: palco solto no fundo ${ajustes.fundo}; ${ajustes.abas.length} abas, ${contar(ajustes.abas, 'campos')} campos e ${contar(ajustes.abas, 'botoes')} botões achados; chaves lidas e guardadas (${PEDIDOS_ESPERADOS.map((pedido) => pedido.canal).join(', ')}) e relidas ao reabrir; guia do YouTube fechado na abertura e aberto num clique; Esc, ← Painel e Sair fecharam; fotos ${ajustes.abas.map((aba) => aba.foto).concat(ajustes.respostas.fotoDoGuia).join(', ')}`,
  ]);
}

module.exports = { problemasDoDiario, resumoDoDiario };
