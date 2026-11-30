'use strict';

const { abrirRepasseSocks } = require('./global-spoof-repasse-socks');

const ESQUEMA_DO_CHROME = new Map([['socks5', 'socks5'], ['socks5h', 'socks5'], ['https', 'https']]);
const ESQUEMAS_SOCKS = new Set(['socks5', 'socks5h']);

const temSenha = (proxy) => Boolean(proxy.usuario && proxy.senha);
const precisaDeRepasse = (proxy) => Boolean(proxy.servidor) && ESQUEMAS_SOCKS.has(proxy.esquema) && temSenha(proxy);

function servidorParaOChrome({ esquema, servidor }) {
  const doChrome = ESQUEMA_DO_CHROME.get(esquema);
  return doChrome && servidor ? `${doChrome}://${servidor}` : servidor;
}

function fecharRepasseDoProxy(servico) {
  if (servico.repasseDoProxy) servico.repasseDoProxy.fechar();
  servico.repasseDoProxy = null;
}

async function abrirRepasseDoPerfil(servico, proxy) {
  const repasse = await abrirRepasseSocks(proxy);
  servico.repasseDoProxy = repasse;
  return { servidor: `http://127.0.0.1:${repasse.porta}`, usuario: '', senha: '' };
}

async function prepararProxyDoChrome(servico, proxy) {
  fecharRepasseDoProxy(servico);
  if (!precisaDeRepasse(proxy)) return { proxy: { ...proxy, servidor: servidorParaOChrome(proxy) } };
  try {
    return { proxy: await abrirRepasseDoPerfil(servico, proxy) };
  } catch (erro) {
    return { falha: { success: false, error: `Não consegui abrir o repasse local do proxy SOCKS5: ${erro.message}` } };
  }
}

module.exports = { prepararProxyDoChrome, fecharRepasseDoProxy };
