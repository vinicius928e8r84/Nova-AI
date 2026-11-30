'use strict';

const path = require('path');
const fs = require('fs');

const NAVEGADORES_INSTALADOS_NO_WINDOWS = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];

function primeiroNavegadorQueExiste(candidatos) {
    const encontrado = candidatos.find(candidato => candidato && fs.existsSync(candidato));
    if (encontrado) {
        console.info('[WhatsApp] Browser executable:', encontrado);
        return encontrado;
    }

    console.warn('[WhatsApp] No explicit browser executable found. Puppeteer default resolution will be used.');
    return null;
}

function navegadorDoAmbienteSeExistir() {
    const doAmbiente = process.env.PUPPETEER_EXECUTABLE_PATH;
    return doAmbiente && fs.existsSync(doAmbiente) ? doAmbiente : null;
}

function chromiumBaixadoNoUserData(pastaDeDados) {
    return require('./platform-utils').findBundledChromiumExecutable([path.join(pastaDeDados, 'browsers')]);
}

function resolverNavegadorNoMac(pastaDeDados) {
    const macNative = require('./mac-native');
    return navegadorDoAmbienteSeExistir()
        || chromiumBaixadoNoUserData(pastaDeDados)
        || macNative.browser('chrome')
        || macNative.browser('edge');
}

function pastasDeNavegadores(pastaDeDados) {
    return [
        process.resourcesPath ? path.join(process.resourcesPath, 'browsers') : null,
        path.join(process.cwd(), 'browsers'),
        path.join(pastaDeDados, 'browsers')
    ].filter(Boolean);
}

function chromiumsDaPasta(pasta) {
    if (!fs.existsSync(pasta)) return [];

    const candidatos = [path.join(pasta, 'chromium-1208', 'chrome-win64', 'chrome.exe')];

    try {
        const chromiumDirs = fs.readdirSync(pasta, { withFileTypes: true })
            .filter(entry => entry.isDirectory() && entry.name.startsWith('chromium-'))
            .map(entry => entry.name)
            .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

        for (const dirName of chromiumDirs) {
            candidatos.push(path.join(pasta, dirName, 'chrome-win64', 'chrome.exe'));
        }
    } catch (error) {
        console.warn('[WhatsApp] Failed scanning browser directory:', pasta, error.message);
    }

    return candidatos;
}

function resolverNavegador(pastaDeDados) {
    if (process.platform === 'darwin') {
        return resolverNavegadorNoMac(pastaDeDados);
    }

    const candidatos = [
        ...[process.env.PUPPETEER_EXECUTABLE_PATH].filter(Boolean),
        ...pastasDeNavegadores(pastaDeDados).flatMap(pasta => chromiumsDaPasta(pasta)),
        ...NAVEGADORES_INSTALADOS_NO_WINDOWS
    ];

    return primeiroNavegadorQueExiste(candidatos);
}

module.exports = { resolverNavegador };
