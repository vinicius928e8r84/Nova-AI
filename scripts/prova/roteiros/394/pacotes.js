'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { NOME_DO_APP, raizDoHead, portasDaProva, registrar, executar } = require('./ambiente');

const servicos = (nome) => require(path.join(raizDoHead, 'app', 'electron', 'services', nome));
const ARQUIVO_DA_CHAVE_PUBLICA = path.join('app', 'electron', 'services', 'atualizacao-chave-publica.js');
const TEMPO_DO_EMPACOTAMENTO = 840000;
const ENTRADA_DA_PROVA = path.join('electron', 'prova-entrada.js');

function clonarNodeModules(destino) {
  const origem = fs.realpathSync(path.join(raizDoHead, 'app', 'node_modules'));
  const alvo = path.join(destino, 'app', 'node_modules');
  try {
    executar('/bin/cp', ['-Rc', origem, alvo]);
  } catch (_) {
    fs.rmSync(alvo, { recursive: true, force: true });
    executar('/bin/cp', ['-R', origem, alvo]);
  }
}

function gravarEntradaDaProva({ repo, dadosDoApp, documentosDoApp, trabalho }) {
  const linhas = [
    "const { app } = require('electron');",
    `app.setPath('userData', ${JSON.stringify(dadosDoApp)});`,
    `app.setPath('documents', ${JSON.stringify(documentosDoApp)});`,
    `app.commandLine.appendSwitch('remote-debugging-port', '${portasDaProva(trabalho).cdp}');`,
    "require('./main.js');",
  ];
  fs.writeFileSync(path.join(repo, 'app', ENTRADA_DA_PROVA), `${linhas.join('\n')}\n`);
}

function gravarChaves({ repo, chaves }) {
  const { gerarParDeChaves } = servicos('atualizador-mac-assinatura');
  for (const [nome, par] of [['certa', gerarParDeChaves()], ['errada', gerarParDeChaves()]]) {
    fs.mkdirSync(path.join(chaves, nome), { recursive: true });
    fs.writeFileSync(path.join(chaves, nome, 'privada.pem'), par.privateKey, { mode: 0o600 });
    if (nome === 'certa') fs.writeFileSync(path.join(repo, ARQUIVO_DA_CHAVE_PUBLICA), `module.exports = { chavePublica: ${JSON.stringify(par.publicKey)} };
`);
  }
}

function prepararFonte(caminhos) {
  if (fs.existsSync(path.join(caminhos.repo, ARQUIVO_DA_CHAVE_PUBLICA))) return;
  fs.mkdirSync(caminhos.repo, { recursive: true });
  const pacote = path.join(caminhos.trabalho, 'fonte.tar');
  executar('git', ['archive', '--format=tar', '-o', pacote, 'HEAD', 'app'], { cwd: raizDoHead });
  executar('/usr/bin/tar', ['-xf', pacote, '-C', caminhos.repo]);
  fs.rmSync(pacote);
  clonarNodeModules(caminhos.repo);
  gravarChaves(caminhos);
  gravarEntradaDaProva(caminhos);
  registrar('fonte do app copiada, node_modules clonado, par de chaves de teste gerado e pastas de dados e de documentos do app apontadas para a pasta da prova');
}

function ambienteDoEmpacotador() {
  const ambiente = { ...process.env, HOME: os.userInfo().homedir };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  return ambiente;
}

function argumentosDoEmpacotador({ versao, saida, portaDoFeed }) {
  return [
    '--mac', 'zip', '--arm64', '--publish', 'never', '--config.npmRebuild=false',
    '--config.appId=local.nova.prova382', `--config.productName=${NOME_DO_APP}`,
    '--config.extraMetadata.name=nova-prova382', `--config.extraMetadata.productName=${NOME_DO_APP}`,
    `--config.extraMetadata.version=${versao}`, `--config.extraMetadata.main=${ENTRADA_DA_PROVA}`,
    '--config.publish.provider=generic', `--config.publish.url=http://127.0.0.1:${portaDoFeed}/`,
    `--config.directories.output=${saida}`,
  ];
}

function empacotar({ caminhos, versao, saida }) {
  prepararFonte(caminhos);
  const registroDoBuild = path.join(caminhos.trabalho, `empacotar-${versao}.log`);
  const descritor = fs.openSync(registroDoBuild, 'w');
  const inicio = Date.now();
  const resultado = spawnSync(path.join(caminhos.repo, 'app', 'node_modules', '.bin', 'electron-builder'), argumentosDoEmpacotador({ versao, saida, portaDoFeed: portasDaProva(caminhos.trabalho).feed }), {
    cwd: path.join(caminhos.repo, 'app'), env: ambienteDoEmpacotador(), stdio: ['ignore', descritor, descritor], timeout: TEMPO_DO_EMPACOTAMENTO,
  });
  fs.closeSync(descritor);
  if (resultado.status !== 0) throw new Error(`electron-builder saiu com ${resultado.status}\n${fs.readFileSync(registroDoBuild, 'utf8').slice(-2500)}`);
  registrar(`app ${versao} empacotado com electron-builder em ${Math.round((Date.now() - inicio) / 1000)} s: ${fs.readdirSync(saida).join(', ')}`);
}

function acharOZip(saida) {
  return path.join(saida, fs.readdirSync(saida).find((nome) => nome.endsWith('.zip')));
}

function assinarCopia({ zip, versao, chavePrivada, pasta }) {
  fs.mkdirSync(pasta, { recursive: true });
  const copia = path.join(pasta, path.basename(zip));
  fs.copyFileSync(zip, copia);
  executar(process.execPath, [path.join(raizDoHead, 'scripts', 'atualizacao', 'assinar.js'), copia, versao, chavePrivada]);
  const assinatura = fs.readFileSync(`${copia}.sig`, 'utf8');
  fs.rmSync(pasta, { recursive: true, force: true });
  return assinatura;
}

async function ymlDoFeed({ versao, zip }) {
  const { resumirArquivo } = servicos('atualizador-mac-assinatura');
  const { sha512, tamanho } = await resumirArquivo(zip);
  const nome = path.basename(zip);
  return `version: ${versao}\nfiles:\n  - url: ${nome}\n    sha512: ${sha512}\n    size: ${tamanho}\npath: ${nome}\nsha512: ${sha512}\nreleaseDate: '2026-11-30T12:00:00.000Z'\n`;
}

async function publicarNoFeed({ caminhos, zip, assinatura, versao }) {
  fs.rmSync(caminhos.feed, { recursive: true, force: true });
  fs.mkdirSync(caminhos.feed, { recursive: true });
  const nome = path.basename(zip);
  fs.copyFileSync(zip, path.join(caminhos.feed, nome));
  fs.writeFileSync(path.join(caminhos.feed, 'latest-mac.yml'), await ymlDoFeed({ versao, zip }));
  if (assinatura) fs.writeFileSync(path.join(caminhos.feed, `${nome}.sig`), assinatura);
  registrar(`feed publicado: ${fs.readdirSync(caminhos.feed).join(', ')}`);
}

function criarZipAdulterado({ caminhos, zip }) {
  fs.mkdirSync(caminhos.adulterado, { recursive: true });
  const adulterado = path.join(caminhos.adulterado, path.basename(zip));
  fs.copyFileSync(zip, adulterado);
  fs.appendFileSync(adulterado, Buffer.from('lixo-do-atacante'));
  return adulterado;
}

module.exports = { gravarEntradaDaProva, prepararFonte, empacotar, acharOZip, assinarCopia, publicarNoFeed, criarZipAdulterado };
