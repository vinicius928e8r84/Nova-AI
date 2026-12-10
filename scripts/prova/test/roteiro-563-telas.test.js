'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { problemasDoDiario, resumoDoDiario } = require('../roteiros/563/conferir');
const { TAMANHOS, FUNDO_DO_PALCO, LIDOS, ESCRITOS, ABAS_DA_FAZENDA, ABAS_DOS_AJUSTES, PEDIDOS_ESPERADOS } = require('../roteiros/563/dados');

const tudoAchado = (marcas) => Object.fromEntries(marcas.map((marca) => [marca, true]));
const aba = (modelo, indice, tela) => ({ aba: modelo.aba, clique: 'visível', pressionada: 'true', foto: `${tela}-${indice + 1}.png`, mostra: modelo.mostra && tudoAchado(modelo.mostra), campos: tudoAchado(modelo.campos), botoes: tudoAchado(modelo.botoes) });

function fazenda({ largura, altura }) {
  return {
    abriu: 'visível', caixa: { x: 0, y: 0, largura, altura }, fundo: FUNDO_DO_PALCO, rodapeRepeteONome: false,
    abas: ABAS_DA_FAZENDA.map((modelo, indice) => aba(modelo, indice, 'fazenda')),
    respostas: {
      url: ESCRITOS.url, reconhecida: true, comentarAntes: 'false', comentarDepois: 'true', caixaDoComentario: ESCRITOS.comentario, lote: ESCRITOS.lote,
      perfilAntes: 'false', perfilDepois: 'true', perfilDepoisDeNenhum: 'false', perfilDepoisDeTodos: 'true', linhasAntes: 3, linhasDepois: 4,
      registrosDepoisDeIniciar: 2, abaDepoisDeIniciar: 'true', pararAparece: true, iniciarVolta: true, registrosAntesDeLimpar: 5, registrosDepoisDeLimpar: 0,
    },
    depoisDoEsc: { aberta: false, painel: true }, reabriu: true, depoisDoPainel: { aberta: false, painel: true },
  };
}

function ajustes() {
  return {
    abriu: 'visível', caixa: { x: 115, y: 54, largura: 1690, altura: 972 }, fundo: FUNDO_DO_PALCO,
    abas: ABAS_DOS_AJUSTES.map((modelo, indice) => aba(modelo, indice, 'ajustes')),
    respostas: {
      chaveDoMotorLida: LIDOS.motor, guiaFechadoNaAbertura: true, chaveDoYoutubeLida: LIDOS.youtube, segredoLido: LIDOS.segredo,
      guiaAbertoNumClique: true, guiaMostraOPasso: true, fotoDoGuia: 'guia.png', videoEscolhido: true, avisoDeSalvo: true,
      pedidos: [{ canal: 'get-gemini-token', argumentos: [] }, ...structuredClone(PEDIDOS_ESPERADOS)],
    },
    depoisDoEsc: false, reabriu: true, relidosAoReabrir: { motor: ESCRITOS.motor, youtube: ESCRITOS.youtube, segredo: ESCRITOS.segredo, video: true },
    depoisDoPainel: false, depoisDoSair: false,
  };
}

function diario(mudar = () => {}) {
  const lido = {
    plataforma: 'darwin', eletron: '34.5.8',
    tamanhos: TAMANHOS.map((tamanho) => ({ ...tamanho, janelaDaPagina: { x: 0, y: 0, ...tamanho }, abertasPorFora: [ESCRITOS.url], fazenda: fazenda(tamanho), ajustes: ajustes() })),
  };
  mudar(lido);
  return lido;
}

const GRANDE = (lido) => lido.tamanhos[0];

test('o diário das telas certas passa e o resumo diz as abas, os campos, os botões e as fotos de cada tamanho', () => {
  assert.deepEqual(problemasDoDiario(diario()), []);
  const resumo = resumoDoDiario(diario());
  assert.equal(resumo.length, 4);
  assert.match(resumo[0], /^1920×1080, Fazenda: tela cheia no fundo rgb\(11, 11, 13\); 3 abas, 4 campos e 27 botões achados; .*fotos fazenda-1\.png, fazenda-2\.png, fazenda-3\.png$/);
  assert.match(resumo[1], /^1920×1080, Ajustes: palco solto .*5 abas, 3 campos e 16 botões achados; .*guia do YouTube fechado na abertura e aberto num clique; .*guia\.png$/);
});

