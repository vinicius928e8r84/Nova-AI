'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { assinarZip } = require('../atualizacao/assinar');
const { aspas } = require('../prova/processo');
const { itensQueFaltam, copiarInsumos, OBRIGATORIOS } = require('./insumos');
const { lerVersao, compararVersoes } = require('./versao');
const { prepararPythonEmbutido } = require('./python-embutido-windows');
const { conferirPacoteWindows } = require('./pacote-windows');

const SERVIDOR_PONTE = 'vps';
const SERVIDOR_DO_MAC = 'fm-mac';
const TRAVA_DO_MAC = '/tmp/fm-mac.lock';
const ESPERA_DA_TRAVA_DO_MAC = 3600;
const TEMPO_DO_BUILD = 90 * 60 * 1000;
const TEMPO_DO_COMANDO_CURTO = 10 * 60 * 1000;
const COMMIT_COMPLETO = /^[0-9a-f]{40}$/;

function pastasPadrao(casa = os.homedir()) {
  return {
    cache: path.join(casa, '.cache', 'nova-release'),
    config: path.join(casa, '.config', 'nova-release'),
  };
}

function rodarRegistrando({ comando, args, cwd, env, entrada, tempo = TEMPO_DO_COMANDO_CURTO, arquivoDeLog, saidaParaArquivo }) {
  return new Promise((resolve, reject) => {
    const filho = spawn(comando, args, { cwd, env: env || process.env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let texto = '';
    let erro = '';
    const relogio = setTimeout(() => filho.kill('SIGKILL'), tempo);
    const gravarLog = (pedaco) => {
      if (arquivoDeLog) fs.appendFileSync(arquivoDeLog, pedaco);
    };
    if (saidaParaArquivo) filho.stdout.pipe(fs.createWriteStream(saidaParaArquivo));
    else filho.stdout.on('data', (pedaco) => { texto += pedaco; gravarLog(pedaco); });
    filho.stderr.on('data', (pedaco) => { erro += pedaco; gravarLog(pedaco); });
    filho.stdin.on('error', () => null);
    filho.on('error', (falha) => { clearTimeout(relogio); reject(new Error(`${comando}: ${falha.message}`)); });
    filho.on('close', (codigo) => {
      clearTimeout(relogio);
      if (codigo === 0) resolve({ saida: texto, erro });
      else reject(new Error(`${[comando, ...args].join(' ').slice(0, 160)} saiu com ${codigo === null ? 'tempo esgotado' : codigo}: ${(erro || texto).trim().split('\n').slice(-6).join(' | ')}`));
    });
    filho.stdin.end(entrada || '');
  });
}

function criarPassos({ repositorio, ref = 'main', pastas = pastasPadrao(), arquivoDaChavePrivada, arquivoDeLog, registrar, executar = rodarRegistrando, baixar }) {
  const fonte = path.join(pastas.cache, 'fonte');
  const app = path.join(fonte, 'app');
  const saidas = path.join(pastas.cache, 'saidas');
  const insumosDoWindows = path.join(pastas.config, 'insumos', 'windows');
  const chavePrivada = arquivoDaChavePrivada || path.join(pastas.config, 'atualizacao-chave-privada.pem');
  const rodar = (comando, args, opcoes = {}) => executar({ comando, args, arquivoDeLog, ...opcoes });
  const git = (args, opcoes = {}) => rodar('git', args, { cwd: fonte, ...opcoes });
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');

  async function prepararDependencias() {
    const marca = path.join(pastas.cache, 'dependencias.sha');
    const atual = crypto.createHash('sha256').update(fs.readFileSync(path.join(app, 'package-lock.json'))).digest('hex');
    const anterior = fs.existsSync(marca) ? fs.readFileSync(marca, 'utf8').trim() : '';
    if (fs.existsSync(path.join(app, 'node_modules')) && anterior === atual) return;
    registrar('instalando dependências do app');
    const node = (args, cwd = app) => rodar(process.execPath, args, { cwd, tempo: TEMPO_DO_BUILD });
    await node([npmCli, 'ci', '--ignore-scripts']);
    await node(['node_modules/electron/install.js']);
    await node(['lib/cloudflared.js', 'bin', 'install'], path.join(app, 'node_modules', 'cloudflared'));
    await node(['scripts/postinstall.js']);
    await node([npmCli, '--prefix', 'electron/services/iphone-setup', 'install']);
    fs.writeFileSync(marca, atual);
  }

  async function prepararFonte() {
    fs.mkdirSync(pastas.cache, { recursive: true });
    if (!fs.existsSync(path.join(fonte, '.git'))) await rodar('git', ['clone', `https://github.com/${repositorio}.git`, fonte], { tempo: TEMPO_DO_BUILD });
    await git(['fetch', '--tags', '--force', 'origin', ref]);
    await git(['checkout', '--detach', 'FETCH_HEAD']);
    await git(['clean', '-fdq']);
    const { saida } = await git(['rev-parse', 'HEAD']);
    const commit = saida.trim();
    const versaoDoApp = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).version;
    registrar(`fonte em ${commit.slice(0, 12)} (app ${versaoDoApp})`);
    await prepararDependencias();
    return { commit, versaoDoApp };
  }

  async function listarReleases() {
    const { saida } = await rodar('gh', ['api', `repos/${repositorio}/releases`, '--paginate', '--jq', '.[] | {tag: .tag_name, rascunho: .draft, preRelease: .prerelease, arquivos: [.assets[].name]} | tojson']);
    return saida.split('\n').filter(Boolean).map((linha) => JSON.parse(linha));
  }

  async function tagsDosReleases() {
    return (await listarReleases()).map((release) => release.tag);
  }

  async function ultimoRelease() {
    const publicados = (await listarReleases()).filter((release) => !release.rascunho && !release.preRelease && lerVersao(release.tag));
    if (!publicados.length) return null;
    const maior = publicados.sort((a, b) => compararVersoes(lerVersao(a.tag), lerVersao(b.tag))).pop();
    const { saida } = await git(['rev-list', '-n', '1', maior.tag]);
    const commit = saida.trim();
    if (!COMMIT_COMPLETO.test(commit)) throw new Error(`Não achei o commit da tag ${maior.tag}`);
    return { versao: maior.tag.replace(/^v/, ''), commit, plataformas: { windows: maior.arquivos.includes('latest.yml'), mac: maior.arquivos.includes('latest-mac.yml') } };
  }

  async function arquivosAlterados(de, para) {
    const { saida } = await git(['diff', '--name-only', `${de}..${para}`]);
    return saida.split('\n').filter(Boolean);
  }

  async function noMac(script, args, opcoes = {}) {
    const remoto = `export PATH=/opt/homebrew/bin:$PATH; ${opcoes.travar ? `lockf -t ${ESPERA_DA_TRAVA_DO_MAC} ${TRAVA_DO_MAC} ` : ''}bash -s -- ${args.map(aspas).join(' ')}`;
    return rodar('ssh', [SERVIDOR_PONTE, `ssh ${SERVIDOR_DO_MAC} ${aspas(remoto)}`], { entrada: fs.readFileSync(path.join(__dirname, script), 'utf8'), tempo: opcoes.tempo });
  }

  async function itensFaltando(plataforma) {
    if (plataforma === 'windows') return itensQueFaltam(insumosDoWindows, 'windows');
    const { saida } = await noMac('conferir-insumos-mac.sh', OBRIGATORIOS.mac);
    return saida.split('\n').map((linha) => linha.trim()).filter(Boolean);
  }

  async function incluirPythonEChromium() {
    const rodarLongo = (comando, args) => rodar(comando, args, { tempo: TEMPO_DO_BUILD });
    const embutido = await prepararPythonEmbutido({ cache: pastas.cache, requisitos: path.join(app, 'requirements.txt'), rodar: rodarLongo, baixar });
    fs.cpSync(embutido, path.join(app, 'resources', 'python'), { recursive: true });
    await rodar(process.execPath, ['scripts/baixar-navegador.js'], { cwd: app, tempo: TEMPO_DO_BUILD });
  }

  async function construirWindows({ versao }) {
    const saida = path.join(saidas, versao, 'windows');
    fs.rmSync(saida, { recursive: true, force: true });
    copiarInsumos(insumosDoWindows, path.join(app, 'resources'));
    await incluirPythonEChromium();
    const cli = path.join(app, 'node_modules', 'electron-builder', 'cli.js');
    await rodar(process.execPath, [cli, '--win', 'nsis', '--x64', '--publish', 'never', '--config.npmRebuild=false', `--config.extraMetadata.version=${versao}`, `--config.directories.output=${saida}`], { cwd: app, tempo: TEMPO_DO_BUILD });
    conferirPacoteWindows(path.join(saida, 'win-unpacked', 'resources'));
    const instalador = `Nova-AI-Setup-${versao}.exe`;
    fs.copyFileSync(path.join(saida, `Nova AI-Setup-${versao}.exe`), path.join(saida, instalador));
    fs.copyFileSync(path.join(saida, `Nova AI-Setup-${versao}.exe.blockmap`), path.join(saida, `${instalador}.blockmap`));
    return [instalador, `${instalador}.blockmap`, 'latest.yml'].map((nome) => path.join(saida, nome));
  }

  async function baixarDoMac(caminhoRemoto, destino) {
    await rodar('ssh', [SERVIDOR_PONTE, `ssh ${SERVIDOR_DO_MAC} ${aspas(`cat ${aspas(caminhoRemoto)}`)}`], { saidaParaArquivo: destino, tempo: TEMPO_DO_BUILD });
  }

  function conferirSha(arquivo, esperado) {
    const real = crypto.createHash('sha256').update(fs.readFileSync(arquivo)).digest('hex');
    if (real !== esperado) throw new Error(`${path.basename(arquivo)} chegou do Mac diferente do que foi construído`);
  }

  async function construirMac({ versao, commit }) {
    const { saida } = await noMac('construir-mac.sh', [versao, commit, repositorio], { travar: true, tempo: TEMPO_DO_BUILD });
    const somas = Object.fromEntries(saida.split('\n').filter((linha) => linha.startsWith('SHA256 ')).map((linha) => linha.split(/\s+/).slice(1).reverse()));
    const destino = path.join(saidas, versao, 'mac');
    fs.rmSync(destino, { recursive: true, force: true });
    fs.mkdirSync(destino, { recursive: true });
    const zip = `Nova-AI-Mac-AppleSilicon-${versao}.zip`;
    for (const nome of [zip, 'latest-mac.yml']) {
      if (!somas[nome]) throw new Error(`O Mac não informou a soma de ${nome}`);
      await baixarDoMac(`nova-release/saida/${versao}/${nome}`, path.join(destino, nome));
      conferirSha(path.join(destino, nome), somas[nome]);
    }
    registrar(`assinando ${zip} aqui no PC`);
    await assinarZip({ zip: path.join(destino, zip), versao, arquivoDaChavePrivada: chavePrivada });
    return [zip, `${zip}.sig`, 'latest-mac.yml'].map((nome) => path.join(destino, nome));
  }

  async function construir(plataforma, dados) {
    return plataforma === 'windows' ? construirWindows(dados) : construirMac(dados);
  }

  async function publicar({ versao, commit, notas, rascunho, preRelease = false, plataformas, artefatos }) {
    const arquivos = plataformas.flatMap((plataforma) => artefatos[plataforma]);
    const tag = rascunho ? `v${versao}-rascunho-${plataformas.join('-')}` : `v${versao}`;
    const titulo = rascunho ? `Nova AI ${versao} (rascunho: ${plataformas.join(', ')})` : `Nova AI ${versao}`;
    await rodar('gh', ['release', 'create', tag, '--repo', repositorio, '--target', commit, '--title', titulo, '--notes', notas, '--draft', ...arquivos], { tempo: TEMPO_DO_BUILD });
    if (!rascunho) await rodar('gh', ['release', 'edit', tag, '--repo', repositorio, '--draft=false', preRelease ? '--prerelease' : '--latest']);
  }

  return { prepararFonte, ultimoRelease, tagsDosReleases, arquivosAlterados, itensFaltando, construir, publicar };
}

module.exports = { criarPassos, pastasPadrao, rodarRegistrando };
