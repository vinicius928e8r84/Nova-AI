'use strict';

const CASA = '/casa/usuario';
const EMPACOTADA = '/recursos/browsers';
const DESENVOLVIMENTO = '/projeto/browsers';
const PROGRAMAS = 'C:/Program Files';
const PROGRAMAS_X86 = 'C:/Program Files (x86)';

const chrome = {
  embutido: (base) => `${base}/chrome/chrome.exe`,
  programas: `${PROGRAMAS}/Google/Chrome/Application/chrome.exe`,
  programasX86: `${PROGRAMAS_X86}/Google/Chrome/Application/chrome.exe`,
  usuario: `${CASA}/AppData/Local/Google/Chrome/Application/chrome.exe`,
};
const brave = {
  embutido: (base) => `${base}/brave/brave.exe`,
  programas: `${PROGRAMAS}/BraveSoftware/Brave-Browser/Application/brave.exe`,
  programasX86: `${PROGRAMAS_X86}/BraveSoftware/Brave-Browser/Application/brave.exe`,
  usuario: `${CASA}/AppData/Local/BraveSoftware/Brave-Browser/Application/brave.exe`,
};
const vivaldi = {
  embutido: (base) => `${base}/vivaldi/vivaldi.exe`,
  programas: `${PROGRAMAS}/Vivaldi/Application/vivaldi.exe`,
  programasX86: `${PROGRAMAS_X86}/Vivaldi/Application/vivaldi.exe`,
  usuario: `${CASA}/AppData/Local/Vivaldi/Application/vivaldi.exe`,
};
const firefox = {
  embutido: (base) => `${base}/firefox/firefox.exe`,
  programas: `${PROGRAMAS}/Mozilla Firefox/firefox.exe`,
  programasX86: `${PROGRAMAS_X86}/Mozilla Firefox/firefox.exe`,
  usuario: `${CASA}/AppData/Local/Mozilla Firefox/firefox.exe`,
};

const noWindows = (nome, extras) => ({ nome, plataforma: 'win32', ...extras });
const noMac = (nome, extras) => ({ nome, plataforma: 'darwin', ...extras });

