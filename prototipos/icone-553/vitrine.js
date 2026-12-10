const OPCOES = window.OPCOES_DO_ICONE;
const ORDEM = Object.keys(OPCOES);
const parametros = new URLSearchParams(location.search);
const LARGURA_DO_PALCO = 1280;

function opcaoDaUrl() {
  const pedida = (parametros.get('variant') || '').toLowerCase();
  return ORDEM.includes(pedida) ? pedida : ORDEM[0];
}

function todos(seletor) {
  return Array.from(document.querySelectorAll(seletor));
}

function escrever(seletor, texto) {
  todos(seletor).forEach((elemento) => { elemento.textContent = texto; });
}

function desenharLupa(tela, arquivo) {
  const lado = Number(tela.dataset.lupa);
  const imagem = new Image();
  imagem.onload = () => {
    tela.width = lado;
    tela.height = lado;
    tela.getContext('2d').drawImage(imagem, 0, 0, lado, lado);
  };
  imagem.src = arquivo;
}

function mostrar(opcao) {
  const { nome, ideia, origem } = OPCOES[opcao];
  const arquivo = `icone-${opcao}.svg`;
  todos('img[data-icone]').forEach((imagem) => { imagem.src = arquivo; });
  todos('[data-lupa]').forEach((tela) => desenharLupa(tela, arquivo));
  todos('iframe[data-cena]').forEach((quadro) => { quadro.src = `palco.html?variant=${opcao}&cena=${quadro.dataset.cena}`; });
  todos('[data-abertura]').forEach((elo) => { elo.href = `palco.html?variant=${opcao}`; });
  todos('[data-ir]').forEach((botao) => botao.setAttribute('aria-pressed', String(botao.dataset.ir === opcao)));
  escrever('[data-letra]', `Opção ${opcao.toUpperCase()}`);
  escrever('[data-nome]', nome);
  escrever('[data-ideia]', ideia);
  escrever('[data-origem]', origem);
  document.title = `Protótipo · ícone do Encenario · ${opcao.toUpperCase()} · ${nome}`;
}

function ir(opcao) {
  parametros.set('variant', opcao);
  history.replaceState(null, '', `?${parametros}`);
  mostrar(opcao);
}

function andar(passo) {
  const atual = ORDEM.indexOf(opcaoDaUrl());
  ir(ORDEM[(atual + passo + ORDEM.length) % ORDEM.length]);
}

function ajustarQuadros() {
  todos('.quadro').forEach((quadro) => quadro.style.setProperty('--escala', quadro.clientWidth / LARGURA_DO_PALCO));
}

function avisarAltura() {
  if (window.parent === window) return;
  window.parent.postMessage({ alturaDaVitrine: Math.ceil(document.body.getBoundingClientRect().height) }, '*');
}

const TECLAS = { ArrowLeft: -1, ArrowRight: 1 };

todos('[data-ir]').forEach((botao) => botao.addEventListener('click', () => ir(botao.dataset.ir)));
todos('[data-passo]').forEach((botao) => botao.addEventListener('click', () => andar(Number(botao.dataset.passo))));
document.addEventListener('keydown', (evento) => { if (TECLAS[evento.key]) andar(TECLAS[evento.key]); });
window.addEventListener('resize', ajustarQuadros);
document.documentElement.classList.toggle('embutido', parametros.has('embutido'));
new ResizeObserver(avisarAltura).observe(document.body);
window.addEventListener('load', avisarAltura);
document.fonts.ready.then(avisarAltura);
ajustarQuadros();
mostrar(opcaoDaUrl());
avisarAltura();