const CASOS = {
  'a Fazenda que não abre em tela cheia': [(lido) => { GRANDE(lido).fazenda.caixa = { x: 410, y: 60, largura: 1100, altura: 780 }; }, '1920×1080, Fazenda: a Fazenda não abriu em tela cheia ({"x":410,"y":60,"largura":1100,"altura":780})'],
  'a Fazenda com outra cor de palco': [(lido) => { GRANDE(lido).fazenda.fundo = 'rgba(6, 12, 19, 0.99)'; }, '1920×1080, Fazenda: o fundo da Fazenda é rgba(6, 12, 19, 0.99), não o do palco (rgb(11, 11, 13))'],
  'o rodapé que repete o nome': [(lido) => { GRANDE(lido).fazenda.rodapeRepeteONome = true; }, '1920×1080, Fazenda: a Fazenda ainda tem o rodapé que repete o nome da tela'],
  'um botão que sumiu de uma aba da Fazenda': [(lido) => { GRANDE(lido).fazenda.abas[1].botoes['Adicionar perfil'] = false; }, '1920×1080, Fazenda, aba Painel de perfis: falta botão "Adicionar perfil"'],
  'a aba que o clique não marca': [(lido) => { GRANDE(lido).fazenda.abas[2].pressionada = 'false'; }, '1920×1080, Fazenda, aba Registros ao Vivo: o clique não marcou a aba'],
  'o Limpar que não limpa': [(lido) => { GRANDE(lido).fazenda.respostas.registrosDepoisDeLimpar = 5; }, '1920×1080, Fazenda: Limpar não esvaziou os registros'],
  'o Esc que não fecha a Fazenda': [(lido) => { GRANDE(lido).fazenda.depoisDoEsc = { aberta: true, painel: false }; }, '1920×1080, Fazenda: Esc não fechou a Fazenda de volta ao painel'],
  'o ← Painel que não volta': [(lido) => { GRANDE(lido).fazenda.depoisDoPainel = { aberta: true, painel: false }; }, '1920×1080, Fazenda: ← Painel não fechou a Fazenda de volta ao painel'],
  'os Ajustes sem botão visível': [(lido) => { GRANDE(lido).ajustes.abriu = false; }, '1920×1080, Ajustes: nenhum botão de Ajustes estava visível no painel'],
  'um campo que sumiu dos Ajustes': [(lido) => { GRANDE(lido).ajustes.abas[3].campos[ABAS_DOS_AJUSTES[3].campos[1]] = false; }, `1920×1080, Ajustes, aba Automação do YouTube: falta campo "${ABAS_DOS_AJUSTES[3].campos[1]}"`],
  'o guia do YouTube aberto antes dos campos': [(lido) => { GRANDE(lido).ajustes.respostas.guiaFechadoNaAbertura = false; }, '1920×1080, Ajustes: o guia do YouTube já abre aberto, antes dos campos'],
  'o guia que não abre num clique': [(lido) => { GRANDE(lido).ajustes.respostas.guiaAbertoNumClique = false; }, '1920×1080, Ajustes: o guia do YouTube não abriu num clique'],
  'a chave que não é lida': [(lido) => { GRANDE(lido).ajustes.respostas.chaveDoMotorLida = ''; }, '1920×1080, Ajustes: a chave do motor não veio do get-gemini-token'],
  'o salvar que manda outra coisa': [(lido) => { GRANDE(lido).ajustes.respostas.pedidos[3].argumentos[0].geminiKey = ''; }, `1920×1080, Ajustes: os Ajustes pediram ${JSON.stringify([PEDIDOS_ESPERADOS[0], PEDIDOS_ESPERADOS[1], { canal: 'save-youtube-settings', argumentos: [{ ...PEDIDOS_ESPERADOS[2].argumentos[0], geminiKey: '' }] }, PEDIDOS_ESPERADOS[3]])}, e o esperado era ${JSON.stringify(PEDIDOS_ESPERADOS)}`],
  'o valor que não volta ao reabrir': [(lido) => { GRANDE(lido).ajustes.relidosAoReabrir.youtube = LIDOS.youtube; }, `1920×1080, Ajustes: ao reabrir, os Ajustes leram ${JSON.stringify({ motor: ESCRITOS.motor, youtube: LIDOS.youtube, segredo: ESCRITOS.segredo, video: true })}, não o que foi guardado`],
  'o Esc que não fecha os Ajustes': [(lido) => { GRANDE(lido).ajustes.depoisDoEsc = true; }, '1920×1080, Ajustes: Esc não fechou os Ajustes'],
  'o ← Painel que não fecha os Ajustes': [(lido) => { GRANDE(lido).ajustes.depoisDoPainel = true; }, '1920×1080, Ajustes: ← Painel não fechou os Ajustes'],
  'a página em outro tamanho': [(lido) => { GRANDE(lido).janelaDaPagina = { x: 0, y: 0, largura: 1600, altura: 900 }; }, '1920×1080: a página abriu em {"x":0,"y":0,"largura":1600,"altura":900}'],
};

for (const [caso, [mudar, problema]] of Object.entries(CASOS)) {
  test(`reprova ${caso} e diz o motivo`, () => {
    assert.deepEqual(problemasDoDiario(diario(mudar)), [problema]);
  });
}

test('reprova o diário sem os dois tamanhos e o condutor que parou', () => {
  assert.deepEqual(problemasDoDiario(diario((lido) => { lido.tamanhos.pop(); })), ['o condutor mediu [[1920,1080]], e o roteiro pede [[1920,1080],[1280,800]]']);
  assert.deepEqual(problemasDoDiario(diario((lido) => { lido.falha = 'a Fazenda não abriu'; })), ['o condutor parou: a Fazenda não abriu']);
});
