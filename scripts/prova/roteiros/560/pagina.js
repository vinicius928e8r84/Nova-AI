'use strict';

const ABAS = ['Criador de IA', 'Foto ➔ Vídeo', 'Recortador Seguro', 'Mesclador de Vídeos'];
const CONTEUDO = '[class*="overflow-y-auto custom-scrollbar p-3 sm:p-6 space-y-6"]';
const TEXTO_DE_PROVA = 'prova 560';
const VALOR_DE_PROVA = '73';
const TELA_DE_CIMA = "[...document.querySelectorAll('.criar-video')].pop()";

const clicarNoBotao = (texto) => `(() => {
  const limpo = (elemento) => (elemento.innerText || '').replace(/[→\\s]+/g, ' ').trim().toLocaleUpperCase('pt-BR');
  const procurado = ${JSON.stringify(texto)}.toLocaleUpperCase('pt-BR');
  const alvo = [...document.querySelectorAll('button')].filter((botao) => limpo(botao).startsWith(procurado) && botao.getClientRects().length).pop();
  if (!alvo) return false;
  alvo.click();
  return true;
})()`;

const CONTROLES = `(() => {
  const conteudo = [...document.querySelectorAll(${JSON.stringify(CONTEUDO)})].pop();
  if (!conteudo) return null;
  for (const mais of conteudo.querySelectorAll('details')) mais.open = true;
  const textoDoBotao = (botao) => (botao.textContent || '').replace(/\\s+/g, ' ').trim();
  const nomePorTag = {
    button: (botao) => 'botão ' + (textoDoBotao(botao) || botao.title || 'só ícone'),
    select: (lista) => 'lista ' + [...lista.options].map((opcao) => opcao.text.trim()).join(' | '),
    textarea: (texto) => 'texto ' + texto.placeholder,
  };
  const nomeDoCampo = (campo) => 'campo ' + campo.type + ' ' + (campo.placeholder || campo.accept || '');
  const nome = (controle) => (nomePorTag[controle.tagName.toLowerCase()] || nomeDoCampo)(controle);
  const eleMesmoOuDentro = (controle, topo) => controle === topo || controle.contains(topo);
  const quemEstaNoCentro = (controle) => {
    controle.scrollIntoView({ block: 'center', behavior: 'instant' });
    const caixa = controle.getBoundingClientRect();
    if (!caixa.width || !caixa.height) return 'sem tamanho';
    return document.elementFromPoint(caixa.left + caixa.width / 2, caixa.top + caixa.height / 2) || 'nada no ponto';
  };
  const quemEstaPorCima = (controle) => {
    if (controle.type === 'file') return 'campo de arquivo escondido';
    const topo = quemEstaNoCentro(controle);
    if (typeof topo === 'string') return topo;
    if (eleMesmoOuDentro(controle, topo)) return '';
    return topo.tagName.toLowerCase() + '.' + String(topo.className).slice(0, 60);
  };
  return [...conteudo.querySelectorAll('button, input, select, textarea')].map((controle) => {
    const coberto = quemEstaPorCima(controle);
    return { nome: nome(controle), visivel: !coberto, coberto, desligado: Boolean(controle.disabled) };
  });
})()`;

const ESCREVER = `(() => {
  const conteudo = [...document.querySelectorAll(${JSON.stringify(CONTEUDO)})].pop();
  if (!conteudo) return 0;
  const preencher = (controle, valor, evento) => {
    const prototipo = Object.getPrototypeOf(controle);
    Object.getOwnPropertyDescriptor(prototipo, 'value').set.call(controle, valor);
    controle.dispatchEvent(new Event(evento, { bubbles: true }));
  };
  const escritos = [];
  for (const controle of conteudo.querySelectorAll('textarea, input:not([type=file]):not([type=checkbox]):not([type=radio]), select')) {
    if (controle.disabled || !controle.getClientRects().length) continue;
    const valor = controle.tagName === 'SELECT' ? controle.options[controle.options.length - 1].value : controle.type === 'range' ? ${JSON.stringify(VALOR_DE_PROVA)} : controle.type === 'number' ? '7' : ${JSON.stringify(TEXTO_DE_PROVA)};
    preencher(controle, valor, controle.tagName === 'SELECT' ? 'change' : 'input');
    escritos.push({ controle, valor });
  }
  window.__escritos560 = escritos;
  return escritos.length;
})()`;

