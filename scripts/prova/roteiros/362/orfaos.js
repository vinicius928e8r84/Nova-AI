'use strict';

const fs = require('fs');
const { conferir, esperar, terminar } = require('./comum');
const { abrirNoPacote, garantirOPacote, prepararAsPastas, processosVigiados, sobrasComAMarca } = require('./no-pacote');

const ESPERA_DEPOIS_DE_SAIR_EM_MS = 4000;

async function provarOsOrfaos() {
  const pacote = garantirOPacote();
  const pasta = prepararAsPastas();
  try {
    const antes = processosVigiados();
    const { execucao, lido, ruido } = abrirNoPacote(pacote, 'orfaos-no-app.js', pasta);
    conferir('o Nova empacotado abre com o iPhone ligado, faz a transmissão e fecha sozinho', Boolean(lido) && execucao.status === 0, `saída ${execucao.status}`);
    if (!lido) return console.log(ruido);
    const nomesVistos = lido.filhosAntesDeSair.map(filho => filho.nome);
    if (!nomesVistos.includes('iproxy')) console.log('nota | o Nova não abriu iproxy próprio: as portas 2222 e 5900 já estavam ocupadas, então o iproxy filho não foi exercitado');
    conferir('antes de fechar o Nova tinha um ssh filho dele', nomesVistos.includes('ssh'), nomesVistos.join(','));
    await esperar(ESPERA_DEPOIS_DE_SAIR_EM_MS);
    const antesPorPid = new Set(antes.map(processo => processo.pid));
    const novos = processosVigiados().filter(processo => !antesPorPid.has(processo.pid));
    conferir('depois de fechar não sobra iproxy, ssh nem ffmpeg novo', novos.length === 0, novos.length ? novos.map(processo => processo.nome).join(',') : 'nenhum');
    conferir('nenhum processo com a marca do Nova sobra', sobrasComAMarca(lido.dono).length === 0, 'nenhum');
    const vivos = new Set(processosVigiados().map(processo => processo.pid));
    conferir('o iproxy que já estava aberto por fora continua aberto', antes.filter(processo => processo.nome === 'iproxy').every(processo => vivos.has(processo.pid)), 'poupado');
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

terminar(provarOsOrfaos);
