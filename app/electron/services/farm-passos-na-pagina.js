'use strict';

const { SCRIPT_FECHAR_AVISOS, SCRIPT_DETECTAR_EMAIL } = require('./farm-scripts-da-pagina');
const { executarAcao, janelaDaPagina } = require('./farm-acoes');
const { gravarEmailDetectado } = require('./farm-vigia-do-email');

const PAUSA_ENTRE_OS_AVISOS_EM_MS = 2000;
const PAUSA_ANTES_DA_ROLAGEM_EM_MS = 1500;
const PAUSA_DEPOIS_DO_ATRASO_LONGO_EM_MS = 4000;
const ATRASO_LONGO_EM_SEGUNDOS = 5;
const PARTE_DO_ATRASO_LONGO_DEPOIS_DOS_AVISOS_EM_SEGUNDOS = 4;
const PAUSA_DEPOIS_DA_ACAO_EM_MS = 3000;

const PLATAFORMAS_PELO_ENDERECO = [
  ['youtube', ['youtube.com', 'youtu.be']],
  ['tiktok', ['tiktok.com']],
  ['instagram', ['instagram.com']],
  ['twitter', ['twitter.com', 'x.com']],
];

function plataformaDoEndereco(endereco) {
  if (!endereco) return 'unknown';
  const achada = PLATAFORMAS_PELO_ENDERECO.find(([, trechos]) => trechos.some(trecho => endereco.includes(trecho)));
  return achada ? achada[0] : 'unknown';
}

function superficieDoNavegador(pagina) {
  return {
    avisoDoEmail: { mensagem: 'Detected email: ', status: 'running' },
    fecharAvisos: async () => {
      try {
        await pagina.evaluate(SCRIPT_FECHAR_AVISOS);
      } catch {}
    },
    lerOEmail: () => pagina.evaluate(SCRIPT_DETECTAR_EMAIL),
    rolar: () => pagina.evaluate(() => {
      window.scrollBy({ top: Math.floor(Math.random() * 300) + 100, behavior: 'smooth' });
    }).catch(() => {}),
    janelaDaAcao: janelaDaPagina(pagina),
  };
}

function superficieDaJanela(janela) {
  return {
    avisoDoEmail: { mensagem: 'Detected email/login: ', status: 'running' },
    fecharAvisos: () => janela.webContents.executeJavaScript(SCRIPT_FECHAR_AVISOS).catch(() => {}),
    lerOEmail: () => janela.webContents.executeJavaScript(SCRIPT_DETECTAR_EMAIL),
    rolar: () => {
      janela.webContents.executeJavaScript(`window.scrollBy({ top: ${Math.floor(Math.random() * 300) + 100}, behavior: 'smooth' })`).catch(() => {});
    },
    janelaDaAcao: janela,
  };
}

async function limparOsAvisos(farm, superficie) {
  await superficie.fecharAvisos();
  await farm._sleep(PAUSA_ENTRE_OS_AVISOS_EM_MS);
  await superficie.fecharAvisos();
}

async function anotarOEmail({ farm, perfil }, superficie) {
  try {
    gravarEmailDetectado(farm, perfil, await superficie.lerOEmail(), superficie.avisoDoEmail);
  } catch {}
}

async function esperarOAtraso(farm, superficie, atraso) {
  if (atraso > ATRASO_LONGO_EM_SEGUNDOS) {
    await farm._sleep((atraso - PARTE_DO_ATRASO_LONGO_DEPOIS_DOS_AVISOS_EM_SEGUNDOS) * 1000);
    await superficie.fecharAvisos();
    await farm._sleep(PAUSA_DEPOIS_DO_ATRASO_LONGO_EM_MS);
    return;
  }
  await farm._sleep(atraso * 1000);
}

async function esperarComoGente(passagem, superficie) {
  const { farm, pedido } = passagem;
  await anotarOEmail(passagem, superficie);
  await farm._sleep(PAUSA_ANTES_DA_ROLAGEM_EM_MS);
  await superficie.rolar();
  await esperarOAtraso(farm, superficie, pedido.actionDelay);
  await superficie.fecharAvisos();
}

function anotarOResultado({ farm, perfil, pedido }, resultado) {
  if (resultado.success) {
    farm._log(perfil.id, `✅ ${pedido.action.toUpperCase()} done!`, 'success');
    farm._updateStatus(perfil.id, 'success');
    return;
  }
  farm._log(perfil.id, `❌ Failed: ${resultado.error}`, 'error');
  farm._updateStatus(perfil.id, 'error');
}

async function executarAAcao(passagem, superficie) {
  const { farm, perfil, pedido } = passagem;
  const resultado = await executarAcao(farm, superficie.janelaDaAcao, {
    acao: pedido.action,
    comentario: pedido.commentText,
    perfilId: perfil.id,
    plataforma: plataformaDoEndereco(pedido.targetUrl),
  });
  anotarOResultado(passagem, resultado);
}

module.exports = { PAUSA_DEPOIS_DA_ACAO_EM_MS, superficieDoNavegador, superficieDaJanela, limparOsAvisos, esperarComoGente, executarAAcao };
