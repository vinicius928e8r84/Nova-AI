'use strict';

const path = require('path');
const { encerrarOAdbDoLote } = require('./adb-do-lote');
const { usarOsArquivos } = require('./arquivos-da-maquina');
const { criarAparelho } = require('./aparelho');
const { ErroDeDialogo } = require('./dialogo');
const { criarEvidencia } = require('./evidencia');
const { acharAsFerramentas } = require('./ferramentas-da-maquina');
const { prepararANota } = require('./nota-da-prova');
const { jaPassouNaPlataforma } = require('./pendentes');
const { montarAMain, montarOHead, versaoDoNode } = require('./preparo');
const { VIGIA_AUSENTE } = require('./vigia');
const { executarOuFalhar } = require('./processo');
const { devolverOAparelho, instalarOHead, pacotesTocados, preverificar, limparOAparelho } = require('./prova-do-iphone');
const { publicarAProva } = require('./publicar');
const { acharOsRecursosDoPc } = require('./recursos-do-pc');
const { abrirAMain, abrirSemMexerNosDadosDoDono, itensDoApp } = require('./roteiro-comum');
const { rodarOsItensProprios, roteiroDoHead } = require('./roteiro-proprio');

const PASTA_DA_RODADA = 'nova-lote';

const carimbo = agora => agora.toISOString().replace(/[-:T]/g, '').slice(0, 14).replace(/^(\d{8})(\d{6})$/, '$1-$2');

async function repositorioDe(opcoes, gh) {
  if (opcoes.repo) return opcoes.repo;
  return JSON.parse(await gh(['repo', 'view', '--json', 'nameWithOwner'])).nameWithOwner;
}

const sabeMontarPacotes = maquina => maquina.nome === 'mac' || Boolean(maquina.pacotes);

const limparOsPacotes = maquina => (maquina.pacotes ? maquina.pacotes.limpar() : Promise.resolve());

async function apagarARodada(maquina, raiz) {
  try {
    await encerrarOAdbDoLote(maquina, raiz);
    await usarOsArquivos(maquina).remover([raiz]);
  } finally {
    await limparOsPacotes(maquina);
  }
}

async function abrirOAparelho(opcoes, maquina, home) {
  if (opcoes.semIphone) return { motivo: 'a rodada foi feita com --sem-iphone' };
  if (!sabeMontarPacotes(maquina)) return { motivo: 'a máquina não monta os pacotes do iPhone: rode o lote no mac ou no windows com o WSL preparado' };
  const aparelho = criarAparelho({ maquina, home, arquivoDaSenha: opcoes.senhaIphone });
  const estado = await preverificar(aparelho);
  return estado.ok ? { aparelho, modelo: estado.detalhe } : { motivo: estado.detalhe };
}

async function abrirAMesa(opcoes, dependencias, aProvar) {
  const { maquina, agora, gh, ambiente, vigia = VIGIA_AUSENTE } = dependencias;
  await maquina.travar();
  const data = carimbo(agora());
  const raiz = maquina.caminho.join(maquina.pastaTemporaria, PASTA_DA_RODADA);
  try {
    await apagarARodada(maquina, raiz);
    const node = await versaoDoNode(maquina);
    const home = await maquina.home();
    const recursosDoPc = await acharOsRecursosDoPc(maquina, home, ambiente);
    const ferramentas = await acharAsFerramentas(maquina, home);
    const url = `https://github.com/${await repositorioDe(opcoes, gh)}.git`;
    const main = await montarAMain(maquina, { url, raiz });
    const fumaca = await abrirAMain(maquina, main, maquina.caminho.join(raiz, 'main-dados'));
    const pedeIphone = aProvar.some(pr => pacotesTocados(pr.arquivos).length);
    const iphone = pedeIphone ? await abrirOAparelho(opcoes, maquina, home) : { motivo: 'nenhuma PR toca o iPhone' };
    return { maquina, raiz, url, main, node, fumaca, iphone, recursosDoPc, ferramentas, vigia, debsDaMain: null, data: data.slice(0, 8) };
  } catch (erro) {
    vigia.liberar();
    await apagarARodada(maquina, raiz).catch(() => null);
    maquina.destravar();
    throw erro;
  }
}

