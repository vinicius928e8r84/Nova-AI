const fs = require('fs');
const path = require('path');
const { assinaturaConfere, resumirArquivo } = require('./atualizador-mac-assinatura');
const { erroDeAtualizacao, localizarAppInstalado, extrairPacote, iniciarTroca, lerFalhaDaTroca } = require('./atualizador-mac-troca');

const ARQUIVO_DA_CHAVE_PUBLICA = path.join(__dirname, 'atualizacao-chave-publica.pem');
const SUFIXO_DA_ASSINATURA = '.sig';

const MENSAGENS = {
  semChave: 'Esta versão do Nova não tem a chave para conferir atualizações. Baixe a versão nova pelo instalador.',
  semPacote: 'A atualização não trouxe o pacote do Mac. O Nova continua como estava.',
  semAssinatura: 'A atualização veio sem a assinatura do Nova e foi recusada. O Nova continua como estava.',
  assinaturaErrada: 'A assinatura da atualização não confere e ela foi recusada. O Nova continua como estava.',
  trocaNaoIniciou: 'Não consegui preparar a troca da versão. O Nova continua como estava.',
  nadaBaixado: 'Não há atualização baixada para instalar. Baixe a atualização primeiro.',
};

function lerChavePublica(arquivo = ARQUIVO_DA_CHAVE_PUBLICA) {
  return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
}

function acharOPacoteZip(provider, info) {
  return provider.resolveFiles(info).find((arquivo) => arquivo.url.pathname.toLowerCase().endsWith('.zip'));
}

function enderecoDaAssinatura(enderecoDoPacote) {
  const endereco = new URL(enderecoDoPacote.href);
  endereco.pathname += SUFIXO_DA_ASSINATURA;
  return endereco;
}

async function descartarPacote(arquivo) {
  await fs.promises.rm(arquivo, { force: true });
}

function criarClasseDoAtualizador(AppUpdater) {
  return class AtualizadorProprioDoMac extends AppUpdater {
    constructor({ lerChave = lerChavePublica, localizar = () => localizarAppInstalado(process.execPath), extrair = extrairPacote, trocar = iniciarTroca } = {}) {
      super();
      this.lerChave = lerChave;
      this.localizar = localizar;
      this.extrair = extrair;
      this.trocar = trocar;
      this.pendente = null;
    }

    async checkForUpdates() {
      const falha = lerFalhaDaTroca(this.app.userDataPath);
      if (falha) this.emit('error', erroDeAtualizacao(falha, 'NOVA_TROCA_FALHOU'));
      return super.checkForUpdates();
    }

    async buscarAssinatura(pacote, opcoes) {
      try {
        const bytes = await this.httpExecutor.downloadToBuffer(enderecoDaAssinatura(pacote.url), { headers: opcoes.requestHeaders, cancellationToken: opcoes.cancellationToken });
        return bytes.toString('utf8');
      } catch (_) {
        throw erroDeAtualizacao(MENSAGENS.semAssinatura, 'NOVA_SEM_ASSINATURA');
      }
    }

    async doDownloadUpdate(opcoes) {
      const { provider, info } = opcoes.updateInfoAndProvider;
      const chavePublica = this.lerChave();
      if (!chavePublica) throw erroDeAtualizacao(MENSAGENS.semChave, 'NOVA_SEM_CHAVE');
      const appAtual = this.localizar();
      const pacote = acharOPacoteZip(provider, info);
      if (!pacote) throw erroDeAtualizacao(MENSAGENS.semPacote, 'NOVA_SEM_PACOTE');
      const assinatura = await this.buscarAssinatura(pacote, opcoes);
      return this.executeDownload({
        fileExtension: 'zip',
        fileInfo: pacote,
        downloadUpdateOptions: opcoes,
        task: (destino, opcoesDoDownload) => this.httpExecutor.download(pacote.url, destino, opcoesDoDownload),
        done: (evento) => this.conferirEPreparar({ evento, versao: info.version, chavePublica, assinatura, appAtual }),
      });
    }

    async conferirEPreparar({ evento, versao, chavePublica, assinatura, appAtual }) {
      const resumo = await resumirArquivo(evento.downloadedFile);
      if (!assinaturaConfere({ chavePublica, assinatura, versao, ...resumo })) {
        await descartarPacote(evento.downloadedFile);
        throw erroDeAtualizacao(MENSAGENS.assinaturaErrada, 'NOVA_ASSINATURA_ERRADA');
      }
      const preparado = await this.extrair({ zip: evento.downloadedFile, appAtual, versao });
      this.pendente = { ...preparado, appAtual };
      this.dispatchUpdateDownloaded(evento);
    }

    quitAndInstall() {
      if (!this.pendente) {
        this.dispatchError(erroDeAtualizacao(MENSAGENS.nadaBaixado, 'NOVA_NADA_BAIXADO'));
        return;
      }
      try {
        this.trocar({ pid: process.pid, ...this.pendente, pastaDeDados: this.app.userDataPath });
      } catch (_) {
        this.dispatchError(erroDeAtualizacao(MENSAGENS.trocaNaoIniciou, 'NOVA_TROCA_NAO_INICIOU'));
        return;
      }
      this.app.quit();
    }
  };
}

const carregarAppUpdater = () => require('electron-updater').AppUpdater;

function escolherAtualizador(carregarPadrao, { plataforma = process.platform, carregarBase = carregarAppUpdater } = {}) {
  if (plataforma !== 'darwin') return carregarPadrao();
  const AtualizadorProprioDoMac = criarClasseDoAtualizador(carregarBase());
  return new AtualizadorProprioDoMac();
}

module.exports = { escolherAtualizador, criarClasseDoAtualizador, lerChavePublica };
