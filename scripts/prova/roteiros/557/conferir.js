'use strict';

const PRAZO_DA_ABERTURA_EM_MS = 2000;
const FUNDO_DO_ENCENARIO = 'rgb(11, 11, 13)';
const FONTE_DO_NOME = 'Bricolage Grotesque';
const ARQUIVO_DA_MARCA = 'marca.svg';
const DA_TELA_DE_CARGA = /CARGA\.SISTEMA|INICIALIZANDO|SISTEMA PRONTO|REDES NEURAIS|HOST|PORTA|\bID\b|VER:/i;
const DA_ABERTURA_NO_CONSOLE = /encenario\.css|marca\.svg|bricolage-grotesque\.woff2|get-app-version/;
const FONTES_DO_GOOGLE = 'fonts.googleapis.com';
const PEDIDO_DO_NOME_NA_REDE = /Bricolage/i;

const semEspacos = (texto) => String(texto || '').replace(/\s+/g, ' ').trim();
const textoEsperado = (versao) => `Encenario VÍDEO POR IA CÂMERA DO IPHONE versão ${versao}`;
const tocouAntesDeSair = (quando, saiu) => saiu === null || quando <= saiu;
const sonsDaAbertura = ({ sons = [], apareceu, saiu }) => sons.filter(({ quando }) => quando >= apareceu && tocouAntesDeSair(quando, saiu));
const ficouNoPrazo = (duracao) => typeof duracao === 'number' && duracao <= PRAZO_DA_ABERTURA_EM_MS;
const fontesDoNome = (parada) => parada.fontesDoNome || [];
const desenhouComAFonteDoApp = (parada) => fontesDoNome(parada).some((fonte) => fonte.startsWith(FONTE_DO_NOME));

function marcaCarregou(marca) {
  const { src, carregou } = marca || {};
  return carregou === true && src === ARQUIVO_DA_MARCA;
}

const naoTerminou = ({ rodada, medida }) => medida.saiu === null && `${rodada}: a abertura não terminou`;
const passouDoPrazo = ({ rodada, medida }) => medida.saiu !== null && !ficouNoPrazo(medida.duracao) && `${rodada}: a abertura ficou ${Math.round(medida.duracao)} ms na tela, acima de ${PRAZO_DA_ABERTURA_EM_MS} ms`;
const outraVersao = ({ rodada, medida, versao }) => medida.versao !== `versão ${versao}` && `${rodada}: a versão mostrada foi ${JSON.stringify(medida.versao)}, e o processo principal diz ${versao}`;
const textoDaTelaDeCarga = ({ rodada, medida }) => DA_TELA_DE_CARGA.test(medida.texto) && `${rodada}: a abertura ainda mostra texto da tela de carga: ${JSON.stringify(semEspacos(medida.texto))}`;
const temControles = ({ rodada, medida }) => medida.controles > 0 && `${rodada}: a abertura tem ${medida.controles} link, botão ou ícone`;
const outroFundo = ({ rodada, medida }) => medida.fundo !== FUNDO_DO_ENCENARIO && `${rodada}: o fundo da abertura é ${medida.fundo}, não o do encenario.css (${FUNDO_DO_ENCENARIO})`;
const tocouSom = ({ rodada, medida }) => sonsDaAbertura(medida).length > 0 && `${rodada}: a abertura tocou som: ${sonsDaAbertura(medida).map(({ origem }) => origem).join(', ')}`;
const DA_MEDIDA = [naoTerminou, passouDoPrazo, outraVersao, textoDaTelaDeCarga, temControles, outroFundo, tocouSom];

