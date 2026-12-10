const fs = require('fs');
const path = require('path');

const PASTA_ANTIGA_DENTRO_DO_APP = path.join(__dirname, '..', '..', 'youtube_auto', 'exports');

function moverSemSobrescrever(origem, destino) {
    if (fs.existsSync(destino)) return;
    try {
        fs.renameSync(origem, destino);
    } catch (erro) {
        console.error('[KlingService] Não foi possível trazer o vídeo da pasta antiga:', origem, erro.message);
    }
}

function trazerOsVideosDaPastaAntiga(pastaAntiga, pasta) {
    if (!fs.existsSync(pastaAntiga)) return;
    for (const entrada of fs.readdirSync(pastaAntiga, { withFileTypes: true })) {
        if (entrada.isFile()) moverSemSobrescrever(path.join(pastaAntiga, entrada.name), path.join(pasta, entrada.name));
    }
}

function pastaDosVideosExportados(app, pastaAntiga = PASTA_ANTIGA_DENTRO_DO_APP) {
    const pasta = path.join(app.getPath('userData'), 'exports');
    fs.mkdirSync(pasta, { recursive: true });
    trazerOsVideosDaPastaAntiga(pastaAntiga, pasta);
    return pasta;
}

module.exports = { PASTA_ANTIGA_DENTRO_DO_APP, pastaDosVideosExportados };
