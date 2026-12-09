const parametros = new URLSearchParams(location.search);
const NOME = (parametros.get('nome') || '').trim() || '[NOME]';

function preencherNome() {
  document.title = NOME + ' · ' + (document.title.split('·').pop() || '').trim();
  document.querySelectorAll('[data-nome]').forEach((e) => { e.textContent = NOME; });
}

preencherNome();
