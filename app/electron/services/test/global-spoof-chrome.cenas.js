'use strict';

const desktop = { id: 'desktop' };
const android = { id: 'pixel-8', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' };

const regional = {
  timezone: 'America/Sao_Paulo', language: 'pt-BR', lat: -23.55, lng: -46.63, utcOffset: -3,
  ip: '203.0.113.30', isp: 'Vivo', org: 'Telefonica Brasil S.A.', asn: 'AS18881',
  country: 'Brazil', countryCode: 'BR', region: 'Sao Paulo', city: 'Sao Paulo', gmtLabel: 'GMT-0300 (Brasilia Standard Time)',
};

const base = { timezone: 'Europe/Lisbon', locale: 'pt-PT' };
const textoLongo = `${'x'.repeat(500)} fim da saída`;

const abrir = (nome, extras = {}) => ({
  nome, plataforma: 'win32', registrarChrome: true, ajustes: { profile: 'Default', device: desktop, regional }, ...extras,
});
const comPerfil = (nome, perfil, extras = {}) => abrir(nome, { perfil: { ...base, ...perfil }, ajustes: { profile: 'profile_01', device: desktop, regional, ...extras.ajustes }, ...extras.cena });
const comRotacao = (nome, rotate) => abrir(nome, { y4mReal: true, ajustes: { profile: 'Default', device: desktop, regional, rotate } });
const comAudio = (nome, extras) => abrir(nome, extras);

module.exports = [
  abrir('mac: o pkill mata o Chrome órfão do spoof', { plataforma: 'darwin' }),
  abrir('mac: pkill sem processo para matar (status 1) não reclama', { plataforma: 'darwin', pkill: { status: 1 } }),
  abrir('mac: pkill com status 2 reclama e segue', { plataforma: 'darwin', pkill: { status: 2 } }),
  abrir('mac: pkill que não roda reclama com o motivo e segue', { plataforma: 'darwin', pkill: { error: { message: 'spawn pkill ENOENT' }, status: null } }),
  abrir('mac: a chamada do pkill que lança reclama e segue', { plataforma: 'darwin', falhas: { spawnSync: true } }),
  abrir('windows: o PowerShell mata o Chrome órfão do spoof'),
  abrir('windows: o PowerShell que falha reclama e segue', { falhas: { execSync: true } }),
  abrir('linux: a limpeza usa o PowerShell como no Windows', { plataforma: 'linux' }),

  abrir('sem clipe devolve o erro antes de gravar e converter', { semBuffer: true, y4mReal: true }),
  abrir('clipe que não grava devolve o motivo', { tempDirInexistente: true, y4mReal: true }),
  comRotacao('Y4M: sem rotação pedida', undefined),
  comRotacao('Y4M: rotação 0', 0),
  comRotacao('Y4M: rotação 90 gira uma vez', 90),
  comRotacao('Y4M: rotação 180 gira duas vezes', 180),
  comRotacao('Y4M: rotação 270 gira para o outro lado', 270),
  comRotacao('Y4M: rotação 45 não gira', 45),
  comRotacao('Y4M: rotação 90 em texto não gira', '90'),
  abrir('Y4M: o ffmpeg sai com código 1 e o erro mostra o fim da saída', { y4mReal: true, ffmpeg: { codigo: 1, stderr: textoLongo } }),
  abrir('Y4M: o ffmpeg sai com código 1 sem saída', { y4mReal: true, ffmpeg: { codigo: 1 } }),
  abrir('Y4M: o ffmpeg que não abre (evento de erro) devolve o motivo', { y4mReal: true, ffmpeg: { erro: 'ffmpeg sumiu' } }),
  abrir('Y4M: o spawn do ffmpeg que lança devolve o motivo', { y4mReal: true, falhas: { spawn: 'ffmpeg-falso' } }),
  comPerfil('Y4M: câmera de celular no perfil Android', { platform: 'android' }, { ajustes: { device: android }, cena: { y4mReal: true } }),
  comPerfil('Y4M: câmera do Mac no perfil Mac', { platform: 'mac', screenResolution: '1280x720' }, { cena: { y4mReal: true, plataforma: 'darwin' } }),

  comAudio('áudio: sem arquivo escolhido, o ffmpeg gera o WAV de ambiente e o PowerShell toca', { }),
  comAudio('áudio: o WAV de ambiente que já existe não é gerado de novo', { wavExistente: true }),
  comAudio('áudio no mac: o WAV de ambiente toca pelo afplay', { plataforma: 'darwin' }),
  comAudio('áudio no mac: o WAV que já existe toca pelo afplay', { plataforma: 'darwin', wavExistente: true }),
  comAudio('áudio: o arquivo escolhido existe e toca', { audio: { nome: 'meu audio.wav', existe: true } }),
  comAudio('áudio: o arquivo escolhido com apóstrofo é dobrado no comando do PowerShell', { audio: { nome: "o'audio.wav", existe: true } }),
  comAudio('áudio no mac: o arquivo escolhido toca pelo afplay', { plataforma: 'darwin', audio: { nome: 'meu audio.wav', existe: true } }),
  comAudio('áudio: o arquivo escolhido que não existe fica sem áudio e sem player', { audio: { nome: 'sumiu.wav', existe: false } }),
  comAudio('áudio: o ffmpeg do WAV que não abre deixa o Chrome sem áudio falso', { ffmpeg: { erro: 'ffmpeg sumiu' } }),
  comAudio('áudio: o player que não abre não derruba a abertura', { falhas: { spawn: 'powershell' } }),
  comAudio('áudio no mac: o afplay que não abre não derruba a abertura', { plataforma: 'darwin', falhas: { spawn: '/usr/bin/afplay' } }),
  comAudio('áudio: o player que dá erro depois de aberto é ignorado', { falhas: { erroDoPlayer: true } }),

  comPerfil('janela: no Mac maximizada e sem resolução própria abre maximizada', { platform: 'mac', windowMode: 'maximized' }),
  comPerfil('janela: no Mac maximizada com resolução própria não abre maximizada', { platform: 'mac', windowMode: 'maximized', screenResolution: '1440x900' }),
  comPerfil('janela: no Mac maximizada com 1920x1080 abre maximizada', { platform: 'mac', windowMode: 'maximized', screenResolution: '1920x1080' }),
  comPerfil('janela: no Mac sem modo maximizado não abre maximizada', { platform: 'mac' }),
  comPerfil('janela: no Linux sem resolução própria abre maximizada', { platform: 'linux' }),
  comPerfil('janela: no Windows com resolução própria não abre maximizada', { platform: 'windows', screenResolution: '1366x768' }),
  comPerfil('janela: no Android maximizado com 1920x1080 abre maximizada', { platform: 'android', windowMode: 'maximized', screenResolution: '1920x1080' }, { ajustes: { device: android } }),

  abrir('Chrome: abre solto, com o ambiente herdado e a depuração remota ligada'),
  abrir('Chrome: no mac abre com o grupo de processos solto e para pelo sinal', { plataforma: 'darwin' }),
  comPerfil('Chrome: o perfil pede o brave', { browser: 'brave' }),
  comPerfil('Chrome: o perfil pede o firefox', { browser: 'firefox' }),
  comPerfil('Chrome: o navegador pedido não existe e o erro diz qual', { browser: 'brave' }, { cena: { navegador: null } }),
  abrir('Chrome: sem nenhum navegador o erro fala do chrome', { navegador: null }),
  comPerfil('pasta do perfil: cria farm_profiles e a pasta do perfil', { platform: 'windows' }),
  comPerfil('pasta do perfil: a pasta que já existe fica como está', { platform: 'windows' }, { cena: { pastaExistente: 'profile_01' } }),
  comPerfil('pasta do perfil: a raiz farm_profiles que já existe não impede criar a pasta do perfil', { platform: 'windows' }, { cena: { raizDasPastasExistente: true } }),
  abrir('pasta do perfil: o Default também ganha a pasta'),
];
