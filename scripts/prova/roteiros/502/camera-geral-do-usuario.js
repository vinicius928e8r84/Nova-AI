'use strict';

const { execFileSync } = require('child_process');
const { liberar } = require('../../../../app/electron/services/camera-acesso');
const { lerAjustesDaCamera, CHAVE_GERAL_DO_USUARIO } = require('../../../../app/electron/services/camera-ajuste-desktop');

const AJUSTES_DA_CAMERA = 'ms-settings:privacy-webcam';
const VALOR_DO_AJUSTE = /^\s*Value\s+REG_SZ\s+(\S+)\s*$/m;
const POSICAO_DO_APARELHO = 0;
const POSICAO_GERAL_DO_USUARIO = 1;
const POSICAO_DOS_APPS_DA_AREA_DE_TRABALHO = 2;

const regDoWindows = (...argumentos) => String(execFileSync('reg', argumentos, { windowsHide: true, stdio: 'pipe' }));

const gravarAjusteGeral = (reg, valor) => reg('add', CHAVE_GERAL_DO_USUARIO, '/v', 'Value', '/t', 'REG_SZ', '/d', valor, '/f');

function lerAjusteGeral(reg) {
  try {
    const achado = VALOR_DO_AJUSTE.exec(reg('query', CHAVE_GERAL_DO_USUARIO, '/v', 'Value'));
    return achado ? achado[1] : null;
  } catch (erro) {
    return null;
  }
}

function saidaDoRegQuery(reg) {
  try {
    return reg('query', CHAVE_GERAL_DO_USUARIO, '/v', 'Value').replace(/\s+/g, ' ').trim();
  } catch (erro) {
    return `consulta falhou: ${erro.message}`;
  }
}

function restaurarAllow(reg) {
  gravarAjusteGeral(reg, 'Allow');
  return lerAjusteGeral(reg) === 'Allow';
}

async function pedirACamera(lerAjustes) {
  const abertos = [];
  const pedidos = [];
  const resposta = await liberar({
    platform: 'win32',
    systemPreferences: { getMediaAccessStatus: () => 'granted', askForMediaAccess: async (tipo) => { pedidos.push(tipo); return true; } },
    shell: { openExternal: async (url) => { abertos.push(url); } },
    lerAjusteDosAppsDeDesktop: lerAjustes,
  });
  return { resposta, abertos, pedidos };
}

const negouAbriuOsAjustesESemPerguntar = ({ resposta, abertos, pedidos }) => (
  resposta.success === false && resposta.estado === 'denied' && JSON.stringify(abertos) === JSON.stringify([AJUSTES_DA_CAMERA]) && pedidos.length === 0
);

const soOGeralDoUsuarioEstaLigado = (lidos) => (
  lidos[POSICAO_GERAL_DO_USUARIO] === 'Allow' && lidos[POSICAO_DO_APARELHO] !== 'Deny' && lidos[POSICAO_DOS_APPS_DA_AREA_DE_TRABALHO] !== 'Deny'
);

const linha = (ok, nome, detalhe) => `${ok ? 'OK' : 'FALHOU'} | ${nome} | ${detalhe}`;

async function provarComOGeralDesligado({ reg, lerAjustes, estado }) {
  estado.negado = true;
  gravarAjusteGeral(reg, 'Deny');
  const lidos = await lerAjustes();
  const negada = await pedirACamera(lerAjustes);
  return [
    linha(lidos[POSICAO_GERAL_DO_USUARIO] === 'Deny', 'o leitor vê o ajuste geral do usuário em Deny', JSON.stringify(lidos)),
    linha(negouAbriuOsAjustesESemPerguntar(negada), 'o app responde denied, abre os ajustes da câmera e não pergunta ao sistema', JSON.stringify(negada)),
  ];
}

async function executar({ reg = regDoWindows, lerAjustes = lerAjustesDaCamera, estado = { negado: false } } = {}) {
  const antes = await lerAjustes();
  if (!soOGeralDoUsuarioEstaLigado(antes)) {
    return { linhas: [`NÃO DEU | o ajuste geral do usuário tem de estar em Allow e os outros dois fora de Deny para a prova isolar o ajuste geral | ${JSON.stringify(antes)}`], falhou: true };
  }
  const linhas = [];
  try {
    linhas.push(...await provarComOGeralDesligado({ reg, lerAjustes, estado }));
  } finally {
    const restaurado = restaurarAllow(reg);
    estado.negado = false;
    linhas.push(linha(restaurado, 'o ajuste geral do usuário voltou a Allow', `reg query final: ${saidaDoRegQuery(reg)}`));
  }
  return { linhas, falhou: linhas.some((texto) => !texto.startsWith('OK')) };
}

function restaurarAoSerInterrompido(estado) {
  const restaurar = () => {
    if (estado.negado) restaurarAllow(regDoWindows);
    process.exit(1);
  };
  process.once('SIGINT', restaurar);
  process.once('SIGTERM', restaurar);
  process.once('SIGHUP', restaurar);
  process.once('SIGBREAK', restaurar);
}

async function main() {
  const estado = { negado: false };
  restaurarAoSerInterrompido(estado);
  const { linhas, falhou } = await executar({ estado });
  linhas.forEach((texto) => console.log(texto));
  process.exit(falhou ? 1 : 0);
}

if (require.main === module) {
  main().catch((erro) => {
    console.log(`FALHOU | a prova não terminou | ${erro.message}`);
    process.exit(1);
  });
}

module.exports = { AJUSTES_DA_CAMERA, executar, lerAjusteGeral, restaurarAllow };
