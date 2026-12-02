'use strict';

const PACOTES = require('./pacotes-do-iphone.json');
const { CONFERIR_O_PACOTE, DEVOLVER_A_CONFIGURACAO, GUARDAR, GUARDAR_SO_A_CONFIGURACAO, IMPRESSAO, PACOTE_AUSENTE, PID_DO_PROCESSO, PID_DO_SPRINGBOARD } = require('./scripts-do-aparelho');

const TENTATIVAS_DO_RESPRING = 20;
const ESPERA_DO_RESPRING = 3000;

const pacotesTocados = arquivos => Object.keys(PACOTES).filter(nome => arquivos.some(arquivo => arquivo.startsWith(PACOTES[nome].pasta)));

const item = (nome, estado, detalhe, extras = {}) => ({ nome, origem: 'comum', estado, detalhe, ...extras });

const dormir = milissegundos => new Promise(resolve => setTimeout(resolve, milissegundos));

async function preverificar(aparelho) {
  const resposta = await aparelho.ssh(['uname', '-m'], { tempo: 30000 });
  if (resposta.codigo !== 0) return { ok: false, detalhe: `o iPhone não respondeu ao ssh: ${resposta.erro.trim().slice(-200)}` };
  const reserva = await aparelho.ssh(['mkdir', aparelho.pasta]);
  if (reserva.codigo !== 0) return { ok: false, detalhe: 'não foi possível criar uma reserva nova no iPhone; nenhuma reserva existente foi alterada' };
  return { ok: true, detalhe: resposta.saida.trim() };
}

async function exigir(passo, resposta) {
  if (resposta.codigo !== 0) throw new Error(`${passo} saiu com ${resposta.codigo}: ${resposta.erro.trim().slice(-300)}`);
  return resposta;
}

const impressaoDe = async (aparelho, nome) => (await exigir(`impressão de ${nome}`, await aparelho.ssh(['sh', '-c', IMPRESSAO, 'sh', PACOTES[nome].pacote, PACOTES[nome].configuracao || ''], { sudo: true }))).saida;

async function guardarSemPacote(aparelho, nome, impressao) {
  const { pacote, configuracao } = PACOTES[nome];
  await exigir(`guardar a configuração de ${nome}`, await aparelho.ssh(['sh', '-c', GUARDAR_SO_A_CONFIGURACAO, 'sh', pacote, aparelho.pasta, configuracao || ''], { sudo: true }));
  return { nome, impressao, ausente: true };
}

async function guardar(contexto, nome) {
  const { aparelho, maquina, pasta } = contexto;
  const { pacote, configuracao } = PACOTES[nome];
  const impressao = await impressaoDe(aparelho, nome);
  if (PACOTE_AUSENTE.test(impressao)) return guardarSemPacote(aparelho, nome, impressao);
  await exigir(`guardar ${nome}`, await aparelho.ssh(['sh', '-c', GUARDAR, 'sh', pacote, aparelho.pasta, configuracao || ''], { sudo: true }));
  const debNoAparelho = `${aparelho.pasta}/${pacote}-anterior.deb`;
  const naMaquina = maquina.caminho.join(pasta, `${nome}-anterior.deb`);
  await exigir(`liberar leitura de ${nome}`, await aparelho.ssh(['chmod', '644', debNoAparelho], { sudo: true }));
  await exigir(`copiar o ${nome} anterior`, await aparelho.doAparelho(debNoAparelho, naMaquina));
  await contexto.evidencia.guardarArquivo(naMaquina, `iphone/${nome}-anterior.deb`);
  return { nome, impressao, debNoAparelho };
}

async function versaoInstalada(aparelho, nome) {
  const resposta = await aparelho.ssh(['/var/jb/usr/bin/dpkg-query', '-W', '-f', '${Version}', PACOTES[nome].pacote]);
  return resposta.saida.trim();
}

async function buildInstalado(aparelho, nome, remoto) {
  const conferencia = ['sh', '-c', CONFERIR_O_PACOTE, 'sh', PACOTES[nome].pacote, remoto, `${remoto}.conferencia`];
  const resposta = await exigir(`conferir os arquivos de ${nome} contra o deb`, await aparelho.ssh(conferencia, { sudo: true }));
  return resposta.saida.trim().slice(0, 12);
}

