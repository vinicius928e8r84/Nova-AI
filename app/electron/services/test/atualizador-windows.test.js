'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { criarClasseDoAtualizadorDoWindows } = require('../atualizador-windows');
const { assinarPacote, resumirArquivo, gerarParDeChaves } = require('../atualizador-mac-assinatura');

const CONTEUDO_DO_INSTALADOR = 'instalador de mentira da versão 2.0.0';
const URL_DO_INSTALADOR = new URL('http://127.0.0.1:1/Encenario-Setup-2.0.0.exe');

class NsisUpdaterFalso extends EventEmitter {
  constructor() {
    super();
    this.pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-atualizador-win-'));
    this.buscasDeAssinatura = [];
    this.assinaturaNoServidor = null;
    this.recusaDoPadrao = null;
    this.httpExecutor = {
      downloadToBuffer: async (endereco) => {
        this.buscasDeAssinatura.push(endereco.href);
        if (this.assinaturaNoServidor === null) throw new Error('404');
        return Buffer.from(this.assinaturaNoServidor);
      },
    };
  }

  async verifySignature() {
    return this.recusaDoPadrao;
  }

  async doDownloadUpdate() {
    const arquivo = path.join(this.pasta, 'Encenario-Setup-2.0.0.exe');
    fs.writeFileSync(arquivo, CONTEUDO_DO_INSTALADOR);
    const recusa = await this.verifySignature(arquivo);
    if (recusa) {
      fs.rmSync(arquivo, { force: true });
      throw Object.assign(new Error(`não assinado: ${recusa}`), { code: 'ERR_UPDATER_INVALID_SIGNATURE' });
    }
    return [arquivo];
  }
}

const OPCOES_DO_DOWNLOAD = (arquivos = [{ url: URL_DO_INSTALADOR }]) => ({
  updateInfoAndProvider: { provider: { resolveFiles: () => arquivos }, info: { version: '2.0.0' } },
  requestHeaders: {},
  cancellationToken: {},
});

async function criarAtualizador({ chave = true } = {}) {
  const par = gerarParDeChaves();
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-exe-'));
  const modelo = path.join(pasta, 'modelo.exe');
  fs.writeFileSync(modelo, CONTEUDO_DO_INSTALADOR);
  const resumo = await resumirArquivo(modelo);
  fs.rmSync(pasta, { recursive: true, force: true });
  const Classe = criarClasseDoAtualizadorDoWindows(NsisUpdaterFalso);
  const atualizador = new Classe({ lerChave: () => (chave ? par.publicKey : null) });
  const assinar = (dados) => assinarPacote({ chavePrivada: par.privateKey, ...resumo, versao: '2.0.0', ...dados });
  return { atualizador, assinar, outraChave: gerarParDeChaves() };
}

test('com a assinatura certa o instalador é baixado e a assinatura buscada ao lado dele', async () => {
  const { atualizador, assinar } = await criarAtualizador();
  atualizador.assinaturaNoServidor = `${assinar()}\n`;
  const baixados = await atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD());
  assert.strictEqual(baixados.length, 1);
  assert.deepStrictEqual(atualizador.buscasDeAssinatura, ['http://127.0.0.1:1/Encenario-Setup-2.0.0.exe.sig']);
  assert.strictEqual(fs.existsSync(baixados[0]), true);
});

test('assinatura de outra chave, de outra versão ou de outro conteúdo recusa e apaga o instalador', async () => {
  const { atualizador, assinar, outraChave } = await criarAtualizador();
  const adulteradas = [
    assinarPacote({ chavePrivada: outraChave.privateKey, versao: '2.0.0', sha512: 'x', tamanho: 1 }),
    assinar({ versao: '1.0.0' }),
    assinar({ sha512: 'conteudo-diferente' }),
    assinar({ tamanho: 1 }),
    'lixo',
  ];
  for (const assinatura of adulteradas) {
    atualizador.assinaturaNoServidor = assinatura;
    await assert.rejects(atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD()), { code: 'ERR_UPDATER_INVALID_SIGNATURE', message: /A assinatura da atualização não confere/ });
    assert.strictEqual(fs.existsSync(path.join(atualizador.pasta, 'Encenario-Setup-2.0.0.exe')), false);
  }
});

test('a recusa que já vem do electron-updater continua valendo', async () => {
  const { atualizador, assinar } = await criarAtualizador();
  atualizador.assinaturaNoServidor = assinar();
  atualizador.recusaDoPadrao = 'publicador diferente';
  await assert.rejects(atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD()), { code: 'ERR_UPDATER_INVALID_SIGNATURE', message: /publicador diferente/ });
});

test('sem arquivo de assinatura, sem chave ou sem instalador nada é baixado e a mensagem vem em português', async () => {
  const semAssinatura = await criarAtualizador();
  await assert.rejects(semAssinatura.atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD()), { code: 'NOVA_SEM_ASSINATURA', message: 'A atualização veio sem a assinatura do Encenario e foi recusada. O Encenario continua como estava.' });

  const semChave = await criarAtualizador({ chave: false });
  await assert.rejects(semChave.atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD()), { code: 'NOVA_SEM_CHAVE' });

  const semInstalador = await criarAtualizador();
  await assert.rejects(semInstalador.atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD([{ url: new URL('http://127.0.0.1:1/Encenario.zip') }])), { code: 'NOVA_SEM_PACOTE' });

  for (const { atualizador } of [semAssinatura, semChave, semInstalador]) {
    assert.strictEqual(fs.existsSync(path.join(atualizador.pasta, 'Encenario-Setup-2.0.0.exe')), false);
  }
});
