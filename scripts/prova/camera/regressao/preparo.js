'use strict';

const fs = require('fs');
const path = require('path');
const { DEVOLVER_A_CONFIGURACAO, GUARDAR, IMPRESSAO } = require('../../scripts-do-aparelho');

const PACOTE = 'com.aquiles.obsgraph-bridge';
const CONTROLE = '/var/tmp/obs-graph-bridge-control.json';
const CASA_NO_IPHONE = '/var/mobile/.nova-prova-camera';
const SERVICO_DE_MIDIA = 'system/com.apple.mediaserverd';
const LAUNCHCTL = '/var/jb/bin/launchctl';
const REGISTROS_DE_QUEDA = ['/var/tmp/obs-graph-bridge-quedas.jsonl', '/var/tmp/obs-graph-bridge-quedas.jsonl.1', '/var/tmp/obs-graph-bridge-medicao.jsonl', '/var/tmp/obs-graph-bridge-metodos.json'];
const ESPERA_DO_SERVICO = 10000;
const SCRIPTS = { GUARDAR, IMPRESSAO, DEVOLVER_A_CONFIGURACAO };

const reiniciarOServicoDeMidia = async aparelho => {
  await aparelho.comoRoot(`${LAUNCHCTL} kickstart -k ${SERVICO_DE_MIDIA}`);
  await aparelho.esperar(ESPERA_DO_SERVICO);
};

const executarScript = (aparelho, nome, ...args) => aparelho.comoRoot(`sh ${CASA_NO_IPHONE}/${nome}.sh ${args.join(' ')}`);

const criarACasa = () => `mkdir -p ${CASA_NO_IPHONE} && { [ ! -e ${CASA_NO_IPHONE}/${PACOTE}-anterior.deb ] || { echo "já há reserva de outra rodada em ${CASA_NO_IPHONE}" >&2; exit 1; }; }`;

async function guardarOPacote(aparelho, pasta) {
  for (const [nome, corpo] of Object.entries(SCRIPTS)) fs.writeFileSync(path.join(pasta, `${nome}.sh`), corpo);
  await aparelho.noIphone(criarACasa());
  for (const nome of Object.keys(SCRIPTS)) await aparelho.para(path.join(pasta, `${nome}.sh`), `${CASA_NO_IPHONE}/${nome}.sh`);
  await executarScript(aparelho, 'GUARDAR', PACOTE, CASA_NO_IPHONE, CONTROLE);
  const impressao = await executarScript(aparelho, 'IMPRESSAO', PACOTE, CONTROLE);
  fs.writeFileSync(path.join(pasta, 'impressao-antes.txt'), impressao);
  await aparelho.de(`${CASA_NO_IPHONE}/${PACOTE}-anterior.deb`, path.join(pasta, 'anterior.deb'));
  return { impressao, versao: impressao.split('\n')[0], anterior: path.join(pasta, 'anterior.deb'), impressaoAntes: path.join(pasta, 'impressao-antes.txt') };
}

async function instalarOPacoteDaPr(aparelho, deb) {
  await aparelho.para(deb, `${CASA_NO_IPHONE}/camera-da-pr.deb`);
  const versao = (await aparelho.noIphone(`dpkg-deb -f ${CASA_NO_IPHONE}/camera-da-pr.deb Version`)).trim();
  await aparelho.comoRoot(`dpkg -i ${CASA_NO_IPHONE}/camera-da-pr.deb`);
  await reiniciarOServicoDeMidia(aparelho);
  return versao;
}

async function restaurarOPacote(aparelho, guardado) {
  await aparelho.comoRoot(`dpkg -i ${CASA_NO_IPHONE}/${PACOTE}-anterior.deb`);
  await executarScript(aparelho, 'DEVOLVER_A_CONFIGURACAO', PACOTE, CASA_NO_IPHONE, CONTROLE);
  await reiniciarOServicoDeMidia(aparelho);
  await aparelho.comoRoot(`rm -f ${REGISTROS_DE_QUEDA.join(' ')}`);
  const depois = await executarScript(aparelho, 'IMPRESSAO', PACOTE, CONTROLE);
  if (depois !== guardado.impressao) return { restaurou: false, versaoDepois: depois.split('\n')[0] };
  await aparelho.comoRoot(`rm -rf ${CASA_NO_IPHONE}`);
  return { restaurou: true, versaoDepois: depois.split('\n')[0] };
}

module.exports = { CASA_NO_IPHONE, guardarOPacote, instalarOPacoteDaPr, restaurarOPacote };
