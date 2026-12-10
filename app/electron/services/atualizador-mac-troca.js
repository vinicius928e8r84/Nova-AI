const { execFile, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');

const SCRIPT_DA_TROCA = path.join(__dirname, 'atualizador-mac-troca.sh');
const PREFIXO_DA_PASTA_DE_TRABALHO = '.nova-atualizacao-';
const ARQUIVO_DE_FALHA = 'atualizacao-falhou.txt';
const PREFIXO_DO_ROTULO_DA_TROCA = 'com.nova.atualizacao.troca';

const executarProgramaDoSistema = promisify(execFile);

function erroDeAtualizacao(mensagem, code) {
  return Object.assign(new Error(mensagem), { code });
}

function localizarAppInstalado(caminhoDoExecutavel) {
  const app = path.resolve(caminhoDoExecutavel, '..', '..', '..');
  if (!app.endsWith('.app')) throw erroDeAtualizacao('Não achei o Encenario instalado para trocar pela versão nova. A atualização foi cancelada.', 'NOVA_APP_NAO_ACHADO');
  return app;
}

async function conferirPermissaoDeEscrita(pasta) {
  try {
    await fs.promises.access(pasta, fs.constants.W_OK);
  } catch (_) {
    throw erroDeAtualizacao(`Sem permissão para trocar o Encenario na pasta ${pasta}. Baixe a versão nova e arraste para Aplicativos.`, 'NOVA_SEM_PERMISSAO');
  }
}

async function limparPastasDeTrabalhoAntigas(pasta) {
  const nomes = await fs.promises.readdir(pasta);
  const antigas = nomes.filter((nome) => nome.startsWith(PREFIXO_DA_PASTA_DE_TRABALHO));
  await Promise.all(antigas.map((nome) => fs.promises.rm(path.join(pasta, nome), { recursive: true, force: true })));
}

async function acharOAppExtraido(pastaExtraida) {
  const nomes = await fs.promises.readdir(pastaExtraida);
  const apps = nomes.filter((nome) => nome.endsWith('.app'));
  if (apps.length !== 1) throw erroDeAtualizacao('O pacote da atualização não tem um app só e foi recusado. O Encenario continua como estava.', 'NOVA_PACOTE_INVALIDO');
  return path.join(pastaExtraida, apps[0]);
}

async function extrairPacote({ zip, appAtual, versao, executar = executarProgramaDoSistema }) {
  const pastaDoApp = path.dirname(appAtual);
  await conferirPermissaoDeEscrita(pastaDoApp);
  await limparPastasDeTrabalhoAntigas(pastaDoApp);
  const trabalho = path.join(pastaDoApp, `${PREFIXO_DA_PASTA_DE_TRABALHO}${versao}`);
  const extraido = path.join(trabalho, 'extraido');
  try {
    await fs.promises.mkdir(trabalho, { recursive: true });
    await executar('/usr/bin/ditto', ['-x', '-k', zip, extraido]);
    return { trabalho, appNovo: await acharOAppExtraido(extraido) };
  } catch (erro) {
    await fs.promises.rm(trabalho, { recursive: true, force: true });
    throw erro;
  }
}

function iniciarTroca({ pid, appAtual, appNovo, trabalho, pastaDeDados, executar = execFileSync }) {
  const script = path.join(trabalho, 'troca.sh');
  fs.copyFileSync(SCRIPT_DA_TROCA, script);
  const rotulo = `${PREFIXO_DO_ROTULO_DA_TROCA}.${pid}`;
  const argumentos = [script, String(pid), appAtual, appNovo, trabalho, path.join(pastaDeDados, ARQUIVO_DE_FALHA), rotulo];
  executar('/bin/launchctl', ['submit', '-l', rotulo, '--', '/bin/sh', ...argumentos], { stdio: 'ignore' });
}

function lerFalhaDaTroca(pastaDeDados) {
  const arquivo = path.join(pastaDeDados, ARQUIVO_DE_FALHA);
  if (!fs.existsSync(arquivo)) return null;
  const mensagem = fs.readFileSync(arquivo, 'utf8').trim();
  fs.rmSync(arquivo, { force: true });
  return mensagem || null;
}

module.exports = { erroDeAtualizacao, localizarAppInstalado, extrairPacote, iniciarTroca, lerFalhaDaTroca };
