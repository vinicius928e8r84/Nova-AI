'use strict';

const fs = require('fs');
const path = require('path');
const { app, session } = require('electron');

const argumento = nome => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const SERVICO = argumento('servico');
const SAIDA = argumento('saida');
const CHROMIUM = argumento('chromium');
const DADOS = argumento('dados');
const ENDERECO = 'https://corrida.prova.test/video';
const EMAIL_DA_PAGINA = 'conta.da.prova@exemplo.test';
const PRAZO_DA_CORRIDA_EM_MS = 120000;
const INTERVALO_DE_ESPERA_EM_MS = 100;
const FOLGA_DEPOIS_DA_CORRIDA_EM_MS = 1500;

app.setPath('userData', path.join(DADOS, 'userData'));
app.setPath('documents', path.join(DADOS, 'documentos'));
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE 127.0.0.1');
app.on('window-all-closed', () => {});

const BASE = {
  platform: 'windows',
  windowMode: 'custom',
  screenResolution: '900x700',
  timezone: 'America/Recife',
  locale: 'pt-BR',
  latitude: -8.05,
  longitude: -34.9,
  cpuCores: '8',
  ramSize: '8',
  canvasNoiseSeed: 7,
  webglNoiseSeed: 9,
  audioNoiseSeed: 0.00003,
  ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
};

const PAGINA = `<!doctype html><meta charset="utf-8"><title>Video da prova</title>
<div data-email="${EMAIL_DA_PAGINA}"></div>
<button aria-label="Like this video" onclick="fetch('https://corrida.prova.test/clique')">curtir</button>
<div style="height:3000px">fim</div>`;

const etapa = texto => console.error(`[${new Date().toISOString()}] ${texto}`);
const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

async function esperarQue(condicao, prazo) {
  const fim = Date.now() + prazo;
  while (Date.now() < fim) {
    if (await condicao()) return true;
    await esperar(INTERVALO_DE_ESPERA_EM_MS);
  }
  return false;
}

function registroDaJanelaPrincipal(palco) {
  const guardarOTamanhoDaJanela = fala => {
    const janela = palco.servico.profileWindows.get(fala.perfil);
    if (!janela || janela.isDestroyed()) return;
    palco.janelas.push({ perfil: fala.perfil, titulo: janela.getTitle(), tamanho: janela.getSize() });
  };
  const anotar = (canal, dado) => {
    if (canal !== 'farm:log') {
      palco.eventos.push({ canal, ...dado });
      return;
    }
    const fala = { canal, perfil: dado.profileId, tipo: dado.type, fala: dado.msg };
    palco.eventos.push(fala);
    if (dado.msg.includes('Page loaded')) guardarOTamanhoDaJanela(fala);
  };
  return { isDestroyed: () => false, webContents: { send: anotar } };
}

async function lancarSemJanela(original, pasta, opcoes) {
  for (let tentativa = 1; ; tentativa++) {
    try {
      return await original(pasta, { ...opcoes, headless: true, slowMo: 0, timeout: 30000 });
    } catch (erro) {
      if (tentativa === 3) throw erro;
      console.error(`lançamento ${tentativa} do Chromium falhou, de novo: ${erro.message.split('\n')[0]}`);
    }
  }
}

function responderAPagina(palco, perfil, endereco) {
  if (new URL(endereco).pathname === '/clique') {
    palco.cliques.push(perfil);
    return { corpo: 'ok', tipo: 'text/plain' };
  }
  return { corpo: PAGINA, tipo: 'text/html; charset=utf-8' };
}

function lancamentoQueAnota(chromium, palco) {
  const original = chromium.launchPersistentContext.bind(chromium);
  chromium.launchPersistentContext = async (pasta, opcoes) => {
    const perfil = path.basename(pasta);
    palco.lancamentos.push({ pasta: path.relative(DADOS, pasta), ...opcoes });
    const contexto = await lancarSemJanela(original, pasta, opcoes);
    await contexto.route('**/*', rota => {
      const { corpo, tipo } = responderAPagina(palco, perfil, rota.request().url());
      return rota.fulfill({ status: 200, contentType: tipo, body: corpo });
    });
    return contexto;
  };
}

function servirNaJanela(palco, id) {
  if (palco.servidas.has(id)) return;
  palco.servidas.add(id);
  const sessao = session.fromPartition(`persist:farm_${id}`, { cache: true });
  sessao.protocol.handle('https', requisicao => {
    const { corpo, tipo } = responderAPagina(palco, id, requisicao.url);
    return new Response(corpo, { headers: { 'content-type': tipo } });
  });
}

const PERFIS = {
  perfil_a: { name: 'Perfil A', browser: 'chrome' },
  perfil_b: { name: 'Perfil B', browser: 'chrome' },
  perfil_c: { name: 'Perfil C', browser: 'aloha' },
};

function prepararOsPerfis(palco, ids) {
  palco.servico.profiles = ids.map(id => ({ ...BASE, ...PERFIS[id], id }));
  for (const id of ids) if (PERFIS[id].browser === 'aloha') servirNaJanela(palco, id);
}

const pedido = (extras = {}) => ({ profileIds: undefined, targetUrl: ENDERECO, action: 'like', batchSize: 2, launchDelay: 1, actionDelay: 1, commentText: undefined, ...extras });