async function fecharAMesa(mesa) {
  const { maquina, iphone, vigia = VIGIA_AUSENTE } = mesa;
  vigia.liberar();
  try {
    if (iphone.aparelho && !iphone.reservaPendente) await limparOAparelho(iphone.aparelho);
    await apagarARodada(maquina, mesa.raiz);
  } finally {
    maquina.destravar();
  }
}

async function montarPacotes(mesa, origem, saida) {
  const { maquina } = mesa;
  if (maquina.pacotes) return maquina.pacotes.montar({ url: mesa.url, commit: origem.commit, pr: origem.pr, saida });
  const script = maquina.caminho.join(origem.pasta, 'iphone', 'retrato', 'montar-pacotes.sh');
  await executarOuFalhar(maquina, ['sh', script, origem.pasta, saida], { tempo: 2400000 });
  return saida;
}

async function montarOsDois(mesa, pr, head) {
  const { maquina } = mesa;
  try {
    mesa.debsDaMain = mesa.debsDaMain || await montarPacotes(mesa, mesa.main, maquina.caminho.join(mesa.raiz, 'pacotes-main'));
    const doHead = await montarPacotes(mesa, { ...head, pr: pr.numero }, maquina.caminho.join(mesa.raiz, `pacotes-pr-${pr.numero}`));
    return { main: mesa.debsDaMain, head: doHead };
  } catch (erro) {
    return { erro };
  }
}

const IPHONE_INTOCADO = { itens: [], guardados: [], contexto: null };

const iphoneSemProva = (estado, detalhe) => ({ ...IPHONE_INTOCADO, itens: [{ nome: 'iPhone: pacotes do head', origem: 'comum', estado, detalhe }] });

async function instalarOIphoneDoHead({ mesa, pr, head, evidencia }) {
  const nomes = pacotesTocados(pr.arquivos);
  if (!nomes.length) return IPHONE_INTOCADO;
  const { iphone } = mesa;
  const motivo = iphone.reservaPendente ? 'existe uma restauração do iPhone pendente' : iphone.motivo;
  if (motivo) return iphoneSemProva('pulado', motivo);
  const { maquina } = mesa;
  const debs = await montarOsDois(mesa, pr, head);
  if (debs.erro) return iphoneSemProva('falhou', `a montagem dos pacotes falhou: ${debs.erro.message}`);
  const contexto = { aparelho: iphone.aparelho, maquina, pasta: mesa.raiz, debs, evidencia };
  iphone.reservaPendente = true;
  return { ...await instalarOHead(contexto, nomes), contexto };
}

async function devolverOIphone(mesa, instalado) {
  if (!instalado.contexto) return [];
  const itens = await devolverOAparelho(instalado.contexto, instalado.guardados);
  mesa.iphone.reservaPendente = itens.some(item => item.reservaPendente);
  return itens;
}

const itensQueNaoRodaram = erro => [{ nome: 'A prova da PR', origem: 'comum', estado: 'falhou', detalhe: `parou antes do fim: ${erro.message}` }];

async function itensSemExcecao(rodarOsItens) {
  try {
    return await rodarOsItens();
  } catch (erro) {
    return itensQueNaoRodaram(erro);
  }
}

function pastasDosItens(mesa, pasta, head) {
  const { maquina, recursosDoPc, ferramentas } = mesa;
  const isolado = { ...maquina.ambienteIsolado(pasta), ...recursosDoPc.ambiente, ...ferramentas.ambiente };
  return { dados: maquina.caminho.join(pasta, 'dados'), isolado, faltasDoPc: recursosDoPc.faltas, faltas: ferramentas.faltas, main: mesa.main, head };
}

