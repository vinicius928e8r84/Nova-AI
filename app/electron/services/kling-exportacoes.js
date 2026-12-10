const fs = require('fs');
const path = require('path');

const PASTA_ANTIGA_DENTRO_DO_APP = path.join(__dirname, '..', '..', 'youtube_auto', 'exports');
const ERROS_DO_RENAME_QUE_PEDEM_COPIA = new Set(['EXDEV', 'EPERM', 'EROFS', 'EACCES']);
const SUFIXO_DA_COPIA_EM_ANDAMENTO = '.copiando';

function descartarSeOTamanhoNaoBate(copia, origem) {
    if (fs.statSync(copia).size === fs.statSync(origem).size) return;
    fs.rmSync(copia, { force: true });
    throw new Error(`a cópia ${copia} saiu com outro tamanho e foi descartada`);
}

function copiarConferindoOTamanho(origem, destino) {
    const copiaEmAndamento = `${destino}${SUFIXO_DA_COPIA_EM_ANDAMENTO}`;
    fs.copyFileSync(origem, copiaEmAndamento);
    descartarSeOTamanhoNaoBate(copiaEmAndamento, origem);
    fs.renameSync(copiaEmAndamento, destino);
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

function* nomesNaPastaNova(destino) {
    yield destino;
    const extensao = path.extname(destino);
    const semExtensao = destino.slice(0, destino.length - extensao.length);
    for (let numero = 2; ; numero++) yield `${semExtensao} (${numero})${extensao}`;
}

function nomeLivreOuNadaSeOVideoJaEsta(origem, destino) {
    for (const nome of nomesNaPastaNova(destino)) {
        if (!fs.existsSync(nome)) return nome;
        if (fs.statSync(nome).size === fs.statSync(origem).size) return null;
    }
}

function moverSemSobrescrever(origem, destino) {
    try {
        const nomeLivre = nomeLivreOuNadaSeOVideoJaEsta(origem, destino);
        if (nomeLivre) moverOuCopiar(origem, nomeLivre);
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