async function instalar(contexto, nome, deb) {
  const { aparelho } = contexto;
  const remoto = `${aparelho.pasta}/${nome}-${deb.rotulo}.deb`;
  await exigir(`copiar ${nome} (${deb.rotulo})`, await aparelho.paraOAparelho(deb.caminho, remoto));
  const doDeb = (await aparelho.ssh(['/var/jb/usr/bin/dpkg-deb', '-f', remoto, 'Version'])).saida.trim();
  await exigir(`instalar ${nome} (${deb.rotulo})`, await aparelho.ssh(['/var/jb/usr/bin/dpkg', '-i', remoto], { sudo: true }));
  const instalada = await versaoInstalada(aparelho, nome);
  if (!doDeb || doDeb !== instalada) throw new Error(`${nome} (${deb.rotulo}): o deb é da versão "${doDeb}" e o aparelho ficou com "${instalada}"`);
  return { versao: instalada, build: await buildInstalado(aparelho, nome, remoto) };
}

async function devolverAConfiguracao(aparelho, nome) {
  const { pacote, configuracao, reaplicar } = PACOTES[nome];
  await exigir(`devolver a configuração de ${nome}`, await aparelho.ssh(['sh', '-c', DEVOLVER_A_CONFIGURACAO, 'sh', pacote, aparelho.pasta, configuracao || ''], { sudo: true }));
  if (reaplicar) await exigir(`reaplicar a configuração de ${nome}`, await aparelho.ssh(reaplicar));
}

async function rodarComandos(aparelho, nome) {
  const respostas = [];
  for (const pedido of PACOTES[nome].comandos) {
    const { argv, saiCom = 0 } = Array.isArray(pedido) ? { argv: pedido } : pedido;
    const { codigo, saida, erro } = await aparelho.ssh(argv, { tempo: 180000 });
    respostas.push({ comando: argv.slice(0, 3).join(' '), codigo, esperado: saiCom, saida: saida.trim(), erro: erro.trim() });
  }
  return respostas;
}

const ambasResponderam = (main, head) => Boolean(main && head);

const mesmaResposta = (main, head) => ambasResponderam(main, head) && ['codigo', 'saida', 'erro'].every(campo => main[campo] === head[campo]);

function problemaDoComando(main, head) {
  if (!mesmaResposta(main, head)) return 'respondeu diferente';
  const esperado = head.esperado || 0;
  return head.codigo === esperado ? null : `saiu com ${head.codigo} na main e no head, e o esperado é ${esperado}`;
}

function diferencas(main, head) {
  const achadas = [];
  for (let i = 0; i < Math.max(main.length, head.length); i++) {
    const problema = problemaDoComando(main[i], head[i]);
    if (problema) achadas.push(`comando ${i + 1} (${(main[i] || head[i]).comando}) ${problema}`);
  }
  return achadas;
}

async function rodada(contexto, nome, deb) {
  const instalado = await instalar(contexto, nome, deb);
  await devolverAConfiguracao(contexto.aparelho, nome);
  await recarregar(contexto, nome);
  return { ...instalado, respostas: await rodarComandos(contexto.aparelho, nome) };
}

async function compararComAMain(contexto, nome) {
  const { debs, maquina } = contexto;
  const deDe = rotulo => ({ rotulo, caminho: maquina.caminho.join(debs[rotulo], `${nome}.deb`) });
  const main = await rodada(contexto, nome, deDe('main'));
  const head = await rodada(contexto, nome, deDe('head'));
  const achadas = diferencas(main.respostas, head.respostas);
  const pacoteDe = rodado => `${rodado.versao} (build ${rodado.build})`;
  const texto = rodado => `versão ${pacoteDe(rodado)}\n${rodado.respostas.map(r => `$ ${r.comando} -> ${r.codigo}\n${r.saida}\n${r.erro}`).join('\n')}`;
  const iguais = `${main.respostas.length} comandos iguais à main; instalou ${pacoteDe(head)} no lugar da ${pacoteDe(main)}`;
  return item(`iPhone ${nome}: o pacote do head instala e os comandos respondem igual à main`, achadas.length ? 'falhou' : 'passou', achadas.length ? achadas.join('; ') : iguais, { main: texto(main), head: texto(head) });
}

