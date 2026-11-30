'use strict';

const { git } = require('./arquivos-da-maquina');
const { lerRoteiro } = require('./roteiro-da-pr');

const TEMPO_DO_ITEM = 900000;
async function roteiroDoHead(maquina, head, numero) {
  const caminho = `scripts/prova/roteiros/${numero}.md`;
  const arquivo = await git(maquina, head.pasta, ['ls-tree', '--name-only', head.commit, '--', caminho]);
  if (!arquivo.saida.trim()) return null;
  const conteudo = await git(maquina, head.pasta, ['show', `${head.commit}:${caminho}`]);
  const roteiro = lerRoteiro(conteudo.saida);
  if (!roteiro || !roteiro.itens.length) throw new Error(`roteiro vazio ou inválido em ${caminho}`);
  return roteiro;
}

async function rodarNoCheckout(maquina, argv, ambiente) {
  const resposta = await maquina.executar(argv, { cwd: ambiente.pasta, env: ambiente.env, tempo: TEMPO_DO_ITEM });
  return { codigo: resposta.codigo, texto: `saída ${resposta.codigo}\n${resposta.saida}${resposta.erro}`.slice(-4000) };
}

function ambienteDoItem(maquina, base, checkout) {
  return { pasta: checkout.pasta, env: { ...base.isolado, NOVA_LOTE_RAIZ: checkout.pasta, NOVA_LOTE_DADOS: base.dados, NOVA_LOTE_PLATAFORMA: maquina.nome } };
}

async function rodarItem(maquina, item, pastas) {
  if (item.recusa) return { nome: item.nome, origem: 'pr', estado: 'falhou', detalhe: item.recusa };
  const noHead = await rodarNoCheckout(maquina, item.argv, ambienteDoItem(maquina, pastas, pastas.head));
  const naMain = await rodarNoCheckout(maquina, item.argv, ambienteDoItem(maquina, pastas, pastas.main));
  const passou = noHead.codigo === 0;
  return { nome: item.nome, origem: 'pr', estado: passou ? 'passou' : 'falhou', detalhe: `${item.argv.join(' ')}: head saiu com ${noHead.codigo}, main com ${naMain.codigo}`, main: naMain.texto, head: noHead.texto };
}

async function rodarOsItensProprios(maquina, roteiro, pastas) {
  const itens = [];
  for (const item of roteiro ? roteiro.itens : []) itens.push(await rodarItem(maquina, item, pastas));
  return itens;
}

module.exports = { rodarOsItensProprios, roteiroDoHead };
