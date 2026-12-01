'use strict';
const fs = require('fs');
const path = require('path');

const ARQUIVO_DOS_FUSOS_REAIS = 'fuso-real-do-aparelho.json';

const caminhoDosFusosReais = (servico) => path.join(servico.baseDir, ARQUIVO_DOS_FUSOS_REAIS);

function lerFusosReais(servico) {
  try {
    return JSON.parse(fs.readFileSync(caminhoDosFusosReais(servico), 'utf8')) || {};
  } catch (_) {
    return {};
  }
}

function gravarFusosReais(servico, fusos) {
  fs.writeFileSync(caminhoDosFusosReais(servico), JSON.stringify(fusos));
}

function guardarFusoReal(servico, deviceId, fuso) {
  const fusos = lerFusosReais(servico);
  if (!fuso || fusos[deviceId]) return;
  gravarFusosReais(servico, { ...fusos, [deviceId]: fuso });
}

function esquecerFusoReal(servico, deviceId) {
  const { [deviceId]: _devolvido, ...restantes } = lerFusosReais(servico);
  gravarFusosReais(servico, restantes);
}

const avisoDoFusoQueNaoVoltou = (fuso, motivo) => `O GPS simulado foi desligado, mas o fuso do aparelho não voltou para ${fuso} (${motivo || 'sem resposta'}).`;

const AJUDANTE_AUSENTE = 'helper-not-installed';
const avisoDoRetratoQueNaoVoltou = (motivo) => `O GPS simulado foi desligado, mas o fuso real do aparelho não estava guardado no Nova e o ajudante não o devolveu (${motivo || 'sem resposta'}). Confira o fuso do iPhone.`;

const fusoNaoFicouNoDoPonto = ({ success, error }) => success || error === AJUDANTE_AUSENTE;

async function devolverORetratoDoAjudante(servico, deviceId) {
  const resposta = (await servico.iosRevertLocale(deviceId)) || {};
  if (fusoNaoFicouNoDoPonto(resposta)) return {};
  return { avisoFuso: avisoDoRetratoQueNaoVoltou(resposta.error) };
}

async function devolverFusoReal(servico, deviceId) {
  const fuso = lerFusosReais(servico)[deviceId];
  if (!fuso) return devolverORetratoDoAjudante(servico, deviceId);
  const resposta = await servico.iosApplyLocale(deviceId, fuso);
  if (!resposta || !resposta.success) return { avisoFuso: avisoDoFusoQueNaoVoltou(fuso, resposta && resposta.error) };
  esquecerFusoReal(servico, deviceId);
  return { timezone: fuso };
}

module.exports = { guardarFusoReal, devolverFusoReal };
