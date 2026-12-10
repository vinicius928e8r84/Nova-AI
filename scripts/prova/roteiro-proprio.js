'use strict';

const { git, usarOsArquivos } = require('./arquivos-da-maquina');
const { comAsFaltasDoPc } = require('./recursos-do-pc');
const { ESTADO_SO_MAC, lerRoteiro } = require('./roteiro-da-pr');
const { comAsFaltasCitadas } = require('./ferramentas-da-maquina');

const TEMPO_DO_ITEM = 900000;
const LINHA_NAO_DEU = /^[ \t]*NÃO DEU\b[ \t]*\|?([^\r\n]*)/gm;
const PARECE_ARQUIVO = /[\\/]|\.(?:c?js|mjs|sh|py|json)$/;

const caminhoDoRoteiro = nome => `scripts/prova/roteiros/${nome}.md`;

async function roteiroExiste(maquina, head, nome) {
  const arquivo = await git(maquina, head.pasta, ['ls-tree', '--name-only', head.commit, '--', caminhoDoRoteiro(nome)]);
  return Boolean(arquivo.saida.trim());
}

async function roteiroDoHead(maquina, head, nome) {
  if (!await roteiroExiste(maquina, head, nome)) return null;
  const caminho = caminhoDoRoteiro(nome);
  const conteudo = await git(maquina, head.pasta, ['show', `${head.commit}:${caminho}`]);
  const roteiro = lerRoteiro(conteudo.saida);
  if (!roteiro || !roteiro.itens.length) throw new Error(`roteiro vazio ou inválido em ${caminho}`);
  return roteiro;
}

function naoDeuDe(texto) {
  return [...texto.matchAll(LINHA_NAO_DEU)].map(([, resto]) => {
    const [oQue, ...motivo] = resto.split('|').map(parte => parte.trim());
    return { oQue: oQue || 'sem descrição', motivo: motivo.join(' | ') || 'sem motivo' };
  });
}

async function rodarNoCheckout(maquina, argv, ambiente) {
  const resposta = await maquina.executar(argv, { cwd: ambiente.pasta, env: ambiente.env, tempo: TEMPO_DO_ITEM });
  const completo = `${resposta.saida}${resposta.erro}`;
  return { codigo: resposta.codigo, naoDeu: naoDeuDe(completo), texto: `saída ${resposta.codigo}\n${completo}`.slice(-4000) };
}

function ambienteDoItem(maquina, base, checkout) {
  return { pasta: checkout.pasta, env: { ...base.isolado, NOVA_LOTE_RAIZ: checkout.pasta, NOVA_LOTE_DADOS: base.dados, NOVA_LOTE_PLATAFORMA: maquina.nome } };
}

async function arquivoQueSoOHeadTem(maquina, item, pastas) {
  const arquivos = usarOsArquivos(maquina);
  const citados = item.argv.slice(1).filter(argumento => !argumento.startsWith('-') && PARECE_ARQUIVO.test(argumento));
  for (const citado of citados) {
    const noHead = await arquivos.existe(maquina.caminho.resolve(pastas.head.pasta, citado));
    if (noHead && !await arquivos.existe(maquina.caminho.resolve(pastas.main.pasta, citado))) return citado;
  }
  return null;
}

async function rodarNaMain(maquina, item, pastas) {
  const ausente = await arquivoQueSoOHeadTem(maquina, item, pastas);
  if (ausente) return { resumo: `main: não se aplica (${ausente} não existe na main)`, texto: `não se aplica: ${ausente} não existe na main` };
  const naMain = await rodarNoCheckout(maquina, item.argv, ambienteDoItem(maquina, pastas, pastas.main));
  return { resumo: `main com ${naMain.codigo}`, texto: naMain.texto };
}

async function rodarItem(maquina, item, pastas) {
  if (item.soMac && maquina.nome !== 'mac') return { nome: item.nome, origem: 'pr', estado: ESTADO_SO_MAC, detalhe: 'depende do modelo do aparelho (8 Plus): só vale no Mac, o PC não roda este item' };
  if (item.recusa) return { nome: item.nome, origem: 'pr', estado: 'falhou', detalhe: item.recusa };
  const respostaDoHead = await rodarNoCheckout(maquina, item.argv, ambienteDoItem(maquina, pastas, pastas.head));
  const noHead = comAsFaltasCitadas(comAsFaltasDoPc(respostaDoHead, pastas.faltasDoPc), pastas.faltas);
  const naMain = await rodarNaMain(maquina, item, pastas);
  const passou = noHead.codigo === 0 && !noHead.naoDeu.length;
  const avisoDoNaoDeu = noHead.naoDeu.length ? `, mas ${noHead.naoDeu.length} parte(s) deram NÃO DEU (${noHead.naoDeu.map(parte => parte.oQue).join('; ')})` : '';
  return { nome: item.nome, origem: 'pr', estado: passou ? 'passou' : 'falhou', detalhe: `${item.argv.join(' ')}: head saiu com ${noHead.codigo}${avisoDoNaoDeu}; ${naMain.resumo}`, naoDeu: noHead.naoDeu, main: naMain.texto, head: noHead.texto };
}

async function rodarOsItensProprios(maquina, roteiro, pastas) {
  const itens = [];
  for (const item of roteiro ? roteiro.itens : []) itens.push(await rodarItem(maquina, item, pastas));
  return itens;
}

module.exports = { caminhoDoRoteiro, rodarOsItensProprios, roteiroDoHead, roteiroExiste };
