'use strict';

const { execFileSync } = require('child_process');
const { liberar } = require('../../../../app/electron/services/camera-acesso');
const { lerAjusteDosAppsDaAreaDeTrabalho, CHAVE_PADRAO } = require('../../../../app/electron/services/camera-ajuste-desktop');

const RAIZ_DA_PROVA = 'HKCU\\Software\\NovaProva461';
const CHAVE_DA_PROVA = `${RAIZ_DA_PROVA}\\NonPackaged`;
const AJUSTES = 'ms-settings:privacy-webcam';
const falhas = [];

const reg = (...argumentos) => execFileSync('reg', argumentos, { windowsHide: true, stdio: 'pipe' });
const gravar = (valor) => reg('add', CHAVE_DA_PROVA, '/v', 'Value', '/t', 'REG_SZ', '/d', valor, '/f');

const conferir = (nome, ok, detalhe) => {
  console.log(`${ok ? 'OK' : 'FALHOU'} | ${nome} | ${detalhe}`);
  if (!ok) falhas.push(nome);
};

async function perguntar() {
  const abertos = [];
  const resposta = await liberar({
    platform: 'win32',
    systemPreferences: { getMediaAccessStatus: () => 'granted' },
    shell: { openExternal: async (url) => { abertos.push(url); } },
    lerAjusteDosAppsDeDesktop: () => lerAjusteDosAppsDaAreaDeTrabalho({ chave: CHAVE_DA_PROVA }),
  });
  return { resposta, abertos };
}

async function provar() {
  gravar('Deny');
  const negado = await perguntar();
  conferir('apps da área de trabalho desligado: o app responde denied', negado.resposta.success === false && negado.resposta.estado === 'denied', JSON.stringify(negado.resposta));
  conferir('apps da área de trabalho desligado: o app abre os ajustes da câmera', JSON.stringify(negado.abertos) === JSON.stringify([AJUSTES]), JSON.stringify(negado.abertos));
  gravar('Allow');
  const liberado = await perguntar();
  conferir('apps da área de trabalho ligado: o app responde granted', liberado.resposta.success === true && liberado.resposta.estado === 'granted', JSON.stringify(liberado.resposta));
  conferir('apps da área de trabalho ligado: o app não abre os ajustes', liberado.abertos.length === 0, `${liberado.abertos.length} abertura(s)`);
  const real = await lerAjusteDosAppsDaAreaDeTrabalho();
  console.log(`só leitura: o ajuste real dos apps da área de trabalho deste PC (${CHAVE_PADRAO}) é ${real}`);
}

async function main() {
  try {
    await provar();
  } finally {
    try { reg('delete', RAIZ_DA_PROVA, '/f'); } catch (erro) { falhas.push(`limpeza: ${erro.message}`); }
  }
  process.exit(falhas.length ? 1 : 0);
}

main().catch((erro) => {
  console.log(`FALHOU | a prova não terminou | ${erro.message}`);
  process.exit(1);
});
