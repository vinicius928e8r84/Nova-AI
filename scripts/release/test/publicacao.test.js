'use strict';

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { assinarZip } = require('../../atualizacao/assinar');
const { gerarParDeChaves } = require('../../../app/electron/services/atualizador-mac-assinatura');
const { conferirChave, conferirArtefatos } = require('../conferir-release');
const { montarInsumosDaNuvem, FFMPEG } = require('../montar-insumos-da-nuvem');
const { chavePublica: chaveDoApp } = require('../../../app/electron/services/atualizacao-chave-publica');

const FLUXO = fs.readFileSync(path.join(__dirname, '..', '..', '..', '.github', 'workflows', 'release.yml'), 'utf8');

function comPasta(corpo) {
  return async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-publicacao-'));
    try {
      await corpo(pasta);
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  };
}

const soma = (arquivo) => crypto.createHash('sha512').update(fs.readFileSync(arquivo)).digest('base64');

async function montarRelease(pasta, versao, par) {
  const chavePrivada = path.join(pasta, 'chave.pem');
  fs.writeFileSync(chavePrivada, par.privateKey);
  const saida = path.join(pasta, 'saida');
  fs.mkdirSync(saida);
  const arquivos = { 'latest.yml': `Encenario-Setup-${versao}.exe`, 'latest-mac.yml': `Encenario-AppleSilicon-${versao}.zip` };
  for (const [manifesto, nome] of Object.entries(arquivos)) {
    fs.writeFileSync(path.join(saida, nome), `conteúdo de ${nome}`);
    fs.writeFileSync(path.join(saida, manifesto), `version: ${versao}\nfiles:\n  - url: ${nome}\n    sha512: ${soma(path.join(saida, nome))}\npath: ${nome}\nsha512: ${soma(path.join(saida, nome))}\n`);
    await assinarZip({ zip: path.join(saida, nome), versao, arquivoDaChavePrivada: chavePrivada });
  }
  return { saida, nomes: Object.values(arquivos) };
}

test('a release assinada passa na conferência e qualquer adulteração a barra', comPasta(async (pasta) => {
  const par = gerarParDeChaves();
  const { saida, nomes } = await montarRelease(pasta, '2.0.0', par);
  assert.deepStrictEqual(await conferirArtefatos({ pasta: saida, versao: '2.0.0', chavePublica: par.publicKey }), nomes);
  await assert.rejects(conferirArtefatos({ pasta: saida, versao: '2.0.1', chavePublica: par.publicKey }), /diz versão 2.0.0/);
  await assert.rejects(conferirArtefatos({ pasta: saida, versao: '2.0.0', chavePublica: gerarParDeChaves().publicKey }), /não confere/);
  fs.rmSync(path.join(saida, `${nomes[0]}.sig`));
  await assert.rejects(conferirArtefatos({ pasta: saida, versao: '2.0.0', chavePublica: par.publicKey }), /sem a assinatura/);
  fs.writeFileSync(path.join(saida, nomes[1]), 'trocado depois de assinar');
  await assert.rejects(conferirArtefatos({ pasta: saida, versao: '2.0.0', chavePublica: par.publicKey }), /sem a assinatura|SHA-512/);
}));

test('o manifesto que aponta para arquivo que não está na release barra a publicação', comPasta(async (pasta) => {
  const par = gerarParDeChaves();
  const { saida, nomes } = await montarRelease(pasta, '2.0.0', par);
  fs.rmSync(path.join(saida, nomes[1]));
  await assert.rejects(conferirArtefatos({ pasta: saida, versao: '2.0.0', chavePublica: par.publicKey }), /não está na release/);
}));

test('a chave do Environment tem de ser a par da chave do app, e a chave antiga nunca assina', () => {
  const par = gerarParDeChaves();
  assert.doesNotThrow(() => conferirChave({ chavePrivada: par.privateKey, chavePublicaDoApp: par.publicKey }));
  assert.throws(() => conferirChave({ chavePrivada: par.privateKey, chavePublicaDoApp: gerarParDeChaves().publicKey }), /não é a par/);
  assert.throws(() => conferirChave({ chavePrivada: '', chavePublicaDoApp: par.publicKey }), /vazio/);
  assert.throws(() => conferirChave({ chavePrivada: par.privateKey, chavePublicaDoApp: chaveDoApp }), /recusada|não é a par/);
});

test('o ffmpeg só entra se o SHA-256 for o fixado e vai para bin/', comPasta(async (pasta) => {
  const zlib = require('zlib');
  const conteudo = Buffer.from('ffmpeg de mentira');
  await assert.rejects(montarInsumosDaNuvem({ plataforma: 'windows', destino: pasta, baixar: async () => zlib.gzipSync(conteudo) }), /SHA-256/);
  assert.strictEqual(fs.existsSync(path.join(pasta, 'bin')), false);
  await assert.rejects(montarInsumosDaNuvem({ plataforma: 'linux', destino: pasta }), /Uso/);
  assert.ok(Object.values(FFMPEG).every((item) => /^[0-9a-f]{64}$/.test(item.sha256)));
  assert.ok(Object.values(FFMPEG).every((item) => !/camera|spoof|apk/i.test(item.destino)));
}));

test('o fluxo da release só assina na main, dentro do Environment release, e todas as ações vêm fixadas por SHA', () => {
  const trabalhoDePublicar = FLUXO.slice(FLUXO.indexOf('\n  publicar:'));
  assert.match(trabalhoDePublicar, /environment: release/);
  assert.match(trabalhoDePublicar, /github\.ref == 'refs\/heads\/main'/);
  assert.match(trabalhoDePublicar, /github\.event_name != 'pull_request'/);
  assert.strictEqual((FLUXO.match(/secrets\./g) || []).length, 1);
  assert.ok(FLUXO.indexOf('secrets.') > FLUXO.indexOf('\n  publicar:'));
  const acoes = [...FLUXO.matchAll(/uses:\s*(\S+)/g)].map((achado) => achado[1]);
  assert.ok(acoes.length > 5);
  acoes.forEach((acao) => assert.match(acao, /@[0-9a-f]{40}$/, acao));
  assert.match(FLUXO, /conferir-pacote\.js "\$RUNNER_TEMP\/pacote"/);
  assert.match(FLUXO, /needs: \[pacote, windows, mac\]/);
  assert.doesNotMatch(FLUXO, /pull_request_target/);
});