const aCorridaAcabou = servico => !servico.isRunning && servico.activeRunProfiles.size === 0 && servico.playwrightContexts.size === 0 && servico.profileWindows.size === 0;

const paginasCarregadas = palco => palco.eventos.filter(evento => evento.fala && evento.fala.includes('Page loaded')).length;

const resumoDosEventos = (palco, ids) => ({
  sistema: palco.eventos.filter(e => e.perfil === 'SYSTEM').map(e => `${e.tipo}: ${e.fala}`),
  porPerfil: Object.fromEntries(ids.map(id => [id, palco.eventos.filter(e => e.perfil === id).map(e => `${e.tipo}: ${e.fala}`)])),
  canais: palco.eventos.filter(e => e.canal !== 'farm:log' && e.canal !== 'farm:profile-update').map(e => JSON.stringify(e)),
  status: Object.fromEntries(ids.map(id => [id, palco.eventos.filter(e => e.canal === 'farm:profile-update' && e.profileId === id).map(e => `${e.status}${e.lastRun ? '+data' : ''}${e.email ? '+email' : ''}`)])),
});

function resumoDoCenario(palco, ids) {
  const { servico } = palco;
  return {
    perfis: servico.profiles.map(({ id, status, lastRun, email }) => ({ id, status, temData: Boolean(lastRun), email })),
    cliques: [...palco.cliques].sort(),
    janelas: palco.janelas,
    contextos: [...servico.playwrightContexts.keys()],
    janelasAbertas: [...servico.profileWindows.keys()],
    emUso: [...servico.activeRunProfiles],
    rodando: servico.isRunning,
    eventos: resumoDosEventos(palco, ids),
  };
}

async function cenario(palco, nome, ids, rodar) {
  etapa(nome);
  palco.eventos.length = 0;
  palco.cliques.length = 0;
  palco.janelas.length = 0;
  prepararOsPerfis(palco, ids);
  await rodar(palco);
  const acabou = await esperarQue(() => aCorridaAcabou(palco.servico), PRAZO_DA_CORRIDA_EM_MS);
  await esperar(FOLGA_DEPOIS_DA_CORRIDA_EM_MS);
  return { acabou, ...resumoDoCenario(palco, ids) };
}

const CENARIOS = [
  ['três perfis (dois Chrome e um pela janela do Electron), lotes de 2, curtir', ['perfil_a', 'perfil_b', 'perfil_c'], async palco => {
    await palco.servico.runFarm(pedido());
  }],
  ['parar no meio do primeiro lote, com os três perfis já na página', ['perfil_a', 'perfil_b', 'perfil_c'], async palco => {
    const andando = palco.servico.runFarm(pedido({ batchSize: 3, launchDelay: 0 }));
    await esperarQue(() => paginasCarregadas(palco) === 3, PRAZO_DA_CORRIDA_EM_MS);
    palco.servico.stopFarm();
    await andando;
  }],
  ['duas corridas seguidas sem esperar a primeira, com os dois perfis já na página', ['perfil_a', 'perfil_c'], async palco => {
    const primeira = palco.servico.runFarm(pedido({ launchDelay: 0, actionDelay: 2 }));
    await esperarQue(() => paginasCarregadas(palco) === 2, PRAZO_DA_CORRIDA_EM_MS);
    const segunda = palco.servico.runFarm(pedido({ profileIds: ['perfil_c'], batchSize: 1 }));
    await Promise.all([primeira, segunda]);
  }],
  ['pedido sem endereço', ['perfil_a'], async palco => {
    await palco.servico.runFarm(pedido({ targetUrl: '' }));
  }],
];

function semCaminhos(valor) {
  const texto = JSON.stringify(valor).split(JSON.stringify(CHROMIUM).slice(1, -1)).join('<chromium>').split(JSON.stringify(DADOS).slice(1, -1)).join('<dados>');
  return JSON.parse(texto);
}

const EXECUTAVEIS = { getChromeExecutablePath: CHROMIUM, getBraveExecutablePath: null, getVivaldiExecutablePath: null, getFirefoxExecutablePath: null };

function montarOServico(palco) {
  const Servico = require(SERVICO);
  const servico = new Servico(registroDaJanelaPrincipal(palco));
  for (const [metodo, caminho] of Object.entries(EXECUTAVEIS)) servico[metodo] = () => caminho;
  servico.profiles = [];
  return servico;
}

async function conduzir() {
  const palco = { lancamentos: [], eventos: [], cliques: [], janelas: [], servidas: new Set() };
  palco.servico = montarOServico(palco);
  lancamentoQueAnota(require(require.resolve('playwright', { paths: [path.dirname(SERVICO)] })).chromium, palco);
  const resultado = { cenarios: {} };
  for (const [nome, ids, rodar] of CENARIOS) resultado.cenarios[nome] = await cenario(palco, nome, ids, rodar);
  resultado.lancamentos = palco.lancamentos;
  fs.writeFileSync(SAIDA, JSON.stringify(semCaminhos(resultado), null, 2));
}

app.whenReady()
  .then(conduzir)
  .then(() => app.exit(0), erro => {
    console.error(erro && erro.stack ? erro.stack : erro);
    app.exit(1);
  });
