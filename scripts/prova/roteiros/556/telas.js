'use strict';

const TAMANHOS = [
  { largura: 1920, altura: 1080 },
  { largura: 1280, altura: 800 },
];

const ABRIR_OS_AJUSTES = { seletor: 'button[title="Ajustes"]', mesmoEscondido: true };
const ABRIR_CRIAR_VIDEO = { botao: 'Envio com IA' };

const TELAS = [
  { nome: 'ajustes', passos: [ABRIR_OS_AJUSTES], mostra: ['Configuração do Encenario'] },
  { nome: 'ajustes-nucleo-pro', passos: [ABRIR_OS_AJUSTES, { botao: 'Núcleo Pro' }], mostra: ['Configuração do Encenario', 'Encenario — macOS local'] },
  { nome: 'ajustes-youtube', passos: [ABRIR_OS_AJUSTES, { botao: 'Automação do YouTube' }], mostra: ['Yeh key Encenario ko video', 'Se definido, o Encenario fará upload'] },
  { nome: 'ajustes-sobre', passos: [ABRIR_OS_AJUSTES, { botao: 'About' }], mostra: ['Configuração do Encenario', 'Encenario'] },
  { nome: 'criar-video', passos: [ABRIR_CRIAR_VIDEO], mostra: ['Criar vídeo com IA'] },
  { nome: 'criar-video-foto', passos: [ABRIR_CRIAR_VIDEO, { botao: 'Foto ➔ Vídeo' }, { rolarAte: 'Chave de API Kling AI' }], mostra: ['Criar vídeo com IA', 'Encenario Motion Engine (Grátis e Instantâneo)', 'deixe vazio para usar o Encenario Motion Engine'] },
  { nome: 'studio', passos: [{ botao: 'Nova Studio' }], mostra: ['Núcleo Pro'] },
  { nome: 'fazenda', passos: [{ botao: 'Fazenda de Navegadores' }], mostra: ['Fazenda de Navegadores'] },
];

const NOME_ANTIGO = /nova\s+(?:ai|studio|motion engine|pro core|automation)|configuração do nova|navegadores nova/i;

module.exports = { TAMANHOS, TELAS, NOME_ANTIGO };
