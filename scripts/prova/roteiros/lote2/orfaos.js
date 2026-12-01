'use strict';

const fs = require('fs');
const path = require('path');
const { abrirOEletron, achado, conferir, executar, gerarVideo, naoDeu, prepararOAmbiente, terminar } = require('./comum');
const { AJUSTES_DA_CAMERA, apagarAChaveDaProva, avaliarANegada, negarNaChaveDaProva } = require('./camera-negada');

const FERRAMENTAS = ['iproxy.exe', 'ssh.exe', 'scrcpy.exe', 'ffmpeg.exe', 'adb.exe'];
const DURADOUROS = ['iproxy.exe', 'adb.exe'];
const SEM_OCULTAR_DE_PROPOSITO = 'scrcpy';
const TENTATIVAS_DO_APP = 2;
const PEDEM_JANELA_OCULTA = ['ssh', 'scp', 'iproxy', 'idevice_id', 'ideviceinfo'];

function fotografarOsProcessos() {
  const filtro = FERRAMENTAS.map(nome => `Name='${nome}'`).join(' or ');
  const comando = `Get-CimInstance Win32_Process -Filter "${filtro}" | ForEach-Object { "$($_.ProcessId)|$($_.Name)|$($_.ParentProcessId)|$($_.CommandLine)" }`;
  const linhas = executar('powershell.exe', ['-NoProfile', '-Command', comando], 60000).saida.split(/\r?\n/).filter(Boolean);
  return new Map(linhas.map(linha => linha.split('|')).map(([pid, nome, pai, ...comando]) => [Number(pid), { nome, pai, comando: comando.join('|').slice(0, 160) }]));
}

const nomesDosFilhos = resultado => [...new Set(resultado.filhos.map(filho => filho.nome.toLowerCase()))].sort();

function conferirAsChamadas(resultado) {
  const porPrograma = new Map();
  for (const chamada of resultado.chamadas) porPrograma.set(chamada.programa, [...(porPrograma.get(chamada.programa) || []), chamada]);
  for (const [programa, lista] of [...porPrograma].sort()) {
    const semOcultar = lista.filter(chamada => !chamada.windowsHide);
    const detalhe = `${lista.length} chamada(s), ${semOcultar.length} sem windowsHide (${[...new Set(lista.map(chamada => chamada.via))].join(', ')})`;
    if (PEDEM_JANELA_OCULTA.includes(programa)) conferir(`${programa}: cada chamada do app pede windowsHide`, semOcultar.length === 0, detalhe);
    else if (programa !== SEM_OCULTAR_DE_PROPOSITO && semOcultar.length) achado(`${programa}: chamadas sem windowsHide (fora do que a #78 pede)`, detalhe);
  }
}

function conferirACamera(resultado) {
  const { resposta } = resultado.camera;
  conferir('câmera com o ajuste de privacidade concedido: o app libera sem abrir os ajustes', resposta.success === true && resposta.estado === 'granted' && resultado.pedidosAoSistema.length === 0, JSON.stringify(resposta));
  const negada = avaliarANegada(resultado.cameraNegada);
  conferir(`câmera com o ajuste dos apps da área de trabalho negado (chave de prova no HKCU): o app responde denied e abre ${AJUSTES_DA_CAMERA}`, negada.ok, negada.detalhe);
}

function conferirALimpeza(erro) {
  conferir('a chave de prova da câmera sai do HKCU no fim', erro === null, erro || 'apagada');
}

function limparOReverse(resultado) {
  const { adb, id, haviaRegra } = resultado.rtmp;
  if (!id || haviaRegra) return;
  const restou = executar(adb, ['-s', id, 'reverse', '--list']).saida.includes('tcp:1935 tcp:11935');
  if (!restou) return;
  achado('o adb reverse feito pelo app continua ativo no aparelho depois de fechar o Nova', 'tcp:1935 tcp:11935 (o roteiro removeu)');
  executar(adb, ['-s', id, 'reverse', '--remove', 'tcp:1935']);
}

