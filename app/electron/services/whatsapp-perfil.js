'use strict';

const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');
const { MAC_BROWSER_KILL_PATTERN } = require('./paridade-utils');

const TRECHOS_DE_PERFIL_TRAVADO = ['already running for', 'SingletonLock', 'userDataDir'];

const ARQUIVOS_DE_TRAVA = [
    'SingletonLock',
    'SingletonCookie',
    'SingletonSocket',
    'DevToolsActivePort'
];

const COMANDO_DO_POWERSHELL = [
    "$ErrorActionPreference='SilentlyContinue'",
    "Get-CimInstance Win32_Process",
    "| Where-Object {",
    "    ($_.Name -in @('chrome.exe','msedge.exe')) -and",
    "    ($_.CommandLine -like '*session-nova-desktop-client*')",
    "}",
    "| ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
].join(' ');

const ehPerfilTravado = mensagem => TRECHOS_DE_PERFIL_TRAVADO.some(trecho => mensagem.includes(trecho));

function removerTrava(caminho) {
    try {
        if (fs.existsSync(caminho)) {
            fs.unlinkSync(caminho);
        }
    } catch (error) {
        console.warn('[WhatsApp] Failed removing lock file:', caminho, error.message || error);
    }
}

function limparTravasDoPerfil(pastaDoPerfil) {
    for (const nomeDaTrava of ARQUIVOS_DE_TRAVA) {
        removerTrava(path.join(pastaDoPerfil, nomeDaTrava));
    }
}

function avisarFalhaAoEncerrar(error) {
    console.warn('[WhatsApp] Failed to terminate stale browser process:', error.message || error);
}

function encerrarNavegadoresNoMac() {
    try {
        spawnSync('pkill', ['-f', '--', MAC_BROWSER_KILL_PATTERN], { timeout: 12000, encoding: 'utf8' });
    } catch (error) {
        avisarFalhaAoEncerrar(error);
    }
}

function encerrarNavegadoresNoWindows() {
    try {
        spawnSync(
            'powershell.exe',
            ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', COMANDO_DO_POWERSHELL],
            { windowsHide: true, timeout: 12000, encoding: 'utf8' }
        );
    } catch (error) {
        avisarFalhaAoEncerrar(error);
    }
}

function encerrarNavegadoresDaSessao() {
    if (process.platform === 'darwin') return encerrarNavegadoresNoMac();
    if (process.platform === 'win32') encerrarNavegadoresNoWindows();
}

module.exports = { ehPerfilTravado, limparTravasDoPerfil, encerrarNavegadoresDaSessao };
