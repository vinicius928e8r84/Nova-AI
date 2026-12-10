const OPCOES = window.OPCOES_DO_ICONE;
const ORDEM = Object.keys(OPCOES);
const RECOMENDADA = 'a';
const LARGURA_DO_PALCO = 1280;
const formulario = document.getElementById('escolha');
const estado = document.querySelector('[data-estado]');
const vitrine = document.querySelector('[data-vitrine]');

function rotulo(opcao) {
  return OPCOES[opcao] ? `${opcao.toUpperCase()} · ${OPCOES[opcao].nome}` : 'Nenhuma das três';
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

function montarColuna(opcao) {
  const coluna = document.getElementById('molde').content.cloneNode(true);
  const dados = OPCOES[opcao];
  const arquivo = `icone-${opcao}.svg`;
  const escrever = (seletor, texto) => { coluna.querySelector(seletor).textContent = texto; };
  coluna.querySelector('input').value = opcao;
  coluna.querySelectorAll('img[data-icone]').forEach((imagem) => { imagem.src = arquivo; });
  coluna.querySelectorAll('[data-lupa]').forEach((tela) => desenharLupa(tela, arquivo));
  coluna.querySelectorAll('iframe[data-cena]').forEach((quadro) => { quadro.src = `palco.html?variant=${opcao}&cena=${quadro.dataset.cena}`; });
  coluna.querySelector('[data-estrela]').hidden = opcao !== RECOMENDADA;
  escrever('[data-letra]', `Opção ${opcao.toUpperCase()}`);
  escrever('[data-nome]', dados.nome);
  escrever('[data-ideia]', dados.ideia);
  escrever('[data-origem]', dados.origem);
  escrever('[data-forte]', dados.forte);
  escrever('[data-fraco]', dados.fraco);
  return coluna;
}

function ajustarQuadros() {
  document.querySelectorAll('.quadro').forEach((quadro) => quadro.style.setProperty('--escala', quadro.clientWidth / LARGURA_DO_PALCO));
}

function ver(opcao) {
  vitrine.src = `index.html?variant=${opcao}&embutido=1`;
  document.querySelector('[data-vendo]').textContent = rotulo(opcao);
  document.querySelectorAll('[data-ver]').forEach((botao) => botao.setAttribute('aria-pressed', String(botao.dataset.ver === opcao)));
}

function ajustarAlturaDaVitrine() {
  try {
    vitrine.style.height = `${vitrine.contentDocument.documentElement.scrollHeight}px`;
  } catch (erro) {
    vitrine.style.height = '';
  }
}

function dizer(fase, texto) {
  estado.dataset.fase = fase;
  estado.textContent = texto;
}

function aoMarcar() {
  const marcada = new FormData(formulario).get('icone');
  if (!marcada) return;
  if (OPCOES[marcada]) ver(marcada);
  dizer('marcada', `Marcada: ${rotulo(marcada)}. Ainda não enviada.`);
}

function pedido(marcada, recado) {
  const escolha = OPCOES[marcada]
    ? `O dono escolheu o ícone ${rotulo(marcada)} (arquivo icone-${marcada}.svg) na issue 553.`
    : 'O dono não escolheu nenhuma das três opções de ícone da issue 553 e quer outra rodada.';
  return recado ? `${escolha} Recado do dono: ${recado}` : escolha;
}

function aoEnviar(evento) {
  evento.preventDefault();
  const dados = new FormData(formulario);
  const marcada = dados.get('icone');
  const recado = (dados.get('recado') || '').trim();
  if (!marcada) return;
  if (!window.lavish) {
    dizer('falhou', 'Esta página só envia a escolha quando é aberta pelo link do Lavish.');
    return;
  }
  window.lavish.queuePrompt(pedido(marcada, recado), {
    tag: 'choice',
    text: `Ícone: ${rotulo(marcada)}`,
    element: formulario,
    data: { question: 'icone-553', answer: marcada, recado },
  });
  window.lavish.sendQueuedPrompts();
  dizer('enviada', `Enviada: ${rotulo(marcada)}. Para trocar, marque outra e envie de novo.`);
}

document.querySelector('[data-colunas]').append(...ORDEM.map(montarColuna));
document.querySelectorAll('[data-ver]').forEach((botao) => botao.addEventListener('click', () => ver(botao.dataset.ver)));
formulario.addEventListener('change', aoMarcar);
formulario.addEventListener('submit', aoEnviar);
vitrine.addEventListener('load', ajustarAlturaDaVitrine);
window.addEventListener('resize', () => { ajustarQuadros(); ajustarAlturaDaVitrine(); });
ajustarQuadros();
ver(RECOMENDADA);
