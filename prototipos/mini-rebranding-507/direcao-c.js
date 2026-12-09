const itens = [...document.querySelectorAll('[data-item]')];
let escolhido = 0;

function grupoDe(botao) {
  let anterior = botao.previousElementSibling;
  while (anterior && anterior.tagName !== 'H2') anterior = anterior.previousElementSibling;
  return anterior ? anterior.textContent : '';
}

function escolher(indice) {
  escolhido = (indice + itens.length) % itens.length;
  const botao = itens[escolhido];
  const id = botao.dataset.item;
  const ferramenta = FERRAMENTAS[id];
  itens.forEach((item) => item.classList.toggle('escolhido', item === botao));
  document.getElementById('f-numero').textContent = `${String(escolhido + 1).padStart(2, '0')} / ${itens.length}`;
  document.getElementById('f-grupo').textContent = grupoDe(botao);
  document.getElementById('f-nome').textContent = rotuloDe(id);
  document.getElementById('f-faz').textContent = ferramenta.faz;
  document.getElementById('f-dentro').innerHTML = ferramenta.dentro.map((parte) => `<li>${parte}</li>`).join('');
  document.getElementById('f-abrir').dataset.abre = id;
  document.getElementById('f-previa').src = `telas/${id}.jpg`;
}

itens.forEach((item, indice) => {
  item.addEventListener('mouseenter', () => escolher(indice));
  item.addEventListener('focus', () => escolher(indice));
});

document.addEventListener('keydown', (evento) => {
  if (document.getElementById('tela-atual')) return;
  if (evento.key === 'ArrowDown') { evento.preventDefault(); escolher(escolhido + 1); }
  if (evento.key === 'ArrowUp') { evento.preventDefault(); escolher(escolhido - 1); }
  if (evento.key === 'Enter') abrirTela(itens[escolhido].dataset.item);
});

function aplicarTema(tema) {
  document.documentElement.classList.toggle('tinta', tema === 'tinta');
}

document.getElementById('trocar-tema').addEventListener('click', () => {
  aplicarTema(document.documentElement.classList.contains('tinta') ? 'papel' : 'tinta');
});

aplicarTema(parametros.get('tema'));
escolher(0);
