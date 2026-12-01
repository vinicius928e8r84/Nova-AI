'use strict';

const { registrar, dormir, esperar } = require('./ambiente');
const { versaoDoPlist, pidsDoApp, abrirOApp, pararOsPidsSalvos, sobrasNaPastaDoApp } = require('./aplicativo');
const { publicarNoFeed } = require('./pacotes');
const { diagnosticarOAppNovo } = require('./diagnostico');

const ESPERA_ATE_O_PRIMEIRO_DIAGNOSTICO = 90000;

const mensagensDeErro = (eventos) => eventos.filter(([canal]) => canal === 'update-error').map(([, dado]) => dado.message);

function recusouDeVerdade({ resultado, versaoAntiga }) {
  const semMudanca = resultado.versaoDepois === versaoAntiga && resultado.pacote === versaoAntiga;
  return resultado.continuaAberto && semMudanca && resultado.erros.length > 0 && resultado.sobras.length === 0;
}

async function cenarioRecusado({ caminhos, pidsSalvos, pacote, versaoAntiga }) {
  registrar(`=== ${pacote.titulo}`);
  await publicarNoFeed({ caminhos, zip: pacote.zip, assinatura: pacote.assinatura, versao: pacote.versao });
  const { pid, janela, versaoEmExecucao } = await abrirOApp(caminhos, pidsSalvos);
  registrar('check-for-update:', JSON.stringify(await janela.invocar('check-for-update')));
  registrar('download-update:', JSON.stringify(await janela.invocar('download-update')));
  await dormir(1500);
  registrar('install-update:', JSON.stringify(await janela.invocar('install-update')));
  await dormir(6000);
  const resultado = {
    versaoAntes: versaoEmExecucao,
    versaoDepois: await janela.invocar('get-app-version'),
    pacote: versaoDoPlist(caminhos.instalado),
    continuaAberto: pidsDoApp(caminhos).includes(pid),
    erros: mensagensDeErro(await janela.eventos()),
    sobras: sobrasNaPastaDoApp(caminhos),
  };
  registrar('resultado:', JSON.stringify(resultado));
  janela.fechar();
  pararOsPidsSalvos(caminhos, pidsSalvos);
  await esperar('o app fechar', () => pidsDoApp(caminhos).length === 0, 30000);
  return recusouDeVerdade({ resultado, versaoAntiga });
}

async function esperarOAppNovo({ caminhos, pidAntigo, pidsSalvos }) {
  await esperar('o app antigo fechar', () => !pidsDoApp(caminhos).includes(pidAntigo), 60000);
  registrar(`app antigo (pid ${pidAntigo}) fechou`);
  await esperar('o app novo abrir', () => pidsDoApp(caminhos).some((pid) => pid !== pidAntigo), 120000);
  pidsDoApp(caminhos).forEach((pid) => pidsSalvos.add(pid));
  const diagnosticar = (motivo) => diagnosticarOAppNovo({ caminhos, pids: pidsDoApp(caminhos), motivo });
  const aviso = setTimeout(() => diagnosticar('ainda sem a porta de depuração depois de 90 s').catch((erro) => registrar(`diagnóstico falhou: ${erro.message}`)), ESPERA_ATE_O_PRIMEIRO_DIAGNOSTICO);
  try {
    return await abrirOApp(caminhos, pidsSalvos);
  } catch (erro) {
    await diagnosticar(`a janela não apareceu: ${erro.message.split('\n')[0]}`);
    throw erro;
  } finally {
    clearTimeout(aviso);
  }
}

function eventosDeAtualizacao(eventos) {
  return eventos.map(([canal, dado]) => (canal === 'update-download-progress' ? [canal, dado.percent] : [canal, dado]));
}

async function cenarioBom({ caminhos, pidsSalvos, pacote }) {
  registrar('=== pacote certo: acha, baixa, instala e reabre');
  await publicarNoFeed({ caminhos, zip: pacote.zip, assinatura: pacote.assinatura, versao: pacote.versao });
  const { pid, janela, versaoEmExecucao } = await abrirOApp(caminhos, pidsSalvos);
  registrar('check-for-update:', JSON.stringify(await janela.invocar('check-for-update')));
  registrar('download-update:', JSON.stringify(await janela.invocar('download-update')));
  registrar('eventos da janela:', JSON.stringify(eventosDeAtualizacao(await janela.eventos())));
  registrar('install-update:', JSON.stringify(await janela.invocar('install-update')));
  janela.fechar();
  const novo = await esperarOAppNovo({ caminhos, pidAntigo: pid, pidsSalvos });
  const resultado = { versaoAntes: versaoEmExecucao, versaoNova: novo.versaoEmExecucao, pacote: versaoDoPlist(caminhos.instalado), pidNovo: novo.pid, sobras: sobrasNaPastaDoApp(caminhos) };
  registrar('resultado:', JSON.stringify(resultado));
  novo.janela.fechar();
  return novo.versaoEmExecucao === pacote.versao && resultado.pacote === pacote.versao && resultado.sobras.length === 0;
}

module.exports = { cenarioRecusado, cenarioBom, recusouDeVerdade };
