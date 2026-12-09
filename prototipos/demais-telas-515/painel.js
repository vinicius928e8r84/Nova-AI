const FERRAMENTAS = {
  'envio-com-ia': { rotulo: 'Criar vídeo com IA', faz: 'O roteiro vira vídeo narrado, pronto para publicar.', dentro: ['Criador de IA', 'Foto → Vídeo', 'Recortador Seguro', 'Mesclador de Vídeos'], tela: 'criar-video' },
  'nova-studio': { rotulo: 'Studio', comNome: true, faz: 'Gerador de vídeo por IA numa janela própria.', dentro: ['Janela do gerador (Nova Pro Core)'], tela: 'studio' },
  'camera-virtual': { rotulo: 'Câmera Virtual', faz: 'Um vídeo ou foto entra no lugar da câmera.', dentro: ['Enviar vídeo', 'Controles ao vivo', 'Webcam do PC', 'Leitura por QR no celular'], tela: 'camera-virtual' },
  'cam-live': { rotulo: 'CAM LIVE', faz: 'Cenas montadas no PC e transmitidas para o iPhone.', dentro: ['Cenas', 'Áudio', 'Transmitir para o iPhone'], tela: 'cam-live' },
  'ponte-de-camera': { rotulo: 'Ponte de Câmera', faz: 'A câmera vai do celular para o PC e do PC para o celular.', dentro: ['Celular → PC', 'PC → Celular', 'Wi-Fi local direto'], tela: 'ponte-de-camera' },
  'controle-do-celular': { rotulo: 'Controle do Celular', faz: 'iPhone e Android na mão: toque, apps, identidade e câmera.', dentro: ['Dispositivos', 'Controles', 'Aplicativos', 'Navegador', 'Identidade simulada', 'Sequestro de câmera'], tela: 'controle-do-celular' },
  'fazenda-de-navegadores': { rotulo: 'Fazenda de Navegadores', faz: 'Vários perfis de navegador executando a mesma ação.', dentro: ['Controle da fazenda', 'Painel de perfis', 'Registros ao vivo'], tela: 'fazenda' },
  'ajustes': { rotulo: 'Ajustes', faz: 'Chaves de API, licença, YouTube e sobre.', dentro: ['Geral', 'API', 'Núcleo Pro', 'Automação do YouTube', 'Sobre'], tela: 'ajustes' },
};

const parametros = new URLSearchParams(location.search);
const NOME = (parametros.get('nome') || '').trim() || '[NOME]';
const SUFIXO = NOME === '[NOME]' ? '' : `?nome=${encodeURIComponent(NOME)}`;

function rotuloDe(id) {
  const f = FERRAMENTAS[id];
  return f.comNome ? `${NOME} ${f.rotulo}` : f.rotulo;
}

function preencherNome() {
  document.title = NOME;
  document.querySelectorAll('[data-nome]').forEach((e) => { e.textContent = NOME; });
  document.querySelectorAll('[data-rotulo]').forEach((e) => { e.textContent = rotuloDe(e.dataset.rotulo); });
  document.querySelectorAll('[data-faz]').forEach((e) => { e.textContent = FERRAMENTAS[e.dataset.faz].faz; });
  document.querySelectorAll('[data-dentro]').forEach((e) => { e.textContent = FERRAMENTAS[e.dataset.dentro].dentro.join('  ·  '); });
}

function abrirTela(id) {
  location.href = `tela-${FERRAMENTAS[id].tela}.html${SUFIXO}`;
}

preencherNome();
document.addEventListener('click', (evento) => {
  const alvo = evento.target.closest('[data-abre]');
  if (alvo) abrirTela(alvo.dataset.abre);
});
