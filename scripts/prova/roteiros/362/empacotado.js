'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { LADO, conferir, esperar, terminar } = require('./comum');
const { abrirNoPacote, garantirOPacote, prepararAsPastas, processosVigiados, sobrasComAMarca } = require('./no-pacote');

const ESPERA_DEPOIS_DE_SAIR_EM_MS = 4000;
const PYTHON_PORTATIL_DA_PROVA = '/tmp/lote1-python';

function levarOPythonPortatilParaODentroDoPacote(recursos) {
  const montado = path.join(PYTHON_PORTATIL_DA_PROVA, LADO, 'Resources', 'python-runtime-portable');
  const destino = path.join(recursos, 'python-runtime-portable');
  fs.rmSync(destino, { recursive: true, force: true });
  if (!fs.existsSync(montado)) return false;
  execFileSync('ditto', [montado, destino]);
  return true;
}

function conferirOsNavegadores(lido) {
  const { chromiumEmbutido, chromeDoSistema, escolhidoPeloBrowserManager } = lido.navegadores;
  conferir('o Chromium embutido é achado dentro do pacote e abre', Boolean(chromiumEmbutido) && chromiumEmbutido.dentroDoPacote, chromiumEmbutido ? chromiumEmbutido.versao : 'não achado');
  conferir('o browser() do mac-native acha o Chrome instalado e ele abre', Boolean(chromeDoSistema), chromeDoSistema ? chromeDoSistema.versao : 'não achado');
  conferir('o gerenciador do navegador escolhe o Chromium embutido, e não o do sistema', escolhidoPeloBrowserManager.startsWith('browsers'), escolhidoPeloBrowserManager);
}

function conferirOCdp(cdp) {
  conferir('o cdp-shim do app empacotado responde /json/version com o endereço do navegador', cdp.versaoRespondeu === true, JSON.stringify(cdp.versaoRespondeu));
  conferir('o cdp-shim abre o navegador do browser-manager e o Playwright navega por ele', cdp.tituloDaPagina === 'cdp-shim-no-app-empacotado' && cdp.navegadorAberto === true, cdp.tituloDaPagina);
}

async function provarOPacote() {
  const pacote = garantirOPacote();
  const comPython = levarOPythonPortatilParaODentroDoPacote(pacote.recursos);
  const pasta = prepararAsPastas();
  try {
    const antes = processosVigiados().length;
    const { execucao, lido, ruido } = abrirNoPacote(pacote, 'empacotado-no-app.js', pasta);
    conferir('o Nova empacotado abre, roda a prova por dentro e fecha sozinho', Boolean(lido) && !lido.erro && execucao.status === 0, `saída ${execucao.status}`);
    if (!lido || lido.erro) return console.log(`${lido ? lido.erro : ''}${ruido}`.slice(-1800));
    conferir('o app é mesmo o empacotado', lido.empacotado === true, 'isPackaged');
    conferirOsNavegadores(lido);
    conferirOCdp(lido.cdp);
    conferir('o Python embutido do pacote é o achado e roda', comPython ? lido.python.embutido === true : false, comPython ? `${lido.python.caminho}, Python ${lido.python.versao}` : `sem runtime portátil montado (usou o ${lido.python.caminho}, Python ${lido.python.versao})`);
    await esperar(ESPERA_DEPOIS_DE_SAIR_EM_MS);
    conferir('depois de fechar nenhum processo com a marca do Nova sobra (inclui o Chromium aberto pelo cdp-shim)', sobrasComAMarca(lido.dono).length === 0, 'nenhum');
    conferir('nenhum ssh, iproxy ou ffmpeg novo ficou', processosVigiados().length <= antes, 'nenhum');
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

terminar(provarOPacote);
