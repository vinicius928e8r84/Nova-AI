'use strict';

const path = require('path');
const { execFileSync } = require('child_process');

const comumDoPc = () => require(path.join(__dirname, '..', 'lote2', 'comum'));

function udidPeloIdeviceId() {
  const udid = process.env.NOVA_PROVA_UDID || String(execFileSync('idevice_id', ['-l'], { encoding: 'utf8' })).split(/\s+/).find(Boolean);
  if (!udid) throw new Error('nenhum iPhone ligado por USB (ou defina NOVA_PROVA_UDID)');
  return udid;
}

function encerradorDosIproxyNovos(comum) {
  const antes = comum.processosPorNome('iproxy.exe');
  return async () => {
    const novos = comum.processosPorNome('iproxy.exe').filter((pid) => !antes.includes(pid));
    for (const pid of novos) comum.executar('taskkill', ['/F', '/PID', String(pid)]);
  };
}

async function prepararNoPc() {
  const comum = comumDoPc();
  if (!comum.prepararOAmbiente('fuso-sem-ajudante', { iphone: true })) throw new Error('o ambiente do iPhone no PC não ficou pronto');
  const aparelho = await comum.acharOIphone(comum.montarOServico());
  if (!aparelho) throw new Error('nenhum iPhone ligado por USB');
  const encerrar = encerradorDosIproxyNovos(comum);
  if (await comum.doApp('iphone-setup/setup-ssh').garantirTunelDoAparelho()) return { udid: aparelho.id.replace(/^ios-/, ''), encerrar };
  await encerrar();
  throw new Error('o túnel USB até o ssh do iPhone não abriu');
}

async function prepararOAparelho() {
  if (process.platform === 'win32') return prepararNoPc();
  return { udid: udidPeloIdeviceId(), encerrar: async () => {} };
}

module.exports = { prepararOAparelho };