const outroTexto = ({ rodada, parada, versao }) => semEspacos(parada.texto) !== textoEsperado(versao) && `${rodada}: a abertura parada mostra ${JSON.stringify(semEspacos(parada.texto))}, esperava ${JSON.stringify(textoEsperado(versao))}`;
const marcaFaltando = ({ rodada, parada }) => !marcaCarregou(parada.marca) && `${rodada}: a marca não carregou (${JSON.stringify(parada.marca)})`;
const naoTerminouSolta = ({ rodada, parada }) => !parada.terminouDepoisDeSolta && `${rodada}: a abertura parada não terminou depois de solta`;
const semAFonteDoApp = ({ rodada, parada }) => !desenhouComAFonteDoApp(parada) && `${rodada}: o nome foi desenhado com ${JSON.stringify(parada.fontesDoNome)}, não com a ${FONTE_DO_NOME} que vem no app`;
const DA_PARADA_COM_REDE = [outroTexto, marcaFaltando, naoTerminouSolta, semAFonteDoApp];
const DA_PARADA_SEM_REDE = DA_PARADA_COM_REDE;

const aplicar = (conferencias, contexto) => conferencias.map((conferir) => conferir(contexto)).filter(Boolean);

function problemasDaMedida(rodada, medida, versao) {
  if (!medida || medida.apareceu === null) return [`${rodada}: a abertura não apareceu`];
  return aplicar(DA_MEDIDA, { rodada, medida, versao });
}

function problemasDaParada(rodada, parada, versao, conferencias) {
  if (!parada) return [`${rodada}: não li a abertura parada`];
  return aplicar(conferencias, { rodada, parada, versao });
}

function problemasDoDiarioInteiro(diario, versaoDoPacote) {
  const problemas = [];
  if (diario.versaoDoApp !== versaoDoPacote) problemas.push(`o processo principal diz ${diario.versaoDoApp} e o app/package.json diz ${versaoDoPacote}`);
  if (!(diario.cortados || []).some((endereco) => endereco.includes(FONTES_DO_GOOGLE))) problemas.push('sem rede: nenhum pedido às fontes do Google foi cortado; a rodada não provou a queda');
  const pedidosDoNome = (diario.cortados || []).filter((endereco) => PEDIDO_DO_NOME_NA_REDE.test(endereco));
  if (pedidosDoNome.length) problemas.push(`sem rede: a página ainda pede a ${FONTE_DO_NOME} pela rede: ${pedidosDoNome.join(' | ')}`);
  const daAbertura = (diario.erros || []).filter((erro) => DA_ABERTURA_NO_CONSOLE.test(erro));
  if (daAbertura.length) problemas.push(`o console mostrou erro da abertura: ${daAbertura.join(' | ')}`);
  return problemas;
}

function problemasDoDiario(diario, versaoDoPacote) {
  if (diario.falha) return [`o condutor parou: ${diario.falha}`];
  const { comRede = {}, semRede = {} } = diario.rodadas || {};
  const versao = diario.versaoDoApp;
  return [
    ...problemasDaMedida('com rede', comRede.medida, versao),
    ...problemasDaParada('com rede, parada', comRede.parada, versao, DA_PARADA_COM_REDE),
    ...problemasDaMedida('sem rede', semRede.medida, versao),
    ...problemasDaParada('sem rede, parada', semRede.parada, versao, DA_PARADA_SEM_REDE),
    ...problemasDoDiarioInteiro(diario, versaoDoPacote),
  ];
}

function resumoDaRodada(nome, { medida, parada }) {
  return `${nome}, recarregada sem cache: a abertura ficou ${Math.round(medida.duracao)} ms na tela e terminou ${Math.round(medida.saiu)} ms depois do início da navegação; mostrou "${medida.versao}"; sons: ${medida.sons.length}; nome em ${parada.fontesDoNome.join(', ')}, pilares em ${parada.fontesDosLados.join(', ')}`;
}

function resumoDoDiario(diario) {
  const { comRede, semRede } = diario.rodadas;
  return [
    resumoDaRodada('com rede', comRede),
    `${resumoDaRodada('sem rede', semRede)}; ${diario.cortados.length} pedidos de fora cortados`,
    `capturas: ${[...comRede.parada.capturas, ...semRede.parada.capturas].join(' ')}`,
  ];
}

module.exports = { FUNDO_DO_ENCENARIO, PRAZO_DA_ABERTURA_EM_MS, problemasDoDiario, resumoDoDiario, textoEsperado };
