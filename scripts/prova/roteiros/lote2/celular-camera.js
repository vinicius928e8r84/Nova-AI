'use strict';

const path = require('path');
const { provarOPcCam, provarOSpoofCam } = require('./paginas-de-video');
const { acharOAndroid, conferir, doApp, esperar, executar, montarOServico, naoDeu, pastaDaEvidencia, prepararOAmbiente, processosPorNome, terminar } = require('./comum');
const { abaPeloId, abrirAbaNova, adbDoAparelho, ativarAba, avaliar, esperarPor, fecharAbas, fotografarOCelular, ipDoCelular, ipDoPcNaMesmaRede, listarAbas, tocarNoBotaoQueLibera } = require('./chrome-celular');

const PORTA_DA_PONTE = 8899;
const PORTA_DO_DEPURADOR = 19222;
const CLICAR_EM_INICIAR = 'document.getElementById("startBtn").click(); "clicado"';
const BOTAO_DE_INICIAR_PRONTO = 'Boolean(document.getElementById("startBtn"))';
const PROCEDER_NO_AVISO = 'document.getElementById("details-button").click(); document.getElementById("proceed-link").click(); "aceito"';

async function aceitarOCertificado(aba) {
  const aviso = await esperarPor(async () => {
    const lido = await avaliar(aba, 'document.title + " | " + Boolean(document.getElementById("details-button"))');
    return /true$/.test(String(lido.value)) ? lido : null;
  }, 8000);
  if (aviso) await avaliar(aba, PROCEDER_NO_AVISO);
  const corpo = aviso ? '' : String((await avaliar(aba, 'document.documentElement.outerHTML.slice(0, 600)')).value);
  return { eAviso: Boolean(aviso), titulo: aviso ? String(aviso.value) : corpo };
}

async function provarAPonteNoChrome(contexto) {
  const { ponte, adb, ip } = contexto;
  const estado = await ponte.startServer(PORTA_DA_PONTE);
  conferir('a ponte da câmera sobe em https na 8899', estado.active === true && estado.isHttps === true, `https ${estado.isHttps}, porta ${estado.port}`);
  const aba = await abrirAbaNova(adb, PORTA_DO_DEPURADOR, { endereco: `https://${ip}:${PORTA_DA_PONTE}/phone-cam`, trecho: `${ip}:${PORTA_DA_PONTE}` });
  if (!aba) return conferir('o Chrome do celular abre https://<endereço local>:8899', false, 'a aba não apareceu');
  const certificado = await aceitarOCertificado(aba);
  conferir('o Chrome do celular mostra o aviso do certificado e o roteiro aceita', certificado.eAviso, certificado.titulo);
  const aberta = await esperarPor(async () => {
    const atual = await abaPeloId(PORTA_DO_DEPURADOR, aba.id);
    const pronta = atual && atual.url.includes('/phone-cam') && (await avaliar(atual, BOTAO_DE_INICIAR_PRONTO)).value === true;
    return pronta ? atual : null;
  }, 15000);
  conferir('depois de aceitar, a página /phone-cam abre no celular', Boolean(aberta), aberta ? aberta.title : 'sem página');
  if (aberta) await provarOEnvio(contexto, aberta);
  return aberta;
}

async function liberarACamera(adb) {
  for (let tentativa = 0; tentativa < 8; tentativa++) {
    await esperar(1000);
    if (tocarNoBotaoQueLibera(adb)) return true;
  }
  return false;
}

async function provarOEnvio(contexto, aba) {
  const { ponte, adb, celular, id } = contexto;
  await ativarAba(PORTA_DO_DEPURADOR, aba);
  await avaliar(aba, CLICAR_EM_INICIAR);
  const liberou = await liberarACamera(adb);
  const chegou = await esperarPor(async () => ponte.lastPhoneFrame && (await ponte.getStatus()).sendersCount >= 1, 15000);
  const estado = await ponte.getStatus();
  conferir('a câmera real do Android envia quadros para o Nova pela página /phone-cam', Boolean(chegou), `remetentes ${estado.sendersCount}, quadro com ${String(ponte.lastPhoneFrame || '').length} caracteres; pedido de permissão aceito pelo roteiro: ${liberou}`);
  fotografarOCelular(celular, id, path.join(pastaDaEvidencia(), 'celular-phone-cam.png'));
}