function descrever(pid, processo) {
  return `${processo.nome}:${pid} (pai ${processo.pai}) ${processo.comando}`;
}

function conferirAsSobras(antes, resultado) {
  const filhos = nomesDosFilhos(resultado);
  const conhecidos = FERRAMENTAS.filter(nome => filhos.includes(nome));
  conferir('antes de fechar, o Nova tinha scrcpy e ffmpeg filhos abertos', ['scrcpy.exe', 'ffmpeg.exe'].every(nome => conhecidos.includes(nome)), `filhos: ${filhos.join(', ')}`);
  const depois = fotografarOsProcessos();
  const nossos = new Set([resultado.pidDoNova, ...resultado.filhos.map(filho => filho.pid)].map(String));
  const sobras = [...depois].filter(([pid, processo]) => !antes.has(pid) && nossos.has(processo.pai));
  conferir('depois de fechar o Nova, nenhum iproxy, ssh, scrcpy, adb ou ffmpeg novo sobra', sobras.length === 0, sobras.length ? sobras.map(([pid, processo]) => descrever(pid, processo)).join(' | ') : 'nenhuma sobra');
  const duradouros = [...antes].filter(([, processo]) => DURADOUROS.includes(processo.nome));
  const sumiram = duradouros.filter(([pid]) => !depois.has(pid));
  conferir('os iproxy e o servidor adb que já existiam (de outras tarefas) continuam vivos', sumiram.length === 0, sumiram.length ? sumiram.map(([pid, processo]) => descrever(pid, processo)).join(' | ') : `${duradouros.length} iproxy/adb que já existiam continuam`);
  for (const [pid] of sobras) executar('taskkill', ['/F', '/PID', String(pid)]);
}

async function abrirOApp(pasta, video, chave) {
  const saida = path.join(pasta, 'saida.json');
  for (let tentativa = 1; tentativa <= TENTATIVAS_DO_APP; tentativa++) {
    fs.rmSync(saida, { force: true });
    const codigo = await abrirOEletron('orfaos-condutor.js', pasta, { NOVA_LOTE2_SAIDA: saida, NOVA_LOTE2_VIDEO: video, NOVA_LOTE2_RECURSOS: process.resourcesPath, NOVA_LOTE2_CHAVE_DA_CAMERA: chave });
    const resultado = fs.existsSync(saida) ? JSON.parse(fs.readFileSync(saida, 'utf8')) : { erro: 'sem resposta do app' };
    if (!resultado.erro || tentativa === TENTATIVAS_DO_APP) return { codigo, resultado, tentativa };
  }
  return null;
}

async function provarOsOrfaos() {
  const pasta = prepararOAmbiente('orfaos', { iphone: true });
  if (!pasta) return;
  const video = gerarVideo(pasta);
  if (!video) return naoDeu('órfãos ao sair', 'o ffmpeg não gerou o vídeo de teste');
  const chave = negarNaChaveDaProva();
  try {
    await provarComOApp(pasta, video, chave);
  } finally {
    conferirALimpeza(apagarAChaveDaProva());
  }
}

async function provarComOApp(pasta, video, chave) {
  const antes = fotografarOsProcessos();
  const { codigo, resultado, tentativa } = await abrirOApp(pasta, video, chave);
  conferir('o Nova fecha sozinho pelo caminho de encerramento do app', codigo === 0, `saída ${codigo}, tentativa ${tentativa}`);
  if (resultado.erro) {
    console.log(fs.readFileSync(path.join(pasta, 'app.log'), 'utf8').slice(-3000));
    return conferir('o app respondeu à prova', false, resultado.erro.slice(0, 300));
  }
  console.log(`iPhone: ${JSON.stringify(resultado.iphone)}; Android: ${JSON.stringify(resultado.android)}; câmera: ${JSON.stringify(resultado.camera)}; pedidos ao sistema: ${JSON.stringify(resultado.pedidosAoSistema)}`);
  conferirAsChamadas(resultado);
  conferirACamera(resultado);
  limparOReverse(resultado);
  conferirAsSobras(antes, resultado);
}

terminar(provarOsOrfaos);
