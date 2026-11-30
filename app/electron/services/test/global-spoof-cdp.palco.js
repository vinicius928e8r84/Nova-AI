'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { marcarCaminhos } = require('./caminhos-do-palco');

const impressao = (texto) => ({
  bytes: Buffer.byteLength(texto),
  sha256: crypto.createHash('sha256').update(texto).digest('hex'),
});

const copiar = (valor) => (valor === undefined ? undefined : JSON.parse(JSON.stringify(valor)));

function resumirParametros(params) {
  if (!params || typeof params.source !== 'string') return copiar(params);
  return { ...copiar(params), source: impressao(params.source) };
}

function respostaDoEvaluate(config, avaliadas) {
  const respostas = config.emails || [null];
  const resposta = respostas[Math.min(avaliadas, respostas.length) - 1];
  if (resposta && resposta.erro) throw new Error(resposta.erro);
  if (resposta && resposta.semResultado) return {};
  return { result: { value: resposta } };
}

function falhaDaChamada(config, restantes, nome) {
  const previsto = restantes.get(nome);
  if (previsto === undefined) return;
  if (previsto !== true) restantes.set(nome, previsto - 1);
  if (previsto === true || previsto > 0) throw new Error(`${nome} falhou`);
}

function clienteDoCdp(config) {
  const restantes = new Map(Object.entries(config.falhas || {}));
  const cliente = { chamadas: [], ouvintes: {}, ligado: false, avaliadas: 0 };
  const chamar = (nome, params, sessao) => {
    const registro = { chamada: nome, params: resumirParametros(params) };
    if (sessao !== undefined) registro.sessao = sessao;
    cliente.chamadas.push(registro);
    falhaDaChamada(config, restantes, nome);
  };
  cliente.on = (evento, ouvinte) => { cliente.chamadas.push({ chamada: 'on', evento }); cliente.ouvintes[evento] = ouvinte; };
  cliente.send = async (metodo, params, sessao) => { chamar(metodo, params, sessao); return {}; };
  cliente.close = () => { cliente.chamadas.push({ chamada: 'close' }); };
  cliente.Browser = { grantPermissions: async (params) => chamar('Browser.grantPermissions', params) };
  cliente.Fetch = {
    authRequired(tratador) { cliente.chamadas.push({ chamada: 'Fetch.authRequired' }); cliente.autenticar = tratador; },
    requestPaused(tratador) { cliente.chamadas.push({ chamada: 'Fetch.requestPaused' }); cliente.pausado = tratador; },
  };
  cliente.Target = { setAutoAttach: async (params) => { cliente.ligado = true; chamar('Target.setAutoAttach', params); } };
  cliente.Runtime = {
    evaluate: async (params) => {
      cliente.avaliadas++;
      cliente.chamadas.push({ chamada: 'Runtime.evaluate', expressao: impressao(params.expression), returnByValue: params.returnByValue });
      return respostaDoEvaluate(config, cliente.avaliadas);
    },
  };
  return cliente;
}

function janelaFalsa(palco, config) {
  if (!config.janela) return null;
  return {
    isDestroyed: () => config.janela === 'destruida',
    webContents: { send: (canal, dados) => { palco.janela.push({ canal, dados: copiar(dados) }); } },
  };
}

function trocarRelogio(palco, config) {
  const original = { setInterval: global.setInterval, clearInterval: global.clearInterval, setTimeout: global.setTimeout };
  global.setInterval = (funcao, intervalo) => { palco.intervalos.push({ funcao, intervalo, limpo: 0 }); return palco.intervalos.length; };
  global.clearInterval = (id) => { if (palco.intervalos[id - 1]) palco.intervalos[id - 1].limpo++; };
  if (config.conexaoFalha) global.setTimeout = (funcao, intervalo, ...resto) => original.setTimeout(funcao, 0, ...resto);
  return () => Object.assign(global, original);
}

const MENSAGENS_DO_CDP = /^\[GlobalSpoof\] (Connecting to Chrome CDP|Detected email|Chrome CDP disconnected|Setting up proxy auth|Proxy Auth required|Fetch\.|CDP |Stopping Chrome)/;

const esperarUmPouco = () => new Promise((resolve) => setImmediate(resolve));

async function esperarAte(condicao) {
  for (let tentativa = 0; tentativa < 500 && !condicao(); tentativa++) await new Promise((resolve) => setTimeout(resolve, 10));
  if (!condicao()) throw new Error('o CDP falso não terminou a ligação a tempo');
}

const PASSOS = {
  anexar: (contexto, alvo) => contexto.cliente.ouvintes['Target.attachedToTarget'](alvo),
  desanexar: (contexto, sessionId) => contexto.cliente.ouvintes['Target.detachedFromTarget']({ sessionId }),
  autenticar: (contexto, { params, sessao }) => contexto.cliente.autenticar(params, sessao),
  pausar: (contexto, { params, sessao }) => contexto.cliente.pausado(params, sessao),
  tique: (contexto, numero) => contexto.palco.intervalos[numero].funcao(),
  desconectar: (contexto) => contexto.cliente.ouvintes.disconnect(),
  parar: (contexto) => contexto.servico.stopHijack(),
};

function fotoDoServico(servico) {
  return { ativo: servico.isHijacking, sessoes: [...servico.activeSessions], intervaloDoEmail: servico.checkEmailInterval === undefined ? null : servico.checkEmailInterval, temCliente: Boolean(servico.cdpClient) };
}

async function rodarPasso(contexto, [nome, valor]) {
  await PASSOS[nome](contexto, valor);
  await esperarUmPouco();
  return { passo: nome, ...fotoDoServico(contexto.servico) };
}

async function rodarPassos(contexto, passos) {
  const fotos = [];
  for (const passo of passos) fotos.push(await rodarPasso(contexto, passo));
  return fotos;
}

async function anotarDoCdp(diario, cena, { palco, servico, raiz, userData }) {
  await esperarAte(() => palco.mensagens.some(([, texto]) => /CDP Auto-Attach activated|CDP Integration Error/.test(texto)));
  const contexto = { palco, servico, cliente: palco.cliente };
  diario.passos = await rodarPassos(contexto, cena.cdp.passos || []);
  const arquivo = path.join(userData, 'farm_profiles.json');
  diario.perfisGravados = fs.existsSync(arquivo) ? marcarCaminhos(fs.readFileSync(arquivo, 'utf8'), [[raiz, '<raiz>']]) : null;
}

function anotarFinalDoCdp(diario, { palco }) {
  diario.cdp = {
    chamadas: palco.cliente.chamadas,
    intervalos: palco.intervalos.map(({ intervalo, limpo }) => ({ intervalo, limpo })),
    janela: palco.janela,
    mensagens: palco.mensagens.filter(([, texto]) => MENSAGENS_DO_CDP.test(texto)),
  };
}

module.exports = { clienteDoCdp, janelaFalsa, trocarRelogio, anotarDoCdp, anotarFinalDoCdp };
