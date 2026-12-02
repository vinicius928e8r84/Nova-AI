'use strict';

const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const RAIZ = process.env.NOVA_LOTE_RAIZ || path.resolve(__dirname, '..', '..', '..', '..');
const ITEM = 'adb de dentro de nova-lote';
const LISTA_DE_ADB = 'Get-CimInstance Win32_Process -Filter "Name=\'adb.exe\'" | ForEach-Object { "$($_.ProcessId)|$($_.ExecutablePath)" }';
const PRAZO_DO_ADB_EM_MS = 60000;
const falhas = [];

function conferir(nome, passou, detalhe) {
  console.log(`${passou ? 'PASSOU' : 'FALHOU'} | ${nome} | ${detalhe}`);
  if (!passou) falhas.push(nome);
}

const naoDeu = motivo => console.log(`NÃO DEU | ${ITEM} | ${motivo}`);

function adbsVivos() {
  const saida = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', LISTA_DE_ADB], { encoding: 'utf8', timeout: PRAZO_DO_ADB_EM_MS, windowsHide: true });
  return saida.split(/\r?\n/).map(linha => linha.trim()).filter(Boolean).map(linha => {
    const [pid, ...caminho] = linha.split('|');
    return { pid: Number(pid), caminho: caminho.join('|') };
  });
}

const dentroDe = (pasta, caminho) => caminho.toLowerCase().startsWith(`${pasta.toLowerCase()}${path.sep}`);

function adbsAlheios(dados) {
  const alheios = adbsVivos().filter(adb => !dentroDe(dados, adb.caminho));
  return alheios.length ? `já há adb rodando fora da rodada (${alheios.map(adb => `adb.exe:${adb.pid} ${adb.caminho}`).join(' | ')}); o item não sobe outro servidor para não derrubar esse` : null;
}

function pastaDoItem() {
  const pasta = path.join(process.env.NOVA_LOTE_DADOS, 'ferramentas-do-item-481');
  fs.mkdirSync(pasta, { recursive: true });
  return fs.realpathSync.native(pasta);
}

async function provar() {
  if (process.platform !== 'win32') return naoDeu('roteiro só do Windows');
  if (!process.env.NOVA_LOTE_DADOS) return naoDeu('falta NOVA_LOTE_DADOS: o item só roda pelo lote, com a pasta de dados dentro de nova-lote');
  const pasta = pastaDoItem();
  const dados = path.dirname(pasta);
  const alheios = adbsAlheios(dados);
  if (alheios) return naoDeu(alheios);
  const { installAdb } = require(path.join(RAIZ, 'app', 'electron', 'services', 'android-tools.js'));
  const adb = await installAdb(pasta);
  conferir('o app baixa o adb oficial para dentro da pasta da rodada', dentroDe(dados, adb) && fs.existsSync(adb), adb);
  const servidor = spawnSync(adb, ['start-server'], { stdio: 'ignore', timeout: PRAZO_DO_ADB_EM_MS, windowsHide: true });
  conferir('o adb start-server de dentro da rodada termina com 0', servidor.status === 0, `saída ${servidor.status}`);
  const daRodada = adbsVivos().filter(vivo => vivo.caminho.toLowerCase() === adb.toLowerCase());
  conferir('o servidor adb de dentro de nova-lote fica vivo para a limpeza do fim encerrar com adb kill-server', daRodada.length > 0, daRodada.map(vivo => `adb.exe:${vivo.pid} ${vivo.caminho}`).join(' | ') || 'nenhum adb.exe da rodada vivo');
}

provar().then(() => process.exit(falhas.length ? 1 : 0), erro => {
  console.log(`FALHOU | a prova parou | ${erro.stack || erro.message}`);
  process.exit(1);
});
