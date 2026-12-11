'use strict';

const PAINEIS = [
  { rotulo: 'ENVIO COM IA', rotuloNoHead: 'Criar vídeo com IA', textos: ['Suíte e Estúdio de Vídeo', 'Criador de IA', 'Foto ➔ Vídeo', 'TEMA VISUAL / IMAGENS'] },
  { rotulo: 'CÂMERA VIRTUAL', rotuloNoHead: 'Câmera Falsa', textos: ['ENVIAR VÍDEO DE CÂMERA FALSA', 'SEQUESTRO DE WEBCAM DO PC'] },
  { rotulo: 'PONTE DE CÂMERA MÓVEL', rotuloNoHead: 'Ponte de Câmera ao Vivo', textos: ['CELULAR ➔ PC', 'PC ➔ CELULAR', 'DIRECT WI-FI SSL'] },
  { rotulo: 'CONTROLE DO CELULAR', rotuloNoHead: 'Controle do Celular', textos: ['DISPOSITIVOS (0)', 'IPHONE', 'ANDROID', 'SEQUESTRO DE CÂMERA'] },
  { rotulo: 'NOVA STUDIO', rotuloNoHead: 'Encenario Studio', textos: ['Pro', 'Ativo'] },
];

const rotuloDoPainel = (painel, lado) => (lado === 'head' ? painel.rotuloNoHead : painel.rotulo);

const ABA_DA_SUITE = 'Recursos';

const PAGINA_PRONTA = "typeof window.electronAPI === 'object' && document.querySelectorAll('button').length > 5";

const NOMES_DOS_BOTOES = `[...document.querySelectorAll('button')].map((botao) => (botao.innerText || botao.title || botao.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim())`;

const clicarNoBotaoDeNome = (rotulo) => `(() => {
  const botao = [...document.querySelectorAll('button')].find((candidato) => (candidato.innerText || '').replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(rotulo)}));
  if (!botao) return false;
  botao.click();
  return true;
})()`;

const clicarNoBotaoDeNumero = (numero) => `(() => {
  const botao = document.querySelectorAll('button')[${numero}];
  if (!botao) return false;
  botao.click();
  return true;
})()`;

const botaoOculto = (numero) => `(() => {
  const botao = document.querySelectorAll('button')[${numero}];
  return !botao || botao.getClientRects().length === 0;
})()`;

const clicarNosIrmaosDoBotao = (numero) => `(() => {
  const botao = document.querySelectorAll('button')[${numero}];
  if (!botao || !botao.parentElement) return false;
  for (const irmao of botao.parentElement.querySelectorAll('button')) if (irmao !== botao) irmao.click();
  return true;
})()`;

const ehBotaoDoPainelNovo = (nome) => PAINEIS.some((painel) => nome.startsWith(painel.rotuloNoHead));

const BOTOES_SEM_EFEITO_DE_PROPOSITO = ['Recursos', 'Status'];

const BOTOES_MEDIDOS_SEM_OS_IRMAOS = ['Ajustes'];

const ABAS_DA_CENTRAL_DOS_AJUSTES = ['Automação do YouTube', 'About'];

const PISO_DE_BOTOES_DA_TELA_INICIAL = 10;

const botoesAbaixoDoPiso = (cliques) => cliques.length < PISO_DE_BOTOES_DA_TELA_INICIAL;

const semAjustesNaJanelaEstreita = (cliques) => !cliques.some((clique) => clique.nome === 'Ajustes' && clique.naJanelaEstreita);

const botoesQueMudaramATela = (cliques) => cliques.filter((clique) => clique.mudouATela);

const botoesParadosDePropositoVistos = (cliques) => cliques.filter((clique) => !clique.mudouATela).map((clique) => clique.nome);

const resumoDosCliques = (cliques) => {
  const parados = botoesParadosDePropositoVistos(cliques);
  const mudaram = botoesQueMudaramATela(cliques).length;
  return parados.length ? `${mudaram} mudam a tela ao clicar e ${parados.join(' e ')} ficam parados de propósito` : 'todos mudam a tela ao clicar';
};

const botoesMortos = (cliques) => cliques.filter((clique) => !clique.mudouATela && !BOTOES_SEM_EFEITO_DE_PROPOSITO.includes(clique.nome));

const ajustesSemCentral = (cliques) => cliques.filter((clique) => clique.nome === 'Ajustes' && !ABAS_DA_CENTRAL_DOS_AJUSTES.every((aba) => String(clique.textoDepois).toLocaleUpperCase('pt-BR').includes(aba.toLocaleUpperCase('pt-BR'))));

const ASSINATURA_DA_TELA = "document.body.innerText.length + ':' + document.querySelectorAll('*').length";

const CANAIS_QUE_SAIRAM = [
  'get-ytdl-stats',
  'start-autonomous-download',
  'smart-ytdl-check-confirm',
  'start-manual-download',
  'cancel-manual-download',
  'open-downloader-folder',
  'screen-recorder:save',
];

const CANAIS_QUE_FICAM = ['get-app-version', 'get-youtube-settings', 'get-exported-files', 'screen-recorder:get-sources'];

const CHAVES_DA_PONTE = "Object.keys(window.electronAPI).sort()";

const chamarCanal = (canal, argumento) => `window.electronAPI.invoke(${JSON.stringify(canal)}${argumento === undefined ? '' : `, ${JSON.stringify(argumento)}`}).then(() => 'respondeu', (erro) => String(erro && erro.message || erro))`;

module.exports = { ehBotaoDoPainelNovo, BOTOES_MEDIDOS_SEM_OS_IRMAOS, BOTOES_SEM_EFEITO_DE_PROPOSITO, PISO_DE_BOTOES_DA_TELA_INICIAL, botoesAbaixoDoPiso, semAjustesNaJanelaEstreita, botoesQueMudaramATela, botoesParadosDePropositoVistos, resumoDosCliques, botoesMortos, ajustesSemCentral, PAINEIS, rotuloDoPainel, ABA_DA_SUITE, PAGINA_PRONTA, NOMES_DOS_BOTOES, clicarNoBotaoDeNome, clicarNoBotaoDeNumero, botaoOculto, clicarNosIrmaosDoBotao, ASSINATURA_DA_TELA, CANAIS_QUE_SAIRAM, CANAIS_QUE_FICAM, CHAVES_DA_PONTE, chamarCanal };
