const fs = require('fs');
const path = require('path');

const PASTA_ANTIGA_DENTRO_DO_APP = path.join(__dirname, '..', '..', 'youtube_auto', 'exports');
const ERROS_DO_RENAME_QUE_PEDEM_COPIA = new Set(['EXDEV', 'EPERM', 'EROFS']);

function copiarConferindoOTamanho(origem, destino) {
    fs.copyFileSync(origem, destino, fs.constants.COPYFILE_EXCL);
    if (fs.statSync(destino).size === fs.statSync(origem).size) return;
    fs.rmSync(destino, { force: true });
    throw new Error(`a cópia ${destino} saiu com outro tamanho e foi descartada`);
}

function apagarOOriginalSePuder(origem) {
    try {
        fs.unlinkSync(origem);
    } catch (erro) {
        console.error('[KlingService] O vídeo foi copiado para a pasta nova, mas o original ficou na pasta antiga:', origem, erro.message);
    }
}

function moverOuCopiar(origem, destino) {
    try {
        fs.renameSync(origem, destino);
    } catch (erro) {
        if (!ERROS_DO_RENAME_QUE_PEDEM_COPIA.has(erro.code)) throw erro;
        copiarConferindoOTamanho(origem, destino);
        apagarOOriginalSePuder(origem);
    }
}

function moverSemSobrescrever(origem, destino) {
    if (fs.existsSync(destino)) return;
    try {
        moverOuCopiar(origem, destino);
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
