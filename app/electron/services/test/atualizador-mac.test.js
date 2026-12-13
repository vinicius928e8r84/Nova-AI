'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { escolherAtualizador, criarClasseDoAtualizador, lerChavePublica } = require('../atualizador-mac');
const { assinarPacote, resumirArquivo, gerarParDeChaves } = require('../atualizador-mac-assinatura');

const CONTEUDO_DO_ZIP = 'zip de mentira da versão 2.0.0';
const URL_DO_ZIP = new URL('http://127.0.0.1:1/Nova-2.0.0.zip');

class AppUpdaterFalso extends EventEmitter {
  constructor() {
    super();
    this.pastaDeDados = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-atualizador-'));
    this.app = { userDataPath: this.pastaDeDados, quit: () => this.eventos.push('quit') };
    this.eventos = [];
    this.buscasDeAssinatura = [];
    this.assinaturaNoServidor = null;
    this.httpExecutor = {
      downloadToBuffer: async (endereco) => {
        this.buscasDeAssinatura.push(endereco.href);
        if (this.assinaturaNoServidor === null) throw new Error('404');
        return Buffer.from(this.assinaturaNoServidor);
      },
      download: async (endereco, destino) => {
        this.eventos.push(['download', endereco.href]);
        fs.writeFileSync(destino, CONTEUDO_DO_ZIP);
      },
    };
    this.checagens = 0;
  }

  async checkForUpdates() {
    this.checagens += 1;
    return { updateInfo: { version: '2.0.0' } };
  }

  async executeDownload({ task, done }) {
    const arquivo = path.join(this.pastaDeDados, 'Nova-2.0.0.zip');
    await task(arquivo, {});
    await done({ version: '2.0.0', downloadedFile: arquivo });
    return [arquivo];
  }

  dispatchUpdateDownloaded(evento) {
    this.emit('update-downloaded', evento);
  }

  dispatchError(erro) {
    this.emit('error', erro);
  }
}

const OPCOES_DO_DOWNLOAD = (arquivos = [{ url: URL_DO_ZIP }]) => ({
  updateInfoAndProvider: { provider: { resolveFiles: () => arquivos }, info: { version: '2.0.0' } },
  requestHeaders: {},
  cancellationToken: {},
});

async function criarAtualizador({ chave = true } = {}) {
  const par = gerarParDeChaves();
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-zip-'));
  const zip = path.join(pasta, 'modelo.zip');
  fs.writeFileSync(zip, CONTEUDO_DO_ZIP);
  const resumo = await resumirArquivo(zip);
  fs.rmSync(pasta, { recursive: true, force: true });
  const chamadas = [];
  const Classe = criarClasseDoAtualizador(AppUpdaterFalso);
  const atualizador = new Classe({
    lerChave: () => (chave ? par.publicKey : null),
    localizar: () => '/A/Nova.app',
    extrair: async (dados) => {
      chamadas.push(['extrair', dados.versao, path.basename(dados.zip)]);
      return { trabalho: '/A/.nova-atualizacao-2.0.0', appNovo: '/A/.nova-atualizacao-2.0.0/extraido/Nova.app' };
    },
    trocar: (dados) => chamadas.push(['trocar', dados]),
  });
  atualizador.erros = [];
  atualizador.baixados = [];
  atualizador.on('error', (erro) => atualizador.erros.push(erro));
  atualizador.on('update-downloaded', (evento) => atualizador.baixados.push(evento.version));
  const assinar = (dados) => assinarPacote({ chavePrivada: par.privateKey, ...resumo, versao: '2.0.0', ...dados });
  return { atualizador, chamadas, assinar, outraChave: gerarParDeChaves() };
}

test('com assinatura certa o pacote é baixado, conferido, extraído e avisado como baixado', async () => {
  const { atualizador, chamadas, assinar } = await criarAtualizador();
  atualizador.assinaturaNoServidor = `${assinar()}\n`;
  const baixados = await atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD());
  assert.strictEqual(baixados.length, 1);
  assert.deepStrictEqual(atualizador.buscasDeAssinatura, ['http://127.0.0.1:1/Nova-2.0.0.zip.sig']);
  assert.deepStrictEqual(atualizador.baixados, ['2.0.0']);
  assert.deepStrictEqual(atualizador.erros, []);
  assert.deepStrictEqual(chamadas, [['extrair', '2.0.0', 'Nova-2.0.0.zip']]);
});

test('install: troca com o pid do app, fecha o app e só depois de baixar', async () => {
  const { atualizador, chamadas, assinar } = await criarAtualizador();
  atualizador.quitAndInstall();
  assert.match(atualizador.erros[0].message, /Não há atualização baixada/);
  assert.deepStrictEqual(atualizador.eventos, []);

  atualizador.assinaturaNoServidor = assinar();
  await atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD());
  chamadas.length = 0;
  atualizador.quitAndInstall();
  assert.strictEqual(chamadas.length, 1);
  assert.deepStrictEqual(chamadas[0][1], {
    pid: process.pid,
    trabalho: '/A/.nova-atualizacao-2.0.0',
    appNovo: '/A/.nova-atualizacao-2.0.0/extraido/Nova.app',
    appAtual: '/A/Nova.app',
    pastaDeDados: atualizador.pastaDeDados,
  });
  assert.deepStrictEqual(atualizador.eventos.filter((e) => e === 'quit'), ['quit']);
});

