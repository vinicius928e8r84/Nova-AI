const parametros = new URLSearchParams(location.search);
const OPCOES = ['a', 'b', 'c'];
const DURACAO_DA_ABERTURA = 2000;

function opcaoPedida() {
  const pedida = (parametros.get('variant') || '').toLowerCase();
  return OPCOES.includes(pedida) ? pedida : 'a';
}

function porMarca() {
  const arquivo = `marca-${opcaoPedida()}.svg`;
  document.querySelectorAll('[data-marca]').forEach((imagem) => { imagem.src = arquivo; });
}

function mostrarPainel() {
  document.body.classList.remove('fase-abertura');
  document.body.classList.add('fase-painel');
}

const CENAS = {
  painel: () => { document.body.classList.add('cena-fixa'); mostrarPainel(); },
  abertura: () => document.body.classList.add('abertura-parada'),
  'abertura-rodando': () => {},
  completa: () => setTimeout(mostrarPainel, DURACAO_DA_ABERTURA),
};

porMarca();
(CENAS[parametros.get('cena')] || CENAS.completa)();