async function reunirOsItens(mesa, pr, evidencia) {
  const { maquina } = mesa;
  const pasta = maquina.caminho.join(mesa.raiz, `pr-${pr.numero}-dados`);
  const head = await montarOHead(maquina, mesa.main, pr);
  const roteiro = await roteiroDoHead(maquina, head, pr.numero);
  const abertura = await abrirSemMexerNosDadosDoDono(maquina, head, pasta);
  await evidencia.guardarArquivo(mesa.fumaca.tela, 'tela-main.png');
  await evidencia.guardarArquivo(abertura.tela, 'tela-head.png');
  const pastas = pastasDosItens(mesa, pasta, head);
  const iphone = await instalarOIphoneDoHead({ mesa, pr, head, evidencia });
  const proprios = await itensSemExcecao(() => rodarOsItensProprios(maquina, roteiro, pastas));
  const itens = [...itensDoApp(mesa.fumaca, abertura, roteiro), ...iphone.itens, ...proprios, ...await devolverOIphone(mesa, iphone)];
  return { itens, roteiro };
}

async function itensDaPr(mesa, pr, evidencia) {
  try {
    return await reunirOsItens(mesa, pr, evidencia);
  } catch (erro) {
    return { itens: itensQueNaoRodaram(erro), roteiro: null };
  }
}

function linhaSemRodar(pr, plataforma, faltou) {
  const estados = { mac: pr.anteriores.mac || 'NÃO RODOU', windows: pr.anteriores.windows || 'NÃO RODOU' };
  return { numero: pr.numero, head: pr.head, estados, faltou, plataforma };
}

async function provarAPr(mesa, opcoes, dependencias, pr) {
  if (!pr.deConfianca) return linhaSemRodar(pr, opcoes.plataforma, ['PR de fora do repositório: o roteiro dela não roda aqui']);
  if (!mesa || jaPassouNaPlataforma(pr, opcoes)) return linhaSemRodar(pr, opcoes.plataforma, ['PASSOU', 'NÃO SE APLICA'].includes(pr.anteriores.mac) ? [] : ['plataforma mac']);
  const evidencia = criarEvidencia({ data: mesa.data, numero: pr.numero, maquina: mesa.maquina, raiz: dependencias.reservas });
  const { itens, roteiro } = await itensDaPr(mesa, pr, evidencia);
  if (mesa.vigia.dialogo()) throw new ErroDeDialogo(mesa.vigia.dialogo());
  return registrarAProva({ mesa, opcoes, dependencias, pr: { ...pr, roteiro }, itens, evidencia });
}

async function registrarAProva({ mesa, opcoes, dependencias, pr, itens, evidencia, lote }) {
  evidencia.gravarItens(itens);
  evidencia.gravarTexto('corpo-anterior.md', pr.corpo);
  const preparada = prepararANota({ pr, plataforma: opcoes.plataforma, itens, data: mesa.data, main: mesa.main.commit, node: mesa.node, lote });
  evidencia.gravarTexto('nota.md', preparada.nota);
  const publicacao = await publicarAProva({ pr, cobertura: preparada.cobertura, arquivoDaNota: path.join(evidencia.pasta, 'nota.md'), opcoes }, dependencias.rodarLocal);
  evidencia.gravarTexto('publicacao.txt', publicacao.saida);
  const faltou = [...preparada.faltou, ...(publicacao.publicada || !opcoes.publicar ? [] : [`não publicada: ${publicacao.detalhe}`])];
  return { numero: pr.numero, head: pr.head, estados: preparada.estados, faltou, plataforma: opcoes.plataforma, cobertura: preparada.cobertura };
}

async function fecharSemPerderATabela(mesa) {
  try {
    await fecharAMesa(mesa);
    return [];
  } catch (erro) {
    return [`AVISO: a limpeza do fim do lote falhou (${erro.message}); as provas da tabela valem, mas apague ${mesa.raiz} à mão antes da próxima rodada`];
  }
}

module.exports = { abrirAMesa, carimbo, devolverOIphone, fecharAMesa, fecharSemPerderATabela, instalarOIphoneDoHead, itensQueNaoRodaram, itensSemExcecao, linhaSemRodar, pastasDosItens, provarAPr, registrarAProva };
