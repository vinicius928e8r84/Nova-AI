const { assinaturaConfere, resumirArquivo } = require('./atualizador-mac-assinatura');
const { erroDeAtualizacao } = require('./atualizador-mac-troca');
const { lerChavePublica, enderecoDaAssinatura, MENSAGENS } = require('./atualizador-mac');

const EXTENSAO_DO_INSTALADOR = '.exe';

function acharOInstalador(provider, info) {
  return provider.resolveFiles(info).find((arquivo) => arquivo.url.pathname.toLowerCase().endsWith(EXTENSAO_DO_INSTALADOR));
}

function criarClasseDoAtualizadorDoWindows(NsisUpdater) {
  return class AtualizadorAssinadoDoWindows extends NsisUpdater {
    constructor({ lerChave = lerChavePublica } = {}) {
      super();
      this.lerChave = lerChave;
      this.conferencia = null;
    }

    async buscarAssinatura(instalador, opcoes) {
      try {
        const bytes = await this.httpExecutor.downloadToBuffer(enderecoDaAssinatura(instalador.url), { headers: opcoes.requestHeaders, cancellationToken: opcoes.cancellationToken });
        return bytes.toString('utf8');
      } catch (_) {
        throw erroDeAtualizacao(MENSAGENS.semAssinatura, 'NOVA_SEM_ASSINATURA');
      }
    }

    async doDownloadUpdate(opcoes) {
      const { provider, info } = opcoes.updateInfoAndProvider;
      const chavePublica = this.lerChave();
      if (!chavePublica) throw erroDeAtualizacao(MENSAGENS.semChave, 'NOVA_SEM_CHAVE');
      const instalador = acharOInstalador(provider, info);
      if (!instalador) throw erroDeAtualizacao(MENSAGENS.semPacote, 'NOVA_SEM_PACOTE');
      const assinatura = await this.buscarAssinatura(instalador, opcoes);
      this.conferencia = { versao: info.version, chavePublica, assinatura };
      return super.doDownloadUpdate(opcoes);
    }

    async verifySignature(arquivoBaixado) {
      const recusadoPeloPadrao = await super.verifySignature(arquivoBaixado);
      if (recusadoPeloPadrao) return recusadoPeloPadrao;
      const { versao, chavePublica, assinatura } = this.conferencia;
      const resumo = await resumirArquivo(arquivoBaixado);
      return assinaturaConfere({ chavePublica, assinatura, versao, ...resumo }) ? null : MENSAGENS.assinaturaErrada;
    }
  };
}

module.exports = { criarClasseDoAtualizadorDoWindows };
