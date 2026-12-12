'use strict';

const CONTADORES_DE_QUADRO = ['emittedVideo', 'emittedStill', 'emittedRecord', 'redirected'];
const EVENTOS_DE_QUEDA_DA_PAGINA = ['erro', 'sem-quadro', 'faixa-encerrada'];
const PREFIXO_DO_MAKERNOTE = '{MakerApple}.';
const CAMERA_SEM_FOTO = 'a foto não foi salva';

function limiteDe(limites, medida) {
  const limite = limites.medidas[medida];
  if (!limite) throw new Error(`a medida ${medida} não tem limite em limites.json`);
  return limite;
}

function pendencia(limite, cenario) {
  if (limite.exigido === false) return limite.entrega;
  return (limite.naoExigidoEm || {})[cenario];
}

function decidir({ limites, cenario, app }, medida, passou, detalhe) {
  const base = { app, cenario, medida, detalhe };
  if (passou) return { ...base, estado: 'passou' };
  const ticket = pendencia(limiteDe(limites, medida), cenario);
  if (!ticket) return { ...base, estado: 'falhou' };
  return { ...base, estado: 'ainda-nao-exigido', detalhe: `${detalhe} (ainda não exigido: ${ticket})` };
}

const quadrosDaAmostra = amostra => CONTADORES_DE_QUADRO.reduce((soma, nome) => soma + Number(amostra[nome] || 0), 0);

function quadrosEntregues(amostras) {
  const porPid = Map.groupBy(amostras, amostra => amostra.pid);
  return [...porPid.values()].reduce((soma, grupo) => soma + quadrosDaAmostra(grupo.at(-1)) - quadrosDaAmostra(grupo[0]), 0);
}

const maiorContador = (amostras, nome) => Math.max(...amostras.map(amostra => Number(amostra[nome] || 0)));

function verificarInjecao(contexto, amostras) {
  const { limites } = contexto;
  if (!amostras.length) return ['E0', 'E1', 'E2', 'E3'].map(medida => decidir(contexto, medida, false, 'o estado da ponte não respondeu'));
  const entregues = quadrosEntregues(amostras);
  const pids = [...new Set(amostras.map(amostra => amostra.pid))];
  const falhasDeCommit = maiorContador(amostras, 'graphCommitFailures');
  const limitesDeContexto = maiorContador(amostras, 'contextLimitHits');
  const maximo = limiteDe(limites, 'E3').maximo;
  return [
    decidir(contexto, 'E0', entregues >= limiteDe(limites, 'E0').minimo, `${entregues} quadro(s) entregue(s)`),
    decidir(contexto, 'E1', pids.length === 1, `pid(s) vistos: ${pids.join(', ')}`),
    decidir(contexto, 'E2', amostras.at(-1).faulted === false, `faulted=${amostras.at(-1).faulted}`),
    decidir(contexto, 'E3', falhasDeCommit <= maximo && limitesDeContexto <= maximo, `graphCommitFailures=${falhasDeCommit}, contextLimitHits=${limitesDeContexto}`),
  ];
}

function camposAusentes(exif, campos) {
  return campos.filter(campo => !exif.has(campo));
}

function identidadeDivergente(exif, { valores, presentes }) {
  const diferentes = Object.entries(valores).filter(([chave, esperado]) => exif.get(chave) !== esperado).map(([chave]) => chave);
  return [...diferentes, ...camposAusentes(exif, presentes)];
}

const quantasChavesDoMakerNote = exif => [...exif.keys()].filter(chave => chave.startsWith(PREFIXO_DO_MAKERNOTE)).length;

function verificarFoto(contexto, { camera, exif }) {
  const medidas = ['F2a', 'F2b', 'F2c', 'F2d'];
  if (!exif) return medidas.map(medida => decidir(contexto, medida, false, CAMERA_SEM_FOTO));
  const { limites } = contexto;
  const ausentes = camposAusentes(exif, limiteDe(limites, 'F2a').campos);
  const lente = exif.get('{Exif}.LensModel') || '';
  const padraoDaLente = new RegExp(limiteDe(limites, 'F2b').lente[camera]);
  const chaves = quantasChavesDoMakerNote(exif);
  const divergentes = identidadeDivergente(exif, limiteDe(limites, 'F2d'));
  return [
    decidir(contexto, 'F2a', ausentes.length === 0, ausentes.length ? `faltam ${ausentes.length}: ${ausentes.join(', ')}` : 'os 14 campos estão na foto'),
    decidir(contexto, 'F2b', padraoDaLente.test(lente), `LensModel "${lente}" na câmera ${camera}`),
    decidir(contexto, 'F2c', chaves >= limiteDe(limites, 'F2c').minimo, `${chaves} chave(s) de MakerApple`),
    decidir(contexto, 'F2d', divergentes.length === 0, divergentes.length ? `diferem ou faltam: ${divergentes.join(', ')}` : 'identidade igual à de uma foto real'),
  ];
}

function verificarRitmo(contexto, ritmo) {
  const minimo = limiteDe(contexto.limites, 'F1a').minimo;
  if (!ritmo || !ritmo.quadros) return [decidir(contexto, 'F1a', false, 'o vídeo não foi gravado ou o ffprobe não mediu')];
  const fps = ritmo.quadrosPorSegundo;
  return [decidir(contexto, 'F1a', fps >= minimo, `${fps.toFixed(1)} quadros por segundo (${ritmo.quadros} em ${ritmo.duracao.toFixed(2)} s), mínimo ${minimo}`)];
}

function problemasDaPagina(resultado, vezes) {
  const eventos = resultado.eventos || [];
  const ciclos = eventos.filter(evento => evento.tipo === 'ciclo');
  const quedas = eventos.filter(evento => EVENTOS_DE_QUEDA_DA_PAGINA.includes(evento.tipo));
  const problemas = quedas.map(evento => `${evento.tipo}${evento.i ? ` no ciclo ${evento.i}` : ''}${evento.mensagem ? ` (${evento.mensagem})` : ''}`);
  if (ciclos.length !== vezes) problemas.push(`${ciclos.length} de ${vezes} ciclos`);
  if (ciclos.some(ciclo => !(ciclo.fps > 0))) problemas.push('ciclo sem quadros');
  if (!eventos.some(evento => evento.tipo === 'fim')) problemas.push('a página não chegou ao fim');
  return problemas;
}

function verificarPagina(contexto, { resultado, vezes }) {
  if (!resultado) return [decidir(contexto, 'E5', false, 'a página não mandou resultado')];
  const problemas = problemasDaPagina(resultado, vezes);
  return [decidir(contexto, 'E5', problemas.length === 0, problemas.length ? problemas.join('; ') : `${vezes} ciclos com quadros`)];
}

module.exports = { decidir, verificarFoto, verificarInjecao, verificarPagina, verificarRitmo };
