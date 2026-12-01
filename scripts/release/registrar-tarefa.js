'use strict';

const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { pastasPadrao } = require('./passos');

const NOME_DA_TAREFA = 'Nova release diario';
const HORARIO_PADRAO = '06:30';

function aspasDoPowerShell(texto) {
  return `'${String(texto).replace(/'/g, "''")}'`;
}

function comandoDaTarefa({ fonte, node }) {
  const job = path.join(fonte, 'scripts', 'release', 'diario.js');
  const partes = [
    `git -C ${aspasDoPowerShell(fonte)} fetch origin main`,
    `git -C ${aspasDoPowerShell(fonte)} checkout --detach FETCH_HEAD`,
    `if (Test-Path ${aspasDoPowerShell(job)}) { & ${aspasDoPowerShell(node)} ${aspasDoPowerShell(job)}; exit $LASTEXITCODE }`,
  ];
  return partes.join('; ');
}

function scriptDeRegistro({ fonte, node, horario = HORARIO_PADRAO, usuario = os.userInfo().username }) {
  const comando = comandoDaTarefa({ fonte, node }).replace(/"/g, '\\"');
  return [
    `$acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ${aspasDoPowerShell(`-NoProfile -NonInteractive -Command "${comando}"`)}`,
    `$gatilho = New-ScheduledTaskTrigger -Daily -At ${aspasDoPowerShell(horario)}`,
    '$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 4) -MultipleInstances IgnoreNew',
    `$principal = New-ScheduledTaskPrincipal -UserId ${aspasDoPowerShell(usuario)} -LogonType Interactive -RunLevel Limited`,
    `Register-ScheduledTask -TaskName ${aspasDoPowerShell(NOME_DA_TAREFA)} -Action $acao -Trigger $gatilho -Settings $ajustes -Principal $principal -Force | Out-Null`,
    `Get-ScheduledTask -TaskName ${aspasDoPowerShell(NOME_DA_TAREFA)} | Select-Object TaskName, State | Format-List`,
  ].join('\n');
}

function registrarTarefa(opcoes = {}) {
  const fonte = opcoes.fonte || path.join(pastasPadrao().cache, 'fonte');
  const script = scriptDeRegistro({ fonte, node: opcoes.node || process.execPath, horario: opcoes.horario });
  const resultado = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });
  if (resultado.status !== 0) throw new Error(`Não consegui registrar a tarefa: ${(resultado.stderr || resultado.stdout).trim()}`);
  return resultado.stdout.trim();
}

if (require.main === module) {
  try {
    console.log(registrarTarefa({ horario: process.argv[2] }));
  } catch (erro) {
    console.error(erro.message);
    process.exit(1);
  }
}

module.exports = { NOME_DA_TAREFA, HORARIO_PADRAO, comandoDaTarefa, scriptDeRegistro, registrarTarefa };
