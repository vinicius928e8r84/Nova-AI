'use strict';

const fs = require('fs');
const { conferir, esperar, terminar } = require('./comum');
const { abrirNoPacote, garantirOPacote, prepararAsPastas, processosVigiados, sobrasComAMarca } = require('./no-pacote');

const ESPERA_DEPOIS_DE_SAIR_EM_MS = 4000;

function processoVivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (erro) {
    return erro.code === 'EPERM';
  }
}

function conferirOsFilhos(lido) {
  const nomes = lido.filhosAntesDeSair.map(filho => filho.nome);
  conferir('antes de fechar o Nova tinha o iproxy destacado que o condutor abriu de dentro dele, como o subirIproxyDestacado faz', nomes.includes('iproxy'), nomes.join(','));
  conferir('antes de fechar o Nova tinha um ssh filho dele', nomes.includes('ssh'), nomes.join(','));
}

function conferirOQueSobrou(lido, antes) {
  const antesPorPid = new Set(antes.map(processo => processo.pid));
  const novos = processosVigiados().filter(processo => !antesPorPid.has(processo.pid));
  const sobrou = processoVivo(lido.iproxyDestacado);
  if (sobrou) process.kill(lido.iproxyDestacado);
  conferir('o iproxy destacado foi encerrado quando o Nova fechou', !sobrou, sobrou ? 'sobrou' : 'encerrado');
  conferir('depois de fechar não sobra iproxy, ssh nem ffmpeg novo', novos.length === 0, novos.map(processo => processo.nome).join(',') || 'nenhum');
  conferir('nenhum processo com a marca do Nova sobra', sobrasComAMarca(lido.dono).length === 0, 'nenhum');
  const vivos = new Set(processosVigiados().map(processo => processo.pid));
  conferir('o iproxy que já estava aberto por fora continua aberto', antes.filter(processo => processo.nome === 'iproxy').every(processo => vivos.has(processo.pid)), 'poupado');
}

async function provarOsOrfaos() {
  const pacote = garantirOPacote();
  const pasta = prepararAsPastas();
  try {
    const antes = processosVigiados();
    const { execucao, lido, ruido } = abrirNoPacote(pacote, 'orfaos-no-app.js', pasta);
    conferir('o Nova empacotado abre com o iPhone ligado, faz a transmissão e fecha sozinho', Boolean(lido) && execucao.status === 0, `saída ${execucao.status}`);
    if (!lido) return console.log(ruido);
    conferirOsFilhos(lido);
    await esperar(ESPERA_DEPOIS_DE_SAIR_EM_MS);
    conferirOQueSobrou(lido, antes);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

terminar(provarOsOrfaos);
