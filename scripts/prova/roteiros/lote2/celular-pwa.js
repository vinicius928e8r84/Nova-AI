'use strict';

const path = require('path');
const { acharOAndroid, conferir, doApp, esperar, montarOServico, naoDeu, pastaDaEvidencia, prepararOAmbiente, terminar } = require('./comum');
const { abaDoEndereco, abrirNoChrome, adbDoAparelho, avaliar, esperarPor, fotografarOCelular, lerJson, listarAbas } = require('./chrome-celular');

const PORTA_DO_DEPURADOR = 19224;
const LER_O_PWA = 'JSON.stringify({ seguro: window.isSecureContext, manifesto: Boolean(document.querySelector("link[rel=manifest]")), campo: Boolean(document.getElementById("token-input")), campoPreenchido: Boolean(document.getElementById("token-input") && document.getElementById("token-input").value) })';
const CONECTAR = 'document.getElementById("connect-btn").click(); "clicado"';
const TROCAR_O_MODELO = 'const caixa = document.getElementById("model-select"); caixa.selectedIndex = caixa.options.length - 1; caixa.dispatchEvent(new Event("change")); caixa.value';
const ENVIAR = 'const campo = document.getElementById("message-input"); campo.value = "mensagem de prova do lote 2"; campo.dispatchEvent(new Event("input")); document.getElementById("send-btn").click(); "enviado"';
const SERVICE_WORKER = 'navigator.serviceWorker.getRegistration().then(registro => Boolean(registro))';

const aparecem = (eventos, nome) => eventos.filter(evento => evento.evento === nome);

async function lerOPwa(aba) {
  const lido = await avaliar(aba, LER_O_PWA);
  return JSON.parse(lido.value || '{}');
}

async function enviarAteChegar(aba, eventos) {
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    await avaliar(aba, ENVIAR);
    const chegou = await esperarPor(async () => aparecem(eventos, 'mobile-message').length > 0, 6000);
    if (chegou) return chegou;
  }
  return null;
}

async function provarOPwa(contexto) {
  const { acesso, adb, eventos, porta, token } = contexto;
  abrirNoChrome(adb, `http://localhost:${porta}/?token=${token}`);
  const aba = await abaDoEndereco(PORTA_DO_DEPURADOR, `localhost:${porta}`);
  if (!aba) return conferir('o Chrome do celular abre o PWA do acesso remoto', false, 'a aba não apareceu');
  await esperar(3000);
  const pagina = await lerOPwa(aba);
  conferir('o PWA abre no Chrome do celular, com manifesto e o token do link no campo', pagina.campo && pagina.manifesto && pagina.campoPreenchido, JSON.stringify({ ...pagina, campoPreenchido: pagina.campoPreenchido }));
  const registro = await avaliar(aba, SERVICE_WORKER);
  conferir('o service worker do PWA registra no celular (contexto seguro)', pagina.seguro === true && registro.value === true, `contexto seguro ${pagina.seguro}, service worker ${registro.value}`);
  await avaliar(aba, CONECTAR);
  const conectou = await esperarPor(async () => aparecem(eventos, 'client-connected').length > 0, 15000);
  conferir('o celular autentica com o token e o Nova vê client-connected', Boolean(conectou), `${aparecem(eventos, 'client-connected').length} evento(s), clientes ${acesso.connectedClients.size}`);
  if (!conectou) return;
  await avaliar(aba, TROCAR_O_MODELO);
  const mensagem = await enviarAteChegar(aba, eventos);
  conferir('trocar de modelo no celular chega ao Nova', aparecem(eventos, 'model-select').length > 0, `${aparecem(eventos, 'model-select').length} evento(s) model-select`);
  conferir('enviar uma mensagem pelo celular chega ao Nova', Boolean(mensagem), `${aparecem(eventos, 'mobile-message').length} evento(s) mobile-message`);
  fotografarOCelular(contexto.celular, contexto.id, path.join(pastaDaEvidencia(), 'celular-pwa.png'));
}

async function provarOAcessoRemoto() {
  prepararOAmbiente('celular-pwa');
  const celular = montarOServico();
  await celular.ensureTools(false);
  const aparelho = await acharOAndroid(celular);
  if (!aparelho) return naoDeu('PWA no celular', 'sem Android ligado');
  const adb = adbDoAparelho(celular, aparelho.id);
  const Acesso = doApp('remote-access');
  const acesso = new Acesso({ getPath: () => process.env.NOVA_USER_DATA });
  const eventos = [];
  acesso.setDesktopCallback((evento, dados) => eventos.push({ evento, dados }));
  process.env.NOVA_SMOKE_TEST = '0';
  const inicio = await acesso.start();
  process.env.NOVA_SMOKE_TEST = '1';
  conferir('o acesso remoto sobe sozinho', inicio.success === true, `porta ${inicio.port}`);
  const token = [...acesso.tokens.keys()][0];
  adb('reverse', `tcp:${inicio.port}`, `tcp:${inicio.port}`);
  adb('forward', `tcp:${PORTA_DO_DEPURADOR}`, 'localabstract:chrome_devtools_remote');
  const abertas = new Set((await listarAbas(PORTA_DO_DEPURADOR)).map(aba => aba.id));
  try {
    await provarOPwa({ acesso, adb, celular, eventos, id: aparelho.id, porta: inicio.port, token });
  } finally {
    for (const aba of await listarAbas(PORTA_DO_DEPURADOR)) if (!abertas.has(aba.id)) await lerJson(PORTA_DO_DEPURADOR, `/json/close/${aba.id}`);
    adb('forward', '--remove', `tcp:${PORTA_DO_DEPURADOR}`);
    adb('reverse', '--remove', `tcp:${inicio.port}`);
    await acesso.stop();
  }
}

terminar(provarOAcessoRemoto);
