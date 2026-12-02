'use strict';

const LISTAR_OS_ADB = "Get-CimInstance Win32_Process -Filter \"Name='adb.exe'\" | ForEach-Object { $_.ExecutablePath }";
const CAMINHO_REAL = "try { process.stdout.write(require('fs').realpathSync.native(process.argv[1])) } catch { process.stdout.write(process.argv[1]) }";
const TEMPO_DO_KILL_SERVER = 30000;

const linhas = texto => String(texto).split(/\r?\n/).map(linha => linha.trim()).filter(Boolean);

function adbsDentroDe(saida, raizes, separador) {
  const prefixos = raizes.map(raiz => `${raiz.replace(/[\\/]+$/, '')}${separador}`.toLowerCase());
  const dentro = caminho => prefixos.some(prefixo => caminho.toLowerCase().startsWith(prefixo));
  return [...new Set(linhas(saida).filter(dentro))];
}

async function raizesDe(maquina, raiz) {
  const real = (await maquina.executar(['node', '-e', CAMINHO_REAL, raiz])).saida.trim();
  return [...new Set([raiz, real].filter(Boolean))];
}

async function encerrarOAdbDoLote(maquina, raiz) {
  if (maquina.nome !== 'windows') return [];
  const lista = await maquina.executar(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', LISTAR_OS_ADB]);
  if (lista.codigo !== 0) return [];
  const adbs = adbsDentroDe(lista.saida, await raizesDe(maquina, raiz), maquina.caminho.sep);
  for (const adb of adbs) await maquina.executar([adb, 'kill-server'], { tempo: TEMPO_DO_KILL_SERVER });
  return adbs;
}

module.exports = { adbsDentroDe, encerrarOAdbDoLote };