test('pacote com assinatura de outra chave, de outra versão ou de outro conteúdo é recusado e descartado', async () => {
  const { atualizador, chamadas, assinar, outraChave } = await criarAtualizador();
  const adulteradas = [
    assinarPacote({ chavePrivada: outraChave.privateKey, versao: '2.0.0', sha512: 'x', tamanho: 1 }),
    assinar({ versao: '1.0.0' }),
    assinar({ sha512: 'conteudo-diferente' }),
    assinar({ tamanho: 1 }),
  ];
  for (const assinatura of adulteradas) {
    atualizador.assinaturaNoServidor = assinatura;
    await assert.rejects(atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD()), { code: 'NOVA_ASSINATURA_ERRADA', message: 'A assinatura da atualização não confere e ela foi recusada. O Encenario continua como estava.' });
    assert.strictEqual(fs.existsSync(path.join(atualizador.pastaDeDados, 'Nova-2.0.0.zip')), false);
  }
  assert.deepStrictEqual(chamadas, []);
  assert.deepStrictEqual(atualizador.baixados, []);
  atualizador.quitAndInstall();
  assert.match(atualizador.erros[0].message, /Não há atualização baixada/);
  assert.deepStrictEqual(atualizador.eventos.filter((e) => e === 'quit'), []);
});

test('sem arquivo de assinatura, sem chave ou sem zip, nada é baixado e a mensagem vem em português', async () => {
  const semAssinatura = await criarAtualizador();
  await assert.rejects(semAssinatura.atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD()), { code: 'NOVA_SEM_ASSINATURA', message: 'A atualização veio sem a assinatura do Encenario e foi recusada. O Encenario continua como estava.' });

  const semChave = await criarAtualizador({ chave: false });
  await assert.rejects(semChave.atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD()), { code: 'NOVA_SEM_CHAVE', message: 'Esta versão do Encenario não tem a chave para conferir atualizações. Baixe a versão nova pelo instalador.' });

  const semZip = await criarAtualizador();
  await assert.rejects(semZip.atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD([{ url: new URL('http://127.0.0.1:1/Nova.dmg') }])), { code: 'NOVA_SEM_PACOTE', message: 'A atualização não trouxe o pacote do Mac. O Encenario continua como estava.' });

  for (const { atualizador } of [semAssinatura, semChave, semZip]) assert.deepStrictEqual(atualizador.eventos, []);
});

test('se a troca não consegue começar, o app não fecha e o erro vai para a janela', async () => {
  const { atualizador, assinar } = await criarAtualizador();
  atualizador.trocar = () => { throw new Error('sem disco'); };
  atualizador.assinaturaNoServidor = assinar();
  await atualizador.doDownloadUpdate(OPCOES_DO_DOWNLOAD());
  atualizador.quitAndInstall();
  assert.strictEqual(atualizador.erros[0].message, 'Não consegui preparar a troca da versão. O Encenario continua como estava.');
  assert.deepStrictEqual(atualizador.eventos.filter((e) => e === 'quit'), []);
});

test('a próxima busca conta uma falha deixada pelo script da troca, uma vez só', async () => {
  const { atualizador } = await criarAtualizador();
  fs.writeFileSync(path.join(atualizador.pastaDeDados, 'atualizacao-falhou.txt'), 'A versão nova não abriu. Voltei para a versão anterior.\n');
  assert.deepStrictEqual(await atualizador.checkForUpdates(), { updateInfo: { version: '2.0.0' } });
  assert.deepStrictEqual(atualizador.erros.map((erro) => erro.message), ['A versão nova não abriu. Voltei para a versão anterior.']);
  await atualizador.checkForUpdates();
  assert.strictEqual(atualizador.erros.length, 1);
  assert.strictEqual(atualizador.checagens, 2);
});

test('escolherAtualizador usa o do electron-updater no Linux, o próprio no Mac e o assinado no Windows', () => {
  const padrao = { nome: 'electron-updater' };
  assert.strictEqual(escolherAtualizador(() => padrao, { plataforma: 'linux' }), padrao);
  const assinadoDoWindows = escolherAtualizador(() => padrao, { plataforma: 'win32', carregarNsis: () => AppUpdaterFalso });
  assert.ok(assinadoDoWindows instanceof AppUpdaterFalso);
  assert.strictEqual(typeof assinadoDoWindows.verifySignature, 'function');
  const proprio = escolherAtualizador(() => padrao, { plataforma: 'darwin', carregarBase: () => AppUpdaterFalso });
  assert.ok(proprio instanceof AppUpdaterFalso);
  assert.strictEqual(typeof proprio.quitAndInstall, 'function');
});

test('lerChavePublica devolve o texto da chave e null quando o app não traz a chave', () => {
  assert.strictEqual(lerChavePublica(null), null);
  assert.strictEqual(lerChavePublica(''), null);
  assert.strictEqual(lerChavePublica('texto da chave'), 'texto da chave');
});

test('a chave pública que vai dentro do app é uma chave Ed25519 pública', () => {
  const chave = crypto.createPublicKey(lerChavePublica());
  assert.strictEqual(chave.asymmetricKeyType, 'ed25519');
});
