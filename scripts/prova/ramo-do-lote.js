'use strict';

const { autoria } = require('../regras/configuracao.json');
const { git } = require('./arquivos-da-maquina');
const { prepararOCheckout } = require('./preparo');
const { ultimasLinhas } = require('./processo');
const { caminhoDoRoteiro, roteiroDoHead, roteiroExiste } = require('./roteiro-proprio');

const PROXIMO_LOTE = 'próximo lote';
const IDENTIDADE_DO_MERGE = ['-c', 'user.name=Nova lote', '-c', `user.email=${autoria.emailsDeAutor[0]}`];

async function nomeDoRoteiro(maquina, cabeca, pr) {
  for (const nome of [pr.numero, ...pr.issues]) {
    if (await roteiroExiste(maquina, cabeca, nome)) return nome;
  }
  return null;
}

const ondeProcurou = pr => [pr.numero, ...pr.issues].map(caminhoDoRoteiro).join(' nem ');

async function arquivosEmConflito(maquina, pasta) {
  const resposta = await maquina.executar(['git', '-C', pasta, 'diff', '--name-only', '--diff-filter=U']);
  return resposta.saida.split('\n').map(linha => linha.trim()).filter(Boolean);
}

async function mesclar(maquina, pasta, pr) {
  const mensagem = `Lote: #${pr.numero} ${pr.head}`;
  const resposta = await maquina.executar(['git', '-C', pasta, ...IDENTIDADE_DO_MERGE, 'merge', '-q', '--no-ff', '--no-edit', '-m', mensagem, pr.head]);
  if (resposta.codigo === 0) return null;
  const conflitos = await arquivosEmConflito(maquina, pasta);
  await maquina.executar(['git', '-C', pasta, 'merge', '--abort']);
  return conflitos.length ? `conflita com o lote em ${conflitos.join(', ')}` : `o merge falhou: ${ultimasLinhas(resposta.erro || resposta.saida, 2)}`;
}

async function juntarAPr(maquina, lote, pr) {
  await git(maquina, lote.main.pasta, ['fetch', '-q', 'origin', `pull/${pr.numero}/head`]);
  const buscado = (await git(maquina, lote.main.pasta, ['rev-parse', 'FETCH_HEAD'])).saida.trim();
  if (buscado !== pr.head) return { motivo: `o head mudou durante o lote (agora ${buscado.slice(0, 8)})` };
  const cabeca = { pasta: lote.pasta, commit: pr.head };
  const nome = await nomeDoRoteiro(maquina, cabeca, pr);
  if (nome === null && !pr.jaProvada) return { motivo: `sem roteiro: o head não tem ${ondeProcurou(pr)}` };
  const roteiro = nome === null ? null : await roteiroDoHead(maquina, cabeca, nome);
  const conflito = await mesclar(maquina, lote.pasta, pr);
  return conflito ? { motivo: conflito } : { roteiro };
}

async function tentarJuntar(maquina, lote, pr) {
  try {
    return await juntarAPr(maquina, lote, pr);
  } catch (erro) {
    return { motivo: erro.message };
  }
}

function anotarAJuntada(lote, pr, juntada) {
  if (juntada.motivo && pr.jaProvada) lote.basesFora.push({ pr, motivo: `já provada; não entrou como base: ${juntada.motivo}` });
  else if (juntada.motivo) lote.fora.push({ pr, motivo: `${PROXIMO_LOTE}: ${juntada.motivo}` });
  else lote.mescladas.push({ ...pr, roteiro: juntada.roteiro });
}

async function montarOLote(maquina, main, prs) {
  const pasta = maquina.caminho.join(maquina.caminho.dirname(main.pasta), 'lote');
  await git(maquina, main.pasta, ['worktree', 'add', '-q', '--detach', pasta, main.commit]);
  const lote = { main, pasta, mescladas: [], fora: [], basesFora: [] };
  for (const pr of prs) anotarAJuntada(lote, pr, await tentarJuntar(maquina, lote, pr));
  lote.entraram = lote.mescladas.filter(pr => !pr.jaProvada);
  const commit = (await git(maquina, pasta, ['rev-parse', 'HEAD'])).saida.trim();
  lote.checkout = lote.entraram.length ? await prepararOCheckout(maquina, main, pasta, commit) : null;
  return lote;
}

module.exports = { PROXIMO_LOTE, montarOLote };