async function provarORedirecionamento(contexto) {
  const { adb, ip } = contexto;
  const aba = await abrirAbaNova(adb, PORTA_DO_DEPURADOR, { endereco: `http://${ip}:${PORTA_DA_PONTE - 1}/`, trecho: ip });
  const redirecionou = aba && await esperarPor(async () => {
    const atual = await abaPeloId(PORTA_DO_DEPURADOR, aba.id);
    return atual && atual.url.startsWith(`https://${ip}:${PORTA_DA_PONTE}/`) ? atual : null;
  }, 15000);
  conferir('o http da 8898 redireciona para o https da 8899 no Chrome do celular', Boolean(redirecionou), redirecionou ? redirecionou.url : 'sem redirecionamento');
}

const scrcpyAbertos = () => processosPorNome('scrcpy.exe').length;

async function provarUmLado(ponte, celular, contexto) {
  const { aparelho, lado } = contexto;
  const iniciado = await ponte.startAdbCameraStream(aparelho.id, lado, '1280x720', '30');
  await esperar(7000);
  const camera = executar(celular.adbPath, ['-s', aparelho.id, 'shell', 'dumpsys', 'media.camera']).saida;
  conferir(`câmera ${lado} do Android pelo scrcpy abre e segue ativa`, iniciado.success === true && scrcpyAbertos() > 0, `scrcpy ${scrcpyAbertos()} processo(s); cliente de câmera no aparelho: ${/Client|client/.test(camera)}`);
  await ponte.stopAdbCameraStream(aparelho.id, lado);
  await esperar(2000);
  conferir(`parar a câmera ${lado} fecha o scrcpy`, scrcpyAbertos() === 0, `${scrcpyAbertos()} scrcpy(s) depois de parar`);
}

function criarAPonte(celular) {
  const Ponte = doApp('live-cam-bridge');
  return new Ponte(null, { getPath: () => process.env.NOVA_USER_DATA }, celular);
}

async function provarAScrcpy(celular, aparelho) {
  const ponte = criarAPonte(celular);
  for (const lado of ['back', 'front']) await provarUmLado(ponte, celular, { aparelho, lado });
}

const ABA_DA_PONTE = new RegExp(`:(${PORTA_DA_PONTE - 1}|${PORTA_DA_PONTE})/`);

async function provarOChrome(contexto) {
  const sobras = await fecharAbas(PORTA_DO_DEPURADOR, aba => ABA_DA_PONTE.test(aba.url));
  conferir('o Chrome do celular começa sem abas da ponte de rodadas anteriores', (await listarAbas(PORTA_DO_DEPURADOR)).every(aba => !ABA_DA_PONTE.test(aba.url)), `${sobras} aba(s) antiga(s) fechada(s)`);
  const abertas = new Set((await listarAbas(PORTA_DO_DEPURADOR)).map(aba => aba.id));
  try {
    await provarAPonteNoChrome(contexto);
    await provarORedirecionamento(contexto);
    const pasta = path.dirname(process.env.NOVA_USER_DATA);
    const completo = { ...contexto, porta: PORTA_DA_PONTE, depurador: PORTA_DO_DEPURADOR };
    await provarOPcCam(completo, pasta);
    await provarOSpoofCam(completo, pasta);
  } finally {
    await fecharAbas(PORTA_DO_DEPURADOR, aba => !abertas.has(aba.id));
    await contexto.ponte.stopServer();
    contexto.adb('forward', '--remove', `tcp:${PORTA_DO_DEPURADOR}`);
  }
}

async function provarOCelular() {
  prepararOAmbiente('celular-camera');
  const celular = montarOServico();
  await celular.ensureTools(false);
  const aparelho = await acharOAndroid(celular);
  if (!aparelho) return naoDeu('câmera do Android', 'sem Android ligado');
  const adb = adbDoAparelho(celular, aparelho.id);
  const ip = ipDoPcNaMesmaRede(ipDoCelular(adb));
  if (!ip) return naoDeu('Chrome do celular', 'o PC e o celular não estão na mesma rede Wi-Fi');
  adb('forward', `tcp:${PORTA_DO_DEPURADOR}`, 'localabstract:chrome_devtools_remote');
  const ponte = criarAPonte(celular);
  await ponte.setSelectedIp(ip);
  await provarOChrome({ ponte, adb, celular, id: aparelho.id, ip });
  await provarAScrcpy(celular, aparelho);
}

terminar(provarOCelular);
