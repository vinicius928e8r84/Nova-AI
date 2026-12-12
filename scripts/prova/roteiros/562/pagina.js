'use strict';

const normal = (texto) => (texto || '').replace(/\s+/g, ' ').trim().toLocaleUpperCase('pt-BR');
const raiz = () => {
  const topo = document.querySelector('.pm-drag');
  return topo ? topo.parentElement : null;
};
const visivel = (elemento) => elemento.getClientRects().length > 0 && getComputedStyle(elemento).visibility !== 'hidden';
const ehCampo = (elemento) => elemento.matches('input, textarea, select');

function chave(elemento) {
  if (ehCampo(elemento)) return `CAMPO ${normal(elemento.placeholder || elemento.name || elemento.type)}`;
  const texto = normal(elemento.innerText);
  if (texto) return texto;
  const icone = elemento.querySelector('svg');
  return `ÍCONE ${icone ? icone.getAttribute('class') : '?'}`;
}

const controles = () => {
  const moldura = raiz();
  return moldura ? [...moldura.querySelectorAll('button, input, textarea, select')].filter(visivel) : [];
};

function noTopo(elemento) {
  elemento.scrollIntoView({ block: 'center', inline: 'center' });
  const caixa = elemento.getBoundingClientRect();
  const topo = document.elementFromPoint(caixa.left + caixa.width / 2, caixa.top + caixa.height / 2);
  return Boolean(topo) && (elemento.contains(topo) || topo.contains(elemento));
}

const inventario = () => controles().map((elemento) => ({ chave: chave(elemento), ligado: !elemento.disabled, clicavel: noTopo(elemento) }));
const botaoQueComeca = (lista, nome) => lista.find((botao) => normal(botao.innerText).startsWith(normal(nome)));
const botaoDaMoldura = (nome) => botaoQueComeca(controles().filter((elemento) => elemento.matches('button')), nome);
const botaoDoPainel = () => botaoQueComeca([...document.querySelectorAll('button')].filter((botao) => !raiz() || !raiz().contains(botao)), 'Controle do Celular');

function cartao(id) {
  const moldura = raiz();
  let caixa = moldura ? [...moldura.querySelectorAll('h4')].find((titulo) => normal(titulo.innerText) === normal(id)) : null;
  while (caixa && !caixa.querySelector('button')) caixa = caixa.parentElement;
  return caixa ? [...caixa.querySelectorAll('button')].filter(visivel).map(chave) : [];
}

function clicar(botao) {
  if (!botao) return false;
  botao.click();
  return true;
}

const marca = () => {
  const moldura = raiz();
  return { aberta: Boolean(moldura), html: moldura ? moldura.innerHTML.length + moldura.innerHTML.slice(-4000) : '', chamadas: window.__prova562.chamadas.length };
};

const chamadasDesde = (inicio) => window.__prova562.chamadas.slice(inicio).filter((canal) => canal !== 'physical-mobile:get-status');

function respondeu(antes) {
  const depois = marca();
  return { mudou: !depois.aberta || depois.html !== antes.html, canais: chamadasDesde(antes.chamadas) };
}

function clicarNoIndice(indice) {
  const alvo = controles()[indice];
  if (!alvo || !alvo.matches('button')) return null;
  const antes = marca();
  const nome = chave(alvo);
  alvo.click();
  return { nome, antes };
}

window.__p562 = {
  aberta: () => Boolean(raiz()),
  abrir: () => clicar(botaoDoPainel()),
  clicarNa: (nome) => clicar(botaoDaMoldura(nome)),
  inventario,
  cartao,
  quantos: () => controles().length,
  clicarNoIndice,
  respondeu,
  estilo: () => {
    const moldura = raiz();
    return moldura ? { fundo: getComputedStyle(moldura).backgroundColor, cor: getComputedStyle(moldura).getPropertyValue('--cor').trim() } : null;
  },
};