module.exports = [
  noWindows('chrome: nada existe, na pasta de desenvolvimento', { escolha: 'chrome' }),
  noWindows('chrome empacotado: acha na pasta de navegadores do app', { escolha: 'chrome', empacotado: true, existentes: [chrome.embutido(EMPACOTADA)] }),
  noWindows('chrome: acha em Arquivos de Programas', { escolha: 'chrome', existentes: [chrome.programas] }),
  noWindows('chrome: acha em Arquivos de Programas (x86)', { escolha: 'chrome', existentes: [chrome.programasX86] }),
  noWindows('chrome: acha na pasta do usuário', { escolha: 'chrome', existentes: [chrome.usuario] }),
  noWindows('chrome: o primeiro da lista que existe vence', { escolha: 'chrome', existentes: [chrome.usuario, chrome.programasX86, chrome.embutido(DESENVOLVIMENTO)] }),
  noWindows('chrome sem escolha usa o chrome', { existentes: [chrome.programas] }),
  noWindows('sem app, a pasta de navegadores é a do diretório atual', { escolha: 'chrome', semApp: true, existentes: [chrome.embutido(DESENVOLVIMENTO)] }),
  noWindows('brave pedido e só o brave existe', { escolha: 'brave', existentes: [brave.programas] }),
  noWindows('brave pedido: acha na pasta do usuário', { escolha: 'brave', existentes: [brave.usuario] }),
  noWindows('brave pedido: acha em Arquivos de Programas (x86)', { escolha: 'brave', existentes: [brave.programasX86] }),
  noWindows('brave pedido, só o chrome existe: cai no chrome', { escolha: 'brave', existentes: [chrome.programas] }),
  noWindows('brave pedido, só o vivaldi e o firefox existem: o vivaldi vem antes', { escolha: 'brave', existentes: [firefox.programas, vivaldi.programas] }),
  noWindows('vivaldi pedido: a pasta do usuário vem antes de Arquivos de Programas', { escolha: 'vivaldi', existentes: [vivaldi.programas, vivaldi.usuario] }),
  noWindows('vivaldi pedido: acha em Arquivos de Programas (x86)', { escolha: 'vivaldi', existentes: [vivaldi.programasX86] }),
  noWindows('vivaldi pedido: acha na pasta de navegadores do app', { escolha: 'vivaldi', empacotado: true, existentes: [vivaldi.embutido(EMPACOTADA)] }),
  noWindows('firefox pedido: acha em Arquivos de Programas', { escolha: 'firefox', existentes: [firefox.programas] }),
  noWindows('firefox pedido: acha na pasta do usuário', { escolha: 'firefox', existentes: [firefox.usuario] }),
  noWindows('firefox pedido e só o brave existe: cai no brave', { escolha: 'firefox', existentes: [brave.programas] }),
  noWindows('firefox pedido e nada existe', { escolha: 'firefox' }),
  noWindows('navegador desconhecido cai no chrome', { escolha: 'edge', existentes: [chrome.programas] }),
  noWindows('navegador desconhecido e nada existe', { escolha: 'edge' }),
  noWindows('farm: o chrome do farm existe e as pastas nem são olhadas', { escolha: 'chrome', farm: { chrome: '/farm/chrome.exe' }, existentes: ['/farm/chrome.exe', chrome.programas] }),
  noWindows('farm: o caminho do farm não existe e cai nas pastas', { escolha: 'chrome', farm: { chrome: '/farm/chrome.exe' }, existentes: [chrome.programas] }),
  noWindows('farm sem caminho cai nas pastas', { escolha: 'chrome', farm: {}, existentes: [chrome.usuario] }),
  noWindows('farm: o brave do farm vence as pastas', { escolha: 'brave', farm: { brave: '/farm/brave.exe' }, existentes: ['/farm/brave.exe', brave.programas] }),
  noWindows('farm: o brave pedido falta no farm e nas pastas, o chrome do farm existe', { escolha: 'brave', farm: { chrome: '/farm/chrome.exe' }, existentes: ['/farm/chrome.exe'] }),
  noWindows('farm: o brave das pastas vem antes do chrome do farm', { escolha: 'brave', farm: { chrome: '/farm/chrome.exe' }, existentes: ['/farm/chrome.exe', brave.programas] }),
  noWindows('farm com todos os caminhos e nenhum existe', { escolha: 'vivaldi', farm: { chrome: '/farm/c', brave: '/farm/b', vivaldi: '/farm/v', firefox: '/farm/f' } }),
  noWindows('farm: navegador desconhecido não consulta o farm para o pedido', { escolha: 'edge', farm: { chrome: '/farm/chrome.exe' }, existentes: ['/farm/chrome.exe'] }),
  noWindows('farm: o firefox do farm é o último da reserva', { escolha: 'chrome', farm: { firefox: '/farm/firefox.exe' }, existentes: ['/farm/firefox.exe'] }),
  { nome: 'linux usa as listas do Windows', plataforma: 'linux', escolha: 'chrome', existentes: [chrome.programas] },
  noMac('mac delega ao mac-native com o chrome', { escolha: 'chrome', mac: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }),
  noMac('mac delega ao mac-native com o brave', { escolha: 'brave', mac: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser' }),
  noMac('mac sem escolha pede o chrome', { mac: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }),
  noMac('mac sem navegador devolve null', { escolha: 'chrome' }),
  noMac('mac não consulta o farm nem as pastas do Windows', { escolha: 'chrome', farm: { chrome: '/farm/chrome.exe' }, existentes: ['/farm/chrome.exe'], mac: '/mac/chrome' }),
  noWindows('detectDriver acha o chrome', { detectar: true, existentes: [chrome.programas] }),
  noWindows('detectDriver sem navegador', { detectar: true }),
  noMac('detectDriver no mac', { detectar: true, mac: '/mac/chrome' }),
];