const CONFERIR_ESCRITOS = `(() => (window.__escritos560 || []).map(({ controle, valor }) => ({
  campo: controle.placeholder || controle.type || controle.tagName,
  guardou: controle.isConnected && controle.value === valor,
})))()`;

const abrirEFecharDeNovo = (classe, seletorDoCampo, valor) => `(async () => {
  const tela = ${TELA_DE_CIMA};
  const mais = tela && tela.querySelector('details.${classe}');
  if (!mais) return { existe: false };
  const esperar = () => new Promise((resolver) => setTimeout(resolver, 150));
  const resumo = mais.querySelector('summary');
  const fechadoNoInicio = !mais.open;
  resumo.click();
  await esperar();
  const abriuNumClique = mais.open;
  const campo = mais.querySelector(${JSON.stringify(seletorDoCampo)});
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(campo), 'value').set.call(campo, ${JSON.stringify(valor)});
  campo.dispatchEvent(new Event('input', { bubbles: true }));
  await esperar();
  resumo.click();
  await esperar();
  const fechou = !mais.open;
  resumo.click();
  await esperar();
  return { existe: true, fechadoNoInicio, abriuNumClique, fechou, guardou: mais.open && campo.value === ${JSON.stringify(valor)} };
})()`;

const EXPORTADOS = `(() => {
  const tela = ${TELA_DE_CIMA};
  const exportados = tela && tela.querySelector('.ficha-exportados');
  const dados = exportados && [...exportados.querySelectorAll('dl.dados > div')].map((linha) => [linha.querySelector('dt').innerText.trim(), linha.querySelector('dd').innerText.trim()]);
  return { visivel: Boolean(exportados && exportados.getClientRects().length), dados: dados || [], noTopoDaTela: tela ? tela.querySelectorAll('[class*="grid-cols-3"]').length : 0 };
})()`;

const TELA_ABERTA = `(() => {
  const tela = ${TELA_DE_CIMA};
  const painel = [...document.querySelectorAll('button')].some((botao) => /criar vídeo com ia/i.test(botao.innerText || '') && botao.getClientRects().length);
  if (!tela) return { aberta: false, painel };
  const estilo = getComputedStyle(tela);
  const caixa = tela.getBoundingClientRect();
  return { aberta: true, painel, cheia: caixa.left === 0 && caixa.top === 0 && caixa.width === innerWidth && caixa.height === innerHeight, fundo: estilo.backgroundColor, cor: estilo.getPropertyValue('--cor').trim(), abaMarcada: (tela.querySelector('.abas [aria-pressed="true"]') || {}).innerText || '', instancias: document.querySelectorAll('.criar-video').length };
})()`;

const SO_DE_ACAO = /^botão (só ícone|preview|procurar arquivos|escolher áudio|criar vídeo completo|converter|baixar e criar|mesclar e exportar)/i;

const RESPONDER = `(async () => {
  const conteudo = [...document.querySelectorAll(${JSON.stringify(CONTEUDO)})].pop();
  if (!conteudo) return [];
  const esperar = () => new Promise((resolver) => setTimeout(resolver, 120));
  const nome = (botao) => 'botão ' + ((botao.textContent || '').replace(/\\s+/g, ' ').trim() || botao.title || 'só ícone');
  const deOpcao = [...conteudo.querySelectorAll('button')].filter((botao) => !botao.disabled && !${SO_DE_ACAO}.test(nome(botao)));
  const respondeu = new Map(deOpcao.map((botao) => [botao, false]));
  for (const ordem of [[...deOpcao].reverse(), deOpcao]) {
    for (const botao of ordem) {
      if (!botao.isConnected) continue;
      let mudou = 0;
      const vigia = new MutationObserver((mudancas) => { mudou += mudancas.length; });
      vigia.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
      botao.click();
      await esperar();
      vigia.disconnect();
      if (mudou) respondeu.set(botao, true);
    }
  }
  return [...respondeu].map(([botao, sim]) => ({ nome: nome(botao), respondeu: sim }));
})()`;

const FECHAR_OS_MAIS = `${TELA_DE_CIMA}.querySelectorAll('details').forEach((mais) => { mais.open = false; })`;

module.exports = { SO_DE_ACAO, RESPONDER, FECHAR_OS_MAIS, ABAS, CONTROLES, ESCREVER, CONFERIR_ESCRITOS, EXPORTADOS, TELA_ABERTA, clicarNoBotao, abrirEFecharDeNovo };
