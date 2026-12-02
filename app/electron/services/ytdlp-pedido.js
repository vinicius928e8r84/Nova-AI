const LIMITE_DA_PLAYLIST = 50;

function primeiroResultado(resposta, lista, erro) {
    const itens = resposta && resposta[lista];
    if (!itens || itens.length === 0) throw new Error(erro);
    return itens[0];
}

const buscarNoYtSearch = consulta => require('yt-search')(consulta);

async function buscarPlaylist(consulta) {
    const playlist = primeiroResultado(await buscarNoYtSearch(consulta + ' full playlist'), 'playlists', 'No playlist found.');
    return { url: playlist.url, title: playlist.title, totalCount: playlist.videoCount || 1 };
}

async function buscarVideo(consulta) {
    const video = primeiroResultado(await buscarNoYtSearch(consulta), 'videos', 'No video found.');
    return { url: video.url, title: video.title, totalCount: 1 };
}

function buscarNoYoutube(pedido) {
    return pedido.type === 'playlist' ? buscarPlaylist(pedido.searchQuery) : buscarVideo(pedido.searchQuery);
}

class DownloadDoPedido {
    constructor(pedido, alvo) {
        this.pedido = pedido;
        this.alvo = alvo;
        this.arquivoAtual = 1;
    }

    get ehPlaylist() { return this.pedido.type === 'playlist'; }
    get totalBaixavel() { return Math.min(this.alvo.totalCount, LIMITE_DA_PLAYLIST); }
    get contagem() { return `${this.arquivoAtual} / ${this.totalBaixavel}`; }
    get tituloNaTela() { return this.alvo.title + (this.ehPlaylist ? ' [Playlist]' : ''); }

    progressoNaTela(progresso, velocidade, eta) {
        return {
            status: 'DOWNLOADING',
            title: this.tituloNaTela,
            format: this.pedido.format,
            progress: progresso,
            speed: velocidade,
            eta,
            fileCount: this.contagem
        };
    }

    conclusaoNaTela() {
        return { status: 'COMPLETE', title: this.alvo.title, format: this.pedido.format, fileCount: `${this.totalBaixavel}`, saveLocation: 'Nova Downloads' };
    }

    concluirArquivo() {
        this.arquivoAtual++;
    }
}

module.exports = { LIMITE_DA_PLAYLIST, DownloadDoPedido, buscarNoYoutube };
