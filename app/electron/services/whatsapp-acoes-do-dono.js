'use strict';

const path = require('path');
const fs = require('fs');
const os = require('os');
const { MessageMedia } = require('whatsapp-web.js');
const screenshot = require('screenshot-desktop');
const { ASSINATURA_DO_ROBO } = require('./whatsapp-mensagem');
const { enderecoCompleto, relatorioDoSistema } = require('./whatsapp-comandos');

const COMANDO_DE_TRANCAR_NO_MAC = '/System/Library/CoreServices/Menu Extras/User.menu/Contents/Resources/CGSession';

async function trancarComputador(gerente, targetId) {
    console.info('[ROOT_CMD] 🔒 Instant System Lock Triggered');
    if (process.platform === 'darwin') require('./mac-native').run(COMANDO_DE_TRANCAR_NO_MAC, ['-suspend']).catch(console.error); else require('child_process').exec('rundll32.exe user32.dll,LockWorkStation');
    await gerente.sendReplyWithMimicry(targetId, '🔒 ✅ *[ROOT_CMD]* PC/Laptop instantly lock kar diya gaya hai Boss!', false);
}

async function abrirNavegador(gerente, targetId, endereco) {
    const fullUrl = enderecoCompleto(endereco);
    console.info(`[ROOT_CMD] 🌐 Opening browser: ${fullUrl}`);
    require('electron').shell.openExternal(fullUrl);
    await gerente.sendReplyWithMimicry(targetId, `✅ *[ROOT_CMD]* Browser mein kholna shuru kar diya:\n${fullUrl}`, false);
}

async function responderStatus(gerente, targetId) {
    console.info('[ROOT_CMD] 📊 Status request');
    const info = relatorioDoSistema({ os, nomeDoDono: gerente.bossName, ocupado: gerente.busyModeEnabled });
    await gerente.sendReplyWithMimicry(targetId, info, false);
}

function guardarStatusDeOcupado(gerente) {
    try {
        const settingsPath = path.join(gerente.app.getPath('userData'), 'whatsapp_settings.json');
        const current = fs.existsSync(settingsPath)
            ? JSON.parse(fs.readFileSync(settingsPath, 'utf8'))
            : {};
        const updated = {
            ...current,
            busyStatus: gerente.busyStatusText,
            busyPreset: 'custom'
        };
        fs.writeFileSync(settingsPath, JSON.stringify(updated, null, 2));
        if (gerente.mainWindow && !gerente.mainWindow.isDestroyed()) {
            gerente.mainWindow.webContents.send('whatsapp-busy-status-updated', {
                busyStatus: gerente.busyStatusText
            });
        }
        console.info('[WA-Busy] Settings saved:', gerente.busyStatusText);
    } catch (e) {
        console.error('[WA-Busy] Failed to save settings:', e.message);
    }
}

async function ligarOcupado(gerente, targetId) {
    gerente.busyModeEnabled = true;
    guardarStatusDeOcupado(gerente);
    await gerente.sendReplyWithMimicry(targetId, '✅ *[ROOT_CMD]* Busy Mode *ACTIVE*. Guests ko auto-reply milega.', false);
}

async function desligarOcupado(gerente, targetId) {
    gerente.busyModeEnabled = false;
    guardarStatusDeOcupado(gerente);
    await gerente.sendReplyWithMimicry(targetId, '✅ *[ROOT_CMD]* Busy Mode *DISABLED*.', false);
}

async function definirOcupado(gerente, targetId, { texto, rotulo }) {
    gerente.busyModeEnabled = true;
    gerente.busyStatusText = texto;
    guardarStatusDeOcupado(gerente);
    await gerente.sendReplyWithMimicry(targetId, `✅ *[ROOT_CMD]* ${rotulo} set: "${texto}"`, false);
}

async function enviarCapturaDeTela(gerente, targetChatId) {
    if (!gerente.client || !gerente.isReady) {
        console.warn('[WA-Screenshot] Client not ready — cannot send screenshot.');
        return;
    }

    try {
        console.info('[WA-Screenshot] Capturing primary screen...');

        const imgBuffer = await screenshot({ format: 'png' });

        const media = new MessageMedia(
            'image/png',
            imgBuffer.toString('base64'),
            'nova_screenshot.png'
        );

        const sentMsg = await gerente.client.sendMessage(targetChatId, media, {
            caption: '🖥️ Here is your current PC screen'
        });

        const sentId = sentMsg?.id?._serialized;
        if (sentId) gerente.lembrarPorUmTempo(sentId, 120000);

        console.info('[WA-Screenshot] ✅ Screenshot sent to self-chat');

    } catch (err) {
        console.error('[WA-Screenshot] Capture/send error:', err.message);
        try {
            await gerente.client.sendMessage(
                targetChatId,
                `❌ Screenshot failed: ${err.message}\n\n_${ASSINATURA_DO_ROBO}_`
            );
        } catch (_) { }
    }
}

function capturarTela(gerente, targetId) {
    console.info('[ROOT_CMD] 📸 Screenshot command');
    gerente.handleScreenshotCommand(targetId).catch(err =>
        console.error('[WA-Intelligence] handleScreenshotCommand failed:', err.message)
    );
}

const ACOES_DO_DONO = {
    trancarComputador,
    abrirNavegador,
    responderStatus,
    ligarOcupado,
    desligarOcupado,
    definirOcupado,
    capturarTela
};

module.exports = { ACOES_DO_DONO, enviarCapturaDeTela };