const primeiroPid = resposta => resposta.saida.trim().split(/\s+/)[0] || '';

const pidDoSpringBoard = async aparelho => primeiroPid(await aparelho.ssh(['sh', '-c', PID_DO_SPRINGBOARD]));

const pidDoProcesso = async (aparelho, processo) => primeiroPid(await aparelho.ssh(['sh', '-c', PID_DO_PROCESSO, 'sh', processo]));

const esperaDe = contexto => (contexto.espera === undefined ? ESPERA_DO_RESPRING : contexto.espera);

async function esperarOutroPid(lerPid, antes, espera) {
  for (let tentativa = 0; tentativa < TENTATIVAS_DO_RESPRING; tentativa++) {
    await dormir(espera);
    const depois = await lerPid();
    if (depois && depois !== antes) return depois;
  }
  return '';
}

async function recarregar(contexto, nome) {
  const recarga = PACOTES[nome].recarregar;
  if (!recarga) return;
  const { aparelho } = contexto;
  const lerPid = () => pidDoProcesso(aparelho, recarga.processo);
  const antes = await lerPid();
  await exigir(`recarregar ${nome} (${recarga.processo})`, await aparelho.ssh(recarga.argv, { sudo: true }));
  if (!await esperarOutroPid(lerPid, antes, esperaDe(contexto))) throw new Error(`recarregar ${nome}: o ${recarga.processo} não voltou com outro pid (antes ${antes || 'sem pid'})`);
}

async function provarORespring(contexto) {
  const nome = 'iPhone: o respring volta com o head instalado';
  const antes = await pidDoSpringBoard(contexto.aparelho);
  await contexto.aparelho.ssh(['killall', '-9', 'SpringBoard']);
  const depois = await esperarOutroPid(() => pidDoSpringBoard(contexto.aparelho), antes, esperaDe(contexto));
  return depois ? item(nome, 'passou', `SpringBoard ${antes} -> ${depois}`) : item(nome, 'falhou', `o SpringBoard não voltou com outro pid (antes ${antes || 'sem pid'})`);
}

async function devolver(contexto, guardado) {
  const { aparelho } = contexto;
  const nome = `iPhone ${guardado.nome}: volta ao estado anterior`;
  try {
    const volta = guardado.ausente ? ['-P', PACOTES[guardado.nome].pacote] : ['-i', guardado.debNoAparelho];
    await exigir(`devolver ${guardado.nome}`, await aparelho.ssh(['/var/jb/usr/bin/dpkg', ...volta], { sudo: true }));
    await devolverAConfiguracao(aparelho, guardado.nome);
    await recarregar(contexto, guardado.nome);
    const depois = await impressaoDe(aparelho, guardado.nome);
    if (depois !== guardado.impressao) throw new Error('a impressão do pacote difere da de antes');
    return item(nome, 'passou', guardado.ausente ? 'o pacote não estava instalado: foi removido, e a configuração, as chaves autorizadas e o helper ficaram iguais aos de antes' : 'versão, arquivos, configuração, chaves autorizadas e helper iguais aos de antes');
  } catch (erro) {
    return item(nome, 'falhou', `${erro.message}; reserva mantida no iPhone`, { reservaPendente: true });
  }
}

async function provarOsPacotes(contexto, nomes) {
  const itens = [];
  for (const nome of nomes) itens.push(await compararComAMain(contexto, nome));
  itens.push(await provarORespring(contexto));
  return itens;
}

async function instalarOHead(contexto, nomes) {
  const guardados = [];
  const itens = [];
  try {
    for (const nome of nomes) guardados.push(await guardar(contexto, nome));
    itens.push(...await provarOsPacotes(contexto, nomes));
  } catch (erro) {
    itens.push(item('iPhone: a prova parou antes do fim', 'falhou', erro.message));
  }
  return { itens, guardados };
}

async function devolverOAparelho(contexto, guardados) {
  const itens = [];
  for (const guardado of guardados) itens.push(await devolver(contexto, guardado));
  return itens;
}

async function limparOAparelho(aparelho) {
  await aparelho.ssh(['rm', '-rf', aparelho.pasta], { sudo: true });
}

module.exports = { devolverOAparelho, diferencas, instalarOHead, limparOAparelho, pacotesTocados, preverificar };
