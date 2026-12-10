'use strict';

const http = require('http');

const BANNER_RFB = /^RFB \d{3}\.\d{3}\n$/;

const TEXTO_DO_APARELHO = "document.getElementById('info').innerText";

const infoDecidida = (texto) => /Modelo:|nao visivel/.test(texto);

const BANNER_DO_VNC = `new Promise((resolver) => {
  const achado = [...document.scripts].map((s) => s.textContent).join('\\n').match(/"([0-9a-f]{64})"/);
  if (!achado) return resolver('a pagina nao traz o segredo');
  const ws = new WebSocket('ws://' + location.host + '/vnc?segredo=' + achado[1]);
  ws.binaryType = 'arraybuffer';
  const prazo = setTimeout(() => { ws.close(); resolver('a tela nao respondeu em 10 s'); }, 10000);
  ws.onmessage = (e) => { clearTimeout(prazo); ws.close(); resolver(new TextDecoder().decode(e.data)); };
  ws.onclose = (e) => { clearTimeout(prazo); resolver('fechado sem dados, codigo ' + e.code); };
})`;

const ehBannerDoVnc = (texto) => BANNER_RFB.test(String(texto));

const esperarOTexto = (seletor, prazoMs) => `new Promise((resolver) => {
  const inicio = Date.now();
  const olhar = () => {
    const texto = document.querySelector(${JSON.stringify(seletor)}).textContent;
    if (texto || Date.now() - inicio > ${prazoMs}) return resolver(texto || 'sem resposta em ${prazoMs / 1000} s');
    setTimeout(olhar, 200);
  };
  olhar();
})`;

const abrirNoIphone = (endereco) => `(() => {
  document.getElementById('shot').textContent = '';
  document.getElementById('url').value = ${JSON.stringify(endereco)};
  document.getElementById('btnOpen').click();
  return ${esperarOTexto('#shot', 15000)};
})()`;

const LISTAR_APPS = `(async () => {
  document.getElementById('apps').innerHTML = '';
  document.getElementById('btnApps').click();
  const texto = await ${esperarOTexto('#apps', 40000)};
  return { botoes: document.querySelectorAll('#apps button').length, texto: texto.slice(0, 200) };
})()`;

const paginaDeOutraOrigem = (portaDaPonte, endereco) => `<!DOCTYPE html><meta charset="utf-8"><title>outra origem</title><script>
const PONTE = 'http://127.0.0.1:${portaDaPonte}';
const enviar = (caminho) => fetch(PONTE + caminho, { method: 'POST', mode: 'no-cors' }).then(() => 'enviado', (e) => 'erro: ' + e.message);
const pelaImagem = (caminho) => new Promise((resolver) => { const img = new Image(); img.onload = img.onerror = () => resolver('enviado'); img.src = PONTE + caminho; });
const abrirOVnc = () => new Promise((resolver) => {
  const ws = new WebSocket('ws://127.0.0.1:${portaDaPonte}/vnc');
  ws.onopen = () => { ws.close(); resolver('aberto'); };
  ws.onerror = () => resolver('recusado');
  setTimeout(() => resolver('sem resposta'), 5000);
});
(async () => {
  const launch = await enviar('/api/launch?id=com.apple.mobilesafari');
  const open = await enviar('/api/open?url=' + encodeURIComponent(${JSON.stringify(endereco)}));
  const img = await pelaImagem('/api/launch?id=com.apple.mobilesafari&via=img');
  window.resultado = { launch, open, img, ws: await abrirOVnc() };
})();
</script>`;

function servidorDeOutraOrigem(portaDaPonte, endereco) {
  const pagina = paginaDeOutraOrigem(portaDaPonte, endereco);
  const servidor = http.createServer((pedido, resposta) => {
    resposta.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    resposta.end(pagina);
  });
  return new Promise((resolver) => servidor.listen(0, '127.0.0.1', () => resolver({ servidor, porta: servidor.address().port })));
}

const temPost = (pedidos) => pedidos.some((r) => r.metodo === 'POST');
const todosCom = (pedidos, codigo) => pedidos.every((r) => r.codigo === codigo);
const tudoRecusado = (pedidos) => pedidos.length >= 3 && temPost(pedidos) && todosCom(pedidos, 403);
const comSegredo = (pedidos) => pedidos.every((r) => r.caminho.includes('segredo='));
const tudoAceito = (pedidos) => pedidos.length > 0 && comSegredo(pedidos) && todosCom(pedidos, 200);

module.exports = { TEXTO_DO_APARELHO, infoDecidida, BANNER_DO_VNC, ehBannerDoVnc, abrirNoIphone, LISTAR_APPS, servidorDeOutraOrigem, tudoRecusado, tudoAceito };
