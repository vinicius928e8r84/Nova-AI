'use strict';

const path = require('path');

const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const servicos = path.join(raiz, 'app', 'electron', 'services');
const { executarNoIphone } = require(path.join(servicos, 'iphone-comando'));
const { AcompanhanteTermico, ARQUIVO_DO_ESTADO_TERMICO, comandoParaGravarControle } = require(path.join(servicos, 'cam-live-iphone-termico'));

const LEITOR = '/var/jb/usr/bin/novathermal';
const DYLIB = '/var/jb/Library/MobileSubstrate/DynamicLibraries/NovaThermal.dylib';
const FILTRO = '/var/jb/Library/MobileSubstrate/DynamicLibraries/NovaThermal.plist';
const PASSO_DA_VIGIA_EM_MS = 5000;
const ESPERA_ATE_O_DEGRAU_1_EM_MS = 45000;
const ESPERA_ATE_O_DEGRAU_2_EM_MS = 265000;
const ESPERA_DO_FECHAMENTO_EM_MS = 15000;
const ABERTA = { sessions: [{ running: true, video: true }] };
const FECHADA = { sessions: [{ running: false, video: false }] };

const dormir = (milissegundos) => new Promise((resolve) => setTimeout(resolve, milissegundos));
const naoDeu = (oQue, motivo) => console.log(`NÃO DEU | ${oQue} | ${motivo}`);

async function noIphone(comando) {
  const resposta = await executarNoIphone(comando);
  if (!resposta.ok) throw new Error(`"${comando}" falhou no iPhone: ${String(resposta.error).slice(0, 200)}`);
  return resposta.stdout.trim();
}

const gravar = (controle) => noIphone(comandoParaGravarControle(controle));
const lerComGancho = async () => Number(await noIphone(`${LEITOR} --com-gancho`));
const lerSemGancho = async () => Number(await noIphone(LEITOR));
const lerOArquivo = async () => JSON.parse(await noIphone(`cat ${ARQUIVO_DO_ESTADO_TERMICO}`));

function exigir(oQue, lido, esperado) {
  const certo = JSON.stringify(lido) === JSON.stringify(esperado);
  console.log(`${certo ? 'ok' : 'ERRADO'} | ${oQue} | lido ${JSON.stringify(lido)}, esperado ${JSON.stringify(esperado)}`);
  if (!certo) throw new Error(`${oQue}: lido ${JSON.stringify(lido)}, esperado ${JSON.stringify(esperado)}`);
}

async function conferirOPacote() {
  const instalados = await noIphone(`ls ${DYLIB} ${FILTRO} ${LEITOR}`);
  console.log(`arquivos do pacote no aparelho:\n${instalados}`);
  const filtro = await noIphone(`cat ${FILTRO}`);
  for (const bundle of ['com.zhiliaoapp.musically', 'com.burbn.instagram', 'net.whatsapp.WhatsApp']) {
    if (!filtro.includes(bundle)) throw new Error(`o filtro instalado não cita ${bundle}`);
  }
}

async function conferirOGancho(real) {
  const forcado = (real + 1) % 4;
  await gravar({ enabled: true, thermalState: forcado, validForSeconds: 90 });
  exigir('com o controle valendo, o processo com o gancho lê o estado do arquivo', await lerComGancho(), forcado);
  exigir('sem o gancho (fora do filtro) o mesmo processo lê o estado real', await lerSemGancho(), real);
  await gravar({ enabled: false });
  exigir('com o controle desabilitado, o gancho devolve o estado real', await lerComGancho(), real);
  await gravar({ enabled: true, thermalState: forcado, validForSeconds: 3 });
  exigir('dentro do prazo, o gancho devolve o estado do arquivo', await lerComGancho(), forcado);
  await dormir(6000);
  exigir('depois do prazo, o gancho devolve o estado real', await lerComGancho(), real);
}

async function seguirAteOTempo(acompanhante, estado, inicio, ateMs) {
  while (Date.now() - inicio < ateMs) {
    await acompanhante.observar(estado, Date.now());
    await dormir(PASSO_DA_VIGIA_EM_MS);
  }
  await acompanhante.observar(estado, Date.now());
}

async function conferirACurva() {
  const acompanhante = new AcompanhanteTermico({ gravar });
  const inicio = Date.now();
  await acompanhante.observar(ABERTA, inicio);
  exigir('câmera recém-aberta: o arquivo diz estado 0', (await lerOArquivo()).thermalState, 0);
  await seguirAteOTempo(acompanhante, ABERTA, inicio, ESPERA_ATE_O_DEGRAU_1_EM_MS);
  exigir(`depois de ${ESPERA_ATE_O_DEGRAU_1_EM_MS / 1000} s abertos: o arquivo diz estado 1`, (await lerOArquivo()).thermalState, 1);
  exigir('depois do degrau 1: o processo com o gancho lê 1', await lerComGancho(), 1);
  await seguirAteOTempo(acompanhante, ABERTA, inicio, ESPERA_ATE_O_DEGRAU_2_EM_MS);
  exigir(`depois de ${ESPERA_ATE_O_DEGRAU_2_EM_MS / 1000} s abertos: o arquivo diz estado 2`, (await lerOArquivo()).thermalState, 2);
  exigir('depois do degrau 2: o processo com o gancho lê 2', await lerComGancho(), 2);
  const fechamento = Date.now();
  await seguirAteOTempo(acompanhante, FECHADA, fechamento, ESPERA_DO_FECHAMENTO_EM_MS);
  exigir('câmera fechada: o arquivo volta a dizer estado 0', (await lerOArquivo()).thermalState, 0);
  exigir('câmera fechada: o processo com o gancho lê 0', await lerComGancho(), 0);
  return acompanhante;
}

async function principal() {
  const existe = await executarNoIphone(`test -x ${LEITOR} && test -e ${DYLIB}`);
  if (!existe.ok) return naoDeu('o pacote novamodel do head com o NovaThermal', `faltam ${LEITOR} ou ${DYLIB} no aparelho: o pacote do head não está instalado`);
  await conferirOPacote();
  const real = await lerSemGancho();
  console.log(`estado térmico real do aparelho agora: ${real}`);
  try {
    await conferirOGancho(real);
    const acompanhante = await conferirACurva();
    await acompanhante.encerrar();
    exigir('injeção desligada: o arquivo diz desabilitado', await lerOArquivo(), { enabled: false });
    exigir('injeção desligada: o gancho devolve o estado real', await lerComGancho(), await lerSemGancho());
  } finally {
    await executarNoIphone(`rm -f ${ARQUIVO_DO_ESTADO_TERMICO} ${ARQUIVO_DO_ESTADO_TERMICO}.nova-next`);
  }
  console.log('Este item não abre a câmera injetada (a vigia recebe sessions[].running simulado) nem lê dentro do processo do TikTok (a linha "NovaThermal: ... lê estado" do log).');
}

principal().catch((erro) => {
  console.error(`FALHOU: ${erro.message}`);
  process.exitCode = 1;
});
