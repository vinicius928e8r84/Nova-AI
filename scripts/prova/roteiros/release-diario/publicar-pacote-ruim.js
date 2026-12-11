'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { gerarParDeChaves, resumirArquivo } = require('../../../../app/electron/services/atualizador-mac-assinatura');
const { assinarZip } = require('../../../atualizacao/assinar');

const nomeDoZip = (versao) => `Encenario-AppleSilicon-${versao}.zip`;
const padraoDoZip = (versao) => `*-AppleSilicon-${versao}.zip`;
const zipBaixado = (pasta, versao) => fs.readdirSync(pasta).find((nome) => nome.endsWith(`-AppleSilicon-${versao}.zip`));

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
}

function ymlDoFeed({ versao, nome, sha512, tamanho }) {
  return `version: ${versao}\nfiles:\n  - url: ${nome}\n    sha512: ${sha512}\n    size: ${tamanho}\npath: ${nome}\nsha512: ${sha512}\nreleaseDate: '2026-12-01T12:00:00.000Z'\n`;
}

async function prepararPacoteRuim({ repositorio, versaoDeOrigem, versaoRuim, pasta }) {
  gh(['release', 'download', `v${versaoDeOrigem}`, '--repo', repositorio, '--pattern', padraoDoZip(versaoDeOrigem), '--dir', pasta]);
  const zip = path.join(pasta, nomeDoZip(versaoRuim));
  fs.renameSync(path.join(pasta, zipBaixado(pasta, versaoDeOrigem)), zip);
  const chaveDeTeste = path.join(pasta, 'chave-de-teste.pem');
  fs.writeFileSync(chaveDeTeste, gerarParDeChaves().privateKey, { mode: 0o600 });
  await assinarZip({ zip, versao: versaoRuim, arquivoDaChavePrivada: chaveDeTeste });
  const { sha512, tamanho } = await resumirArquivo(zip);
  const yml = path.join(pasta, 'latest-mac.yml');
  fs.writeFileSync(yml, ymlDoFeed({ versao: versaoRuim, nome: path.basename(zip), sha512, tamanho }));
  return [zip, `${zip}.sig`, yml];
}

async function principal() {
  const [repositorio, versaoDeOrigem, versaoRuim] = process.argv.slice(2);
  if (!versaoRuim) throw new Error('Uso: node publicar-pacote-ruim.js <repositório> <versão de origem> <versão do pacote ruim>');
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'pacote-ruim-'));
  try {
    const arquivos = await prepararPacoteRuim({ repositorio, versaoDeOrigem, versaoRuim, pasta });
    gh(['release', 'create', `v${versaoRuim}`, '--repo', repositorio, '--prerelease', '--title', `Prova: pacote assinado com chave errada ${versaoRuim}`, '--notes', 'Release de teste, apagado no fim da prova.', ...arquivos]);
    console.log(`publicado v${versaoRuim} como pré-release com assinatura de outra chave`);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

if (require.main === module) {
  principal().catch((erro) => {
    console.error(erro.message);
    process.exit(1);
  });
}

module.exports = { prepararPacoteRuim, ymlDoFeed };
