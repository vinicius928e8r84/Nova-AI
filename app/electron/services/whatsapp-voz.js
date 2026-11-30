'use strict';

const path = require('path');
const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const { ehMensagemDeVoz, textoDaTranscricao, motivoDaFalhaNaTranscricao } = require('./whatsapp-mensagem');

function formularioDeAudio(base64Data) {
    const form = new FormData();
    form.append('file', Buffer.from(base64Data, 'base64'), {
        filename: 'audio.ogg',
        contentType: 'audio/ogg'
    });
    form.append('model', 'whisper-large-v3');
    form.append('response_format', 'json');
    return form;
}

function chaveDaGroq(pastaDeDados) {
    let apiKey = process.env.GROQ_API_KEY;
    const keyPath = path.join(pastaDeDados, 'groq_key.json');

    if (fs.existsSync(keyPath)) {
        const data = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
        if (data.apiKey) apiKey = data.apiKey;
    }

    return apiKey;
}

async function transcreverAudio(base64Data, pastaDeDados) {
    try {
        const apiKey = chaveDaGroq(pastaDeDados);

        if (!apiKey) {
            console.error('[WhatsApp] Groq API key missing for transcription.');
            return null;
        }

        const form = formularioDeAudio(base64Data);
        const response = await axios.post(
            'https://api.groq.com/openai/v1/audio/transcriptions',
            form,
            {
                headers: {
                    ...form.getHeaders(),
                    Authorization: `Bearer ${apiKey}`
                },
                timeout: 45000,
                maxBodyLength: Infinity
            }
        );

        return textoDaTranscricao(response);
    } catch (error) {
        console.error('[WhatsApp] Transcription error:', motivoDaFalhaNaTranscricao(error));
        return null;
    }
}

async function transcreverMensagemDeVoz(msg, pastaDeDados) {
    if (!ehMensagemDeVoz(msg)) return;

    console.info('[WhatsApp] Voice message detected. Downloading media...');
    try {
        const media = await msg.downloadMedia();
        if (!media?.data) return;

        console.info('[WhatsApp] Voice buffer downloaded. Sending to Whisper...');
        const transcript = await transcreverAudio(media.data, pastaDeDados);
        if (!transcript) {
            console.warn('[WhatsApp] Transcription failed or empty.');
            return;
        }

        console.info(`[WhatsApp] Voice message transcribed: "${transcript}"`);
        msg.body = transcript;
    } catch (err) {
        console.error('[WhatsApp] Voice processing error:', err.message);
    }
}

module.exports = { transcreverMensagemDeVoz };
