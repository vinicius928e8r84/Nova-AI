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

const abertoNoPacote = embutido => Boolean(embutido) && embutido.dentroDoPacote;
const versaoOuAusencia = achado => (achado ? achado.versao : 'não achado');
const navegouPeloShim = cdp => cdp.tituloDaPagina === 'cdp-shim-no-app-empacotado' && cdp.navegadorAberto === true;
const rodouSemErro = (lido, execucao) => Boolean(lido) && !lido.erro && execucao.status === 0;
const motivoDoErro = (lido, ruido) => `${lido ? lido.erro : ''}${ruido}`.slice(-1800);

function conferirOsNavegadores(lido) {
  const { chromiumEmbutido, chromeDoSistema, escolhidoPeloBrowserManager } = lido.navegadores;
  conferir('o Chromium embutido é achado dentro do pacote e abre', abertoNoPacote(chromiumEmbutido), versaoOuAusencia(chromiumEmbutido));
  conferir('o browser() do mac-native acha o Chrome instalado e ele abre', Boolean(chromeDoSistema), versaoOuAusencia(chromeDoSistema));
  conferir('o gerenciador do navegador escolhe o Chromium embutido, e não o do sistema', escolhidoPeloBrowserManager.startsWith('browsers'), escolhidoPeloBrowserManager);
}

function conferirOCdp(cdp) {
  conferir('o cdp-shim do app empacotado responde /json/version com o endereço do navegador', cdp.versaoRespondeu === true, JSON.stringify(cdp.versaoRespondeu));
  conferir('o cdp-shim abre o navegador do browser-manager e o Playwright navega por ele', navegouPeloShim(cdp), cdp.tituloDaPagina);
}

function conferirOPython(python, comRuntimeMontado) {
  const detalhe = `${python.caminho}, Python ${python.versao}`;
  conferir('o Python embutido do pacote é o achado e roda', comRuntimeMontado && python.embutido === true, comRuntimeMontado ? detalhe : `sem runtime portátil montado (${detalhe})`);
}

async function conferirOQueSobrou(lido, antes) {
  await esperar(ESPERA_DEPOIS_DE_SAIR_EM_MS);
  conferir('depois de fechar nenhum processo com a marca do Nova sobra (inclui o Chromium aberto pelo cdp-shim)', sobrasComAMarca(lido.dono).length === 0, 'nenhum');
  conferir('nenhum ssh, iproxy ou ffmpeg novo ficou', processosVigiados().length <= antes, 'nenhum');
}

async function provarOPacote() {
  const pacote = garantirOPacote();
  const comPython = levarOPythonPortatilParaODentroDoPacote(pacote.recursos);
  const pasta = prepararAsPastas();
  try {
    const antes = processosVigiados().length;
    const { execucao, lido, ruido } = abrirNoPacote(pacote, 'empacotado-no-app.js', pasta);
    conferir('o Nova empacotado abre, roda a prova por dentro e fecha sozinho', rodouSemErro(lido, execucao), `saída ${execucao.status}`);
    if (!rodouSemErro(lido, execucao)) return console.log(motivoDoErro(lido, ruido));
    conferir('o app é mesmo o empacotado', lido.empacotado === true, 'isPackaged');
    conferirOsNavegadores(lido);
    conferirOCdp(lido.cdp);
    conferirOPython(lido.python, comPython);
    await conferirOQueSobrou(lido, antes);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

terminar(provarOPacote);
