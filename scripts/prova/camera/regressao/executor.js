'use strict';

const { lerExif, lerFfprobe, lerResultadoDoSafari } = require('./leitores');
const { verificarFoto, verificarInjecao, verificarPagina, verificarRitmo } = require('./verificacoes');
const { toqueDe, toquesSemCoordenada } = require('./toques');
const { toquesObrigatorios } = require('./cenarios');

const FOTO = /\.(heic|jpe?g)$/i;
const VIDEO = /\.mov$/i;
const SEM_PERMISSAO_DA_CAMERA = 'NotAllowedError';

function naoDeu(cenario, detalhe, toquesQueFaltam = []) {
  return { app: cenario.app, cenario: cenario.id, medida: null, estado: 'nao-deu', detalhe, toquesQueFaltam };
}

function falhouAntes(cenario, erro) {
  return { app: cenario.app, cenario: cenario.id, medida: 'executar', estado: 'falhou', detalhe: `o cenário parou: ${erro.message}` };
}

const semPermissao = resultado => (resultado?.eventos || []).some(evento => evento.tipo === 'erro' && evento.nome === SEM_PERMISSAO_DA_CAMERA);

async function executarPasso(passo, execucao) {
  const { ambiente, modelo, toques } = execucao;
  if (passo.fechar) return ambiente.fechar(passo.fechar);
  if (passo.abrir) return ambiente.abrir(passo.abrir);
  if (passo.esperar) return ambiente.esperar(passo.esperar);
  if (passo.toque) {
    const ponto = toqueDe(toques, modelo, passo.toque);
    return ponto ? ambiente.tocar(ponto.x, ponto.y) : null;
  }
  if (passo.pagina) {
    execucao.vezesDaPagina = passo.pagina.vezes;
    return ambiente.abrirPagina(passo.pagina.consulta);
  }
  execucao.textoDaPagina = await ambiente.aguardarPagina(passo.aguardarPagina);
  return null;
}

async function medirAFoto(cenario, execucao, antes) {
  const arquivo = await execucao.ambiente.trazerMidiaNova(antes, FOTO);
  const exif = arquivo ? lerExif(await execucao.ambiente.lerExif(arquivo)) : null;
  return verificarFoto(execucao.contexto, { camera: cenario.coleta.foto, exif });
}

async function medirOVideo(execucao, antes) {
  const arquivo = await execucao.ambiente.trazerMidiaNova(antes, VIDEO);
  const ritmo = arquivo ? lerFfprobe(await execucao.ambiente.lerFfprobe(arquivo)) : null;
  return verificarRitmo(execucao.contexto, ritmo);
}

function medirAPagina(cenario, execucao, injecao) {
  const resultado = lerResultadoDoSafari(execucao.textoDaPagina || '');
  if (semPermissao(resultado)) return [naoDeu(cenario, 'o Safari negou a permissão da câmera: o toque safari.permitirCamera não caiu em Permitir; confira a coordenada', ['safari.permitirCamera'])];
  return [...injecao, ...verificarPagina(execucao.contexto, { resultado, vezes: execucao.vezesDaPagina })];
}

async function medidasDoCenario(cenario, execucao, antes) {
  const injecao = verificarInjecao(execucao.contexto, execucao.amostras);
  if (cenario.coleta?.foto) return [...injecao, ...await medirAFoto(cenario, execucao, antes)];
  if (cenario.coleta?.video) return [...injecao, ...await medirOVideo(execucao, antes)];
  if (execucao.vezesDaPagina) return medirAPagina(cenario, execucao, injecao);
  return injecao;
}

async function executarCenario(cenario, { ambiente, modelo, toques, limites }) {
  const faltando = toquesSemCoordenada(toques, modelo, toquesObrigatorios(cenario));
  if (faltando.length) return [naoDeu(cenario, `falta calibrar o toque ${faltando.join(', ')} (${cenario.id}, modelo ${modelo})`, faltando)];
  const execucao = { ambiente, modelo, toques, contexto: { limites, cenario: cenario.id, app: cenario.app }, amostras: [] };
  try {
    const antes = await ambiente.listarMidia();
    ambiente.comecarAAmostrar(execucao.amostras);
    for (const passo of cenario.passos) await executarPasso(passo, execucao);
    await ambiente.pararDeAmostrar();
    return await medidasDoCenario(cenario, execucao, antes);
  } catch (erro) {
    await ambiente.pararDeAmostrar();
    return [falhouAntes(cenario, erro)];
  }
}

async function executarCenarios(cenarios, execucao) {
  const resultados = [];
  for (const cenario of cenarios) resultados.push(...await executarCenario(cenario, execucao));
  return resultados;
}

module.exports = { executarCenario, executarCenarios };
