'use strict';

const TAMANHOS = [{ largura: 1920, altura: 1080 }, { largura: 1280, altura: 800 }];
const FUNDO_DO_PALCO = 'rgb(11, 11, 13)';

const LIDOS = {
  motor: 'chave-do-motor-da-prova',
  youtube: 'chave-do-youtube-da-prova',
  segredo: '{"installed":{"client_id":"cliente-da-prova"}}',
  versao: '9.8.7',
  sistema: 'darwin-da-prova',
};

const ESCRITOS = {
  url: 'https://youtube.com/watch?v=prova563',
  comentario: 'comentário da prova',
  lote: '5',
  motor: 'chave-do-motor-nova-da-prova',
  youtube: 'chave-do-youtube-nova-da-prova',
  segredo: '{"installed":{"client_id":"novo"}}',
  video: '~/Videos/video-da-prova.mp4',
};

const CAMPOS = {
  url: 'https://youtube.com/watch?v=...',
  comentario: 'Vídeo incrível! 🔥',
  lote: 'Lote Simultâneo',
  motor: 'PROVISIONED_ENDPOINT',
  youtube: 'Digite sua Chave de API do Gemini...',
  segredo: 'Cole aqui o conteúdo JSON bruto do client_secret.json...',
};

const ABAS_DA_FAZENDA = [
  { aba: 'Controle da fazenda', campos: [CAMPOS.url, CAMPOS.lote, 'Intervalo de Lançamento (s)', 'Atraso da Ação (s)'], botoes: ['Assistir', 'Curtir', 'Inscrever', 'Comentar', 'Compartilhar', 'Profile-01', 'Abrir Navegador de Login', 'Ajustes do Perfil', 'Todos', 'Nenhum', 'Iniciar fazenda', 'Cópia de segurança', 'Restaurar', '← Painel'] },
  { aba: 'Painel de perfis', campos: [], botoes: ['Adicionar perfil', '+ Set proxy', 'Abrir navegador de login', 'Ajustes de impressão digital', 'Testar proxy (ping)', 'Excluir', 'Cópia de segurança', 'Restaurar', '← Painel'] },
  { aba: 'Registros ao Vivo', campos: [], botoes: ['Limpar', 'Cópia de segurança', 'Restaurar', '← Painel'] },
];

const ABAS_DOS_AJUSTES = [
  { aba: 'general', mostra: ['Perfil Principal', 'Compilação da Plataforma', `v${LIDOS.versao}`, 'Kernel do Host', LIDOS.sistema], campos: [], botoes: ['← Painel', 'Sair'] },
  { aba: 'api', mostra: ['Chaves de Segurança', 'Chave do Motor Gemini'], campos: [CAMPOS.motor], botoes: ['Atualizar Registros', '← Painel', 'Sair'] },
  { aba: 'Núcleo Pro', mostra: ['Encenario — macOS local', 'Esta versão local não exige chave de ativação.'], campos: [], botoes: ['← Painel', 'Sair'] },
  { aba: 'Automação do YouTube', mostra: ['Configurar Chaves de API de Upload Automático', 'Vídeo de Destino', 'Miniatura Personalizada'], campos: [CAMPOS.youtube, CAMPOS.segredo], botoes: ['Setup Guide / Tareeqa', 'Escolher Vídeo', 'Escolher Miniatura', 'INICIAR UPLOAD DO YOUTUBE AGORA', 'Salvar Configuração do YouTube', '← Painel', 'Sair'] },
  { aba: 'about', mostra: ['Encenario', `v${LIDOS.versao}`, 'Status do Host', 'Ativo', 'SYRA_V2'], campos: [], botoes: ['← Painel', 'Sair'] },
];

const PEDIDOS_ESPERADOS = [
  { canal: 'save-gemini-token', argumentos: [ESCRITOS.motor] },
  { canal: 'select-media-file', argumentos: ['video'] },
  { canal: 'save-youtube-settings', argumentos: [{ geminiKey: ESCRITOS.youtube, clientSecret: ESCRITOS.segredo, selectedVideoPath: ESCRITOS.video, selectedThumbnailPath: '' }] },
  { canal: 'run-youtube-pipeline', argumentos: [{ videoPath: ESCRITOS.video, thumbnailPath: '' }] },
];

module.exports = { TAMANHOS, FUNDO_DO_PALCO, LIDOS, ESCRITOS, CAMPOS, ABAS_DA_FAZENDA, ABAS_DOS_AJUSTES, PEDIDOS_ESPERADOS };
