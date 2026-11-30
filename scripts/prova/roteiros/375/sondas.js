'use strict';

const aplicar = (pedido) => `window.electronAPI.invoke('spoofer:apply-language', ${JSON.stringify({ deviceId: 'ios-1', ...pedido })})`;

module.exports = [
  ['language sem confirmar', aplicar({ language: 'pt-BR', locale: 'pt_BR', respring: false })],
  ['language inválido', aplicar({ language: 'x' })],
  ['sem language', aplicar({})],
  ['domínio inválido', aplicar({ language: 'pt-BR', domain: '../../etc/passwd' })],
  ['o nome antigo tag', aplicar({ tag: 'pt-BR' })],
  ['o canal alias set-language', "window.electronAPI.invoke('spoofer:set-language', { language: 'pt-BR' })"],
];
