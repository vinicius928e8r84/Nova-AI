const parametros = new URLSearchParams(location.search);
const NOME = (parametros.get('nome') || '').trim() || '[NOME]';
const SUFIXO = NOME === '[NOME]' ? '' : `?nome=${encodeURIComponent(NOME)}`;
const TEMPO_DO_AVISO = 2600;
let relogioDoAviso = 0;

function preencherNome() {
  document.title = `${NOME} · ${document.title.split('·').pop().trim()}`;
  document.querySelectorAll('[data-nome]').forEach((e) => { e.textContent = NOME; });
}

function montarFundo() {
  if (!document.body.classList.contains('solta')) return;
  const fundo = document.createElement('iframe');
  fundo.className = 'fundo';
  fundo.tabIndex = -1;
  fundo.setAttribute('aria-hidden', 'true');
  fundo.src = `painel.html${SUFIXO}`;
  const veu = document.createElement('div');
  veu.className = 'veu';
  veu.dataset.volta = '';
  document.body.prepend(fundo, veu);
}

function voltarAoPainel() {
  location.href = `painel.html${SUFIXO}`;
}

function trocar(botao) {
  const alvo = botao.dataset.troca;
  const grupo = alvo.split(':')[0];
  document.querySelectorAll(`[data-troca^="${grupo}:"]`).forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.troca === alvo)); });
  document.querySelectorAll(`[data-quando^="${grupo}:"]`).forEach((p) => { p.hidden = p.dataset.quando !== alvo; });
}

function escolher(pilula) {
  const grupo = pilula.closest('.pilulas');
  if (grupo.hasAttribute('data-varias')) {
    pilula.setAttribute('aria-pressed', String(pilula.getAttribute('aria-pressed') !== 'true'));
    return;
  }
  grupo.querySelectorAll('.pilula').forEach((p) => { p.setAttribute('aria-pressed', String(p === pilula)); });
}

function dizer(texto) {
  const aviso = document.querySelector('.aviso');
  if (!aviso) return;
  aviso.textContent = `Protótipo · ${texto}`;
  aviso.classList.add('visivel');
  clearTimeout(relogioDoAviso);
  relogioDoAviso = setTimeout(() => { aviso.classList.remove('visivel'); }, TEMPO_DO_AVISO);
}

function aoClicar(evento) {
  const alvo = evento.target.closest('[data-volta], [data-troca], [data-diz], .pilulas .pilula');
  if (!alvo) return;
  if (alvo.hasAttribute('data-volta')) return voltarAoPainel();
  if (alvo.dataset.troca) return trocar(alvo);
  if (alvo.dataset.diz) return dizer(alvo.dataset.diz);
  return escolher(alvo);
}

function espelharRegua(evento) {
  const saida = evento.target.matches('input[type="range"]') && document.querySelector(`[data-valor-de="${evento.target.id}"]`);
  if (saida) saida.textContent = evento.target.value;
}

preencherNome();
montarFundo();
document.addEventListener('click', aoClicar);
document.addEventListener('input', espelharRegua);
document.addEventListener('keydown', (evento) => { if (evento.key === 'Escape') voltarAoPainel(); });
