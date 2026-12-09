const FERRAMENTAS = {
  'envio-com-ia': { rotulo: 'Criar vídeo com IA', hoje: 'Envio com IA · Upload de Vídeo por IA', faz: 'O roteiro vira vídeo narrado, pronto para publicar.', dentro: ['Criador de IA', 'Foto → Vídeo', 'Recortador Seguro', 'Mesclador de Vídeos'], janela: 'cheia' },
  'nova-studio': { rotulo: 'Studio', comNome: true, hoje: 'Nova Studio', faz: 'Gerador de vídeo por IA numa janela própria.', dentro: ['Janela do gerador (Nova Pro Core)'], janela: 'solta', aviso: 'O conteúdo desta janela é uma página externa que só carrega dentro do app.' },
  'camera-virtual': { rotulo: 'Câmera Virtual', hoje: 'Câmera Virtual · Câmera Falsa', faz: 'Um vídeo ou foto entra no lugar da câmera.', dentro: ['Enviar vídeo', 'Controles ao vivo', 'Webcam do PC', 'Leitura por QR no celular'], janela: 'solta' },
  'cam-live': { rotulo: 'CAM LIVE', hoje: 'CAM LIVE', faz: 'Cenas montadas no PC e transmitidas para o iPhone.', dentro: ['Cenas', 'Áudio', 'Transmitir para o iPhone'], janela: 'solta' },
  'ponte-de-camera': { rotulo: 'Ponte de Câmera', hoje: 'Ponte de Câmera Móvel · Ponte de Câmera ao Vivo', faz: 'A câmera vai do celular para o PC e do PC para o celular.', dentro: ['Celular → PC', 'PC → Celular', 'Wi-Fi local direto'], janela: 'solta' },
  'controle-do-celular': { rotulo: 'Controle do Celular', hoje: 'Controle do Celular', faz: 'iPhone e Android na mão: toque, apps, identidade e câmera.', dentro: ['Dispositivos', 'Controles', 'Aplicativos', 'Navegador', 'Identidade simulada', 'Sequestro de câmera'], janela: 'solta' },
  'gravacao-de-tela': { rotulo: 'Gravação de Tela', hoje: 'Gravação de Tela', faz: 'Grava a tela em 1080p ou 720p, com áudio do sistema ou microfone.', dentro: ['Fonte', 'Qualidade', 'Áudio'], janela: 'solta' },
  'baixador': { rotulo: 'Baixador', hoje: 'Baixador Nova · Baixador', faz: 'Baixa vídeo ou MP3 a partir de um link.', dentro: ['Um item ou playlist', 'Monitor da área de transferência'], janela: 'solta' },
  'estudio-de-fotos': { rotulo: 'Estúdio de Fotos', hoje: 'Estúdio de Fotos · Estúdio de Foto', faz: 'Editor de imagem: recorte, perspectiva, texto, borracha e filtros.', dentro: ['Recortar', 'Perspectiva', 'Texto', 'Borracha mágica', 'Filtros'], janela: 'solta' },
  'fazenda-de-navegadores': { rotulo: 'Fazenda de Navegadores', hoje: 'Fazenda de Navegadores', faz: 'Vários perfis de navegador executando a mesma ação.', dentro: ['Controle da fazenda', 'Painel de perfis', 'Registros ao vivo'], janela: 'cheia' },
  'sinais-de-negociacao': { rotulo: 'Sinais de Negociação', hoje: 'Sinais de Negociação · Sinais de Trade', faz: 'Sinais técnicos de mercado: spot, futuros e scalping.', dentro: ['Spot', 'Futuros', 'Scalping'], janela: 'cheia' },
  'ajustes': { rotulo: 'Ajustes', hoje: 'Central de Controle (escondida acima de 768 px de largura)', faz: 'Chaves de API, licença, YouTube e sobre.', dentro: ['Geral', 'API', 'Núcleo Pro', 'Automação do YouTube', 'Sobre'], janela: 'solta' },
};

const parametros = new URLSearchParams(location.search);
const NOME = (parametros.get('nome') || '').trim() || '[NOME]';
const DURACAO_DA_ABERTURA = 3200;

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

function mostrarPainel() {
  document.body.classList.remove('fase-abertura');
  document.body.classList.add('fase-painel');
}

function rodarAbertura() {
  if (parametros.get('pular') === '1') return mostrarPainel();
  if (parametros.get('parar') === '1') return document.body.classList.add('abertura-parada');
  const abertura = document.getElementById('abertura');
  const temporizador = setTimeout(mostrarPainel, DURACAO_DA_ABERTURA);
  abertura.addEventListener('click', () => { clearTimeout(temporizador); mostrarPainel(); });
}

function fecharTela() {
  const aberta = document.getElementById('tela-atual');
  if (aberta) aberta.remove();
}

function abrirTela(id) {
  fecharTela();
  const f = FERRAMENTAS[id];
  const tela = document.createElement('div');
  tela.id = 'tela-atual';
  tela.className = `tela-atual tela-${f.janela}`;
  tela.innerHTML = `<div class="tela-faixa"><button type="button" class="tela-voltar">← Voltar ao painel</button><span><b>${rotuloDe(id)}</b> · tela de hoje, sem mudança neste rebranding${f.aviso ? ` · ${f.aviso}` : ''}</span></div><div class="tela-moldura"><img src="telas/${id}.jpg" alt="Tela atual: ${f.rotulo}"></div>`;
  tela.addEventListener('click', (evento) => { if (evento.target.tagName !== 'IMG') fecharTela(); });
  document.body.appendChild(tela);
}

function ligarCliques() {
  document.addEventListener('click', (evento) => {
    const alvo = evento.target.closest('[data-abre]');
    if (alvo) abrirTela(alvo.dataset.abre);
  });
  document.addEventListener('keydown', (evento) => { if (evento.key === 'Escape') fecharTela(); });
}

preencherNome();
ligarCliques();
rodarAbertura();
