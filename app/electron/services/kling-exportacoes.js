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

function trazerOsVideosDaPastaAntiga(pasta) {
    if (!fs.existsSync(PASTA_ANTIGA_DENTRO_DO_APP)) return;
    for (const entrada of fs.readdirSync(PASTA_ANTIGA_DENTRO_DO_APP, { withFileTypes: true })) {
        if (entrada.isFile()) moverSemSobrescrever(path.join(PASTA_ANTIGA_DENTRO_DO_APP, entrada.name), path.join(pasta, entrada.name));
    }
}

function pastaDosVideosExportados(app) {
    const pasta = path.join(app.getPath('userData'), 'exports');
    fs.mkdirSync(pasta, { recursive: true });
    trazerOsVideosDaPastaAntiga(pasta);
    return pasta;
}

module.exports = { pastaDosVideosExportados };
