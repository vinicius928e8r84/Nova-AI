let tamanhoEscolhido = '1920x1080';

function trocarTamanho(tamanho) {
  tamanhoEscolhido = tamanho;
  document.querySelectorAll('[data-captura]').forEach((imagem) => { imagem.src = `${imagem.dataset.captura}-${tamanho}.png`; });
}

document.querySelectorAll('input[name="tam"]').forEach((radio) => {
  radio.addEventListener('change', () => trocarTamanho(radio.value));
});
trocarTamanho(tamanhoEscolhido);

document.querySelectorAll('[data-visor]').forEach((botao) => {
  botao.addEventListener('click', () => {
    window.open(`visor.html?variant=${botao.dataset.visor}&tam=${tamanhoEscolhido.split('x')[0]}`, '_blank');
  });
});

function respostaDe(formulario) {
  const dados = new FormData(formulario);
  const partes = [];
  for (const [campo, valor] of dados.entries()) {
    const texto = String(valor).trim();
    if (texto) partes.push(`${campo}: ${texto}`);
  }
  return partes;
}

document.querySelectorAll('form.pergunta').forEach((formulario) => {
  formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();
    const pergunta = formulario.dataset.lavishQuestion;
    const titulo = formulario.querySelector('h3').textContent.trim();
    const partes = respostaDe(formulario);
    const aviso = formulario.querySelector('.guardado');
    if (!partes.length) { aviso.textContent = 'Marque uma opção ou escreva algo antes de guardar.'; return; }
    const texto = `${titulo} → ${partes.join(' | ')}`;
    if (window.lavish && window.lavish.queuePrompt) {
      window.lavish.queuePrompt(texto, { tag: 'resposta', text: texto, element: formulario, queueKey: pergunta, data: { pergunta, resposta: partes } });
      aviso.textContent = 'Guardada. Falta apertar "Send to Agent", no canto de baixo à direita.';
    } else {
      aviso.textContent = `Página aberta fora do Lavish. Copie e mande no chat: ${texto}`;
    }
  });
});
