'use strict';

const PAINEIS = [
  { rotulo: 'ENVIO COM IA', textos: ['Suíte e Estúdio de Vídeo', 'Criador de IA', 'Foto ➔ Vídeo', 'TEMA VISUAL / IMAGENS'] },
  { rotulo: 'CÂMERA VIRTUAL', textos: ['ENVIAR VÍDEO DE CÂMERA FALSA', 'SEQUESTRO DE WEBCAM DO PC'] },
  { rotulo: 'PONTE DE CÂMERA MÓVEL', textos: ['CELULAR ➔ PC', 'PC ➔ CELULAR', 'DIRECT WI-FI SSL'] },
  { rotulo: 'CONTROLE DO CELULAR', textos: ['DISPOSITIVOS (0)', 'IPHONE', 'ANDROID', 'SEQUESTRO DE CÂMERA'] },
  { rotulo: 'NOVA STUDIO', textos: ['Voltar', 'Ativo'] },
];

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

module.exports = { PAINEIS, ABA_DA_SUITE, PAGINA_PRONTA, NOMES_DOS_BOTOES, clicarNoBotaoDeNome, clicarNoBotaoDeNumero, botaoOculto, clicarNosIrmaosDoBotao, ASSINATURA_DA_TELA, CANAIS_QUE_SAIRAM, CANAIS_QUE_FICAM, CHAVES_DA_PONTE, chamarCanal };
