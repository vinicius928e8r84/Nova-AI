'use strict';

const LISTA_DO_MAC = [
  "ObjC.import('CoreGraphics');",
  'const janelas = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, 0)));',
  'JSON.stringify(janelas.map(j => ({ app: j.kCGWindowOwnerName || "", titulo: j.kCGWindowName || "", camada: j.kCGWindowLayer, largura: j.kCGWindowBounds.Width, altura: j.kCGWindowBounds.Height, pid: j.kCGWindowOwnerPID })));',
].join('\n');

const LISTA_DO_WINDOWS = [
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  'Add-Type @"',
  'using System;',
  'using System.Collections.Generic;',
  'using System.Runtime.InteropServices;',
  'using System.Text;',
  'public static class JanelasDoLote {',
  '  delegate bool Visita(IntPtr janela, IntPtr dado);',
  '  [DllImport("user32.dll")] static extern bool EnumWindows(Visita visita, IntPtr dado);',
  '  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr janela);',
  '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr janela, StringBuilder texto, int tamanho);',
  '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr janela, StringBuilder texto, int tamanho);',
  '  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr janela, out uint pid);',
  '  public static List<string[]> Listar() {',
  '    var lista = new List<string[]>();',
  '    EnumWindows((janela, dado) => {',
  '      if (!IsWindowVisible(janela)) return true;',
  '      var titulo = new StringBuilder(256); GetWindowText(janela, titulo, 256);',
  '      var classe = new StringBuilder(128); GetClassName(janela, classe, 128);',
  '      uint pid; GetWindowThreadProcessId(janela, out pid);',
  '      lista.Add(new[] { titulo.ToString(), classe.ToString(), pid.ToString() });',
  '      return true;',
  '    }, IntPtr.Zero);',
  '    return lista;',
  '  }',
  '}',
  '"@',
  '$nomes = @{}',
  'Get-Process | ForEach-Object { $nomes[[string]$_.Id] = $_.ProcessName }',
  '$janelas = foreach ($j in [JanelasDoLote]::Listar()) { [pscustomobject]@{ titulo = $j[0]; classe = $j[1]; app = $nomes[$j[2]]; pid = [int]$j[2] } }',
  'ConvertTo-Json -Compress -InputObject @($janelas)',
].join('\n');

const codificarParaPowerShell = texto => Buffer.from(texto, 'utf16le').toString('base64');

const COMANDOS = {
  mac: () => ['osascript', '-l', 'JavaScript', '-e', LISTA_DO_MAC],
  windows: () => ['powershell', '-NoProfile', '-NonInteractive', '-EncodedCommand', codificarParaPowerShell(LISTA_DO_WINDOWS)],
};

async function listarJanelas(maquina) {
  const resultado = await maquina.executar(COMANDOS[maquina.nome]());
  if (resultado.codigo !== 0) throw new Error(`a lista de janelas saiu com ${resultado.codigo}: ${String(resultado.erro).trim()}`);
  return JSON.parse(resultado.saida || resultado.erro);
}

module.exports = { listarJanelas };
