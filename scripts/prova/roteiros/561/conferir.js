'use strict';

const TAMANHOS = [
  { largura: 1920, altura: 1080, caixa: { x: 115, y: 54, largura: 1690, altura: 972 } },
  { largura: 1280, altura: 800, caixa: { x: 77, y: 40, largura: 1126, altura: 720 } },
];

const BOTOES_DO_PAINEL = ['Encenario Studio', 'Nova Studio'];
const BOTOES_DE_ANTES = ['← Painel', 'Minimizar', 'Maximizar', 'Fechar'];
const BRASA = { cor: '#ff6a3d', borda: 'rgb(255, 106, 61)' };
const GERADOR = { src: 'https://gemini.google.com', particao: 'persist:nova_global_brain' };

const ACOES = [
  { nome: 'painel', passos: ['← Painel'] },
  { nome: 'esc', passos: ['Esc'] },
  { nome: 'minimizar', passos: ['Minimizar'] },
  { nome: 'fechar', passos: ['Fechar'] },
  { nome: 'maximizar', passos: ['Maximizar', 'Restaurar'] },
];

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const telaInteira = ({ largura, altura }) => ({ x: 0, y: 0, largura, altura });

const noPalcoDeVideo = (estado) => estado.corDoPalco === BRASA.cor && estado.bordaDoVisor === BRASA.borda;

const DESVIOS_DO_STUDIO_ABERTO = [
  (estado, tamanho) => !igual(estado.caixa, tamanho.caixa) && `a janela ficou em ${JSON.stringify(estado.caixa)} e não em ${JSON.stringify(tamanho.caixa)}`,
  (estado) => {
    const faltam = BOTOES_DE_ANTES.filter((botao) => !estado.botoes.includes(botao));
    return faltam.length > 0 && `faltam os botões ${faltam.join(', ')}`;
  },
  (estado) => !igual(estado.nucleo, ['Núcleo Pro ativo']) && `"Núcleo Pro ativo" deveria aparecer uma vez só e apareceu ${JSON.stringify(estado.nucleo)}`,
  (estado) => !igual(estado.titulo, ['Encenario Studio']) && `o título é ${JSON.stringify(estado.titulo)}`,
  (estado) => !igual(estado.gerador, GERADOR) && `o gerador mudou: ${JSON.stringify(estado.gerador)}`,
  (estado) => !noPalcoDeVideo(estado) && `o palco não é o de vídeo (brasa): ${estado.corDoPalco}, ${estado.bordaDoVisor}`,
];

function conferirAberto(rotulo, tamanho, estado) {
  if (!estado.aberto) return [`${rotulo}: o Studio não abriu pelo botão do painel`];
  return DESVIOS_DO_STUDIO_ABERTO.map((desvio) => desvio(estado, tamanho)).filter(Boolean).map((falha) => `${rotulo}: ${falha}`);
}

const ESPERADO_DEPOIS = {
  painel: () => [{ aberto: false }],
  esc: () => [{ aberto: false }],
  minimizar: () => [{ aberto: false }],
  fechar: () => [{ aberto: false }],
  maximizar: (tamanho) => [{ aberto: true, caixa: telaInteira(tamanho) }, { aberto: true, caixa: tamanho.caixa }],
};

function conferirPasso(rotulo, passo, esperado) {
  if (!passo.feito) return [`${rotulo}: não achei ${passo.passo} para clicar`];
  if (passo.estado.aberto !== esperado.aberto) return [`${rotulo}: depois de ${passo.passo} o Studio ficou ${passo.estado.aberto ? 'aberto' : 'fechado'}`];
  if (esperado.caixa && !igual(passo.estado.caixa, esperado.caixa)) return [`${rotulo}: depois de ${passo.passo} a janela ficou em ${JSON.stringify(passo.estado.caixa)} e não em ${JSON.stringify(esperado.caixa)}`];
  return [];
}

function conferirAcao(rotulo, tamanho, acao) {
  if (!acao.abriu) return [`${rotulo} ${acao.nome}: o Studio não abriu de novo pelo painel`];
  const esperados = ESPERADO_DEPOIS[acao.nome](tamanho);
  if (acao.passos.length !== esperados.length) return [`${rotulo} ${acao.nome}: esperava ${esperados.length} passos e vieram ${acao.passos.length}`];
  return acao.passos.flatMap((passo, indice) => conferirPasso(`${rotulo} ${acao.nome}`, passo, esperados[indice]));
}

function conferirTamanho(tamanho, medido) {
  const rotulo = `${tamanho.largura}×${tamanho.altura}`;
  if (!medido) return [`${rotulo}: o roteiro não abriu esse tamanho`];
  if (!igual(medido.painel.janela, { largura: tamanho.largura, altura: tamanho.altura })) return [`${rotulo}: a página abriu em ${JSON.stringify(medido.painel.janela)}`];
  const falhas = medido.painel.aberto ? [`${rotulo}: o Studio já estava aberto antes do clique`] : [];
  if (!medido.abertura.botao) falhas.push(`${rotulo}: não achei no painel o botão ${BOTOES_DO_PAINEL.join(' nem ')}`);
  falhas.push(...conferirAberto(rotulo, tamanho, medido.abertura.estado));
  const feitas = medido.acoes.map((acao) => acao.nome);
  if (!igual(feitas, ACOES.map((acao) => acao.nome))) falhas.push(`${rotulo}: as ações feitas foram ${feitas.join(', ')}`);
  return falhas.concat(medido.acoes.flatMap((acao) => conferirAcao(rotulo, tamanho, acao)));
}

function conferir(diario) {
  return TAMANHOS.flatMap((tamanho) => conferirTamanho(tamanho, diario.tamanhos.find((medido) => medido.largura === tamanho.largura && medido.altura === tamanho.altura)));
}

module.exports = { TAMANHOS, BOTOES_DO_PAINEL, ACOES, conferir };
