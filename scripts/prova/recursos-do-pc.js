'use strict';

const { usarOsArquivos } = require('./arquivos-da-maquina');

const SEM_RECURSOS = { ambiente: {}, faltas: [] };
const PROGRAMAS_DO_USUARIO = ['AppData', 'Local', 'Programs'];
const PASTAS_DO_APP_INSTALADO = ['Nova AI', 'Encenario'];
const NAO_RECEBEU_VALOR = /Received undefined/;
const CONSERTO_DO_APP_INSTALADO = 'instale o Encenario neste PC pelo instalador mais recente (por usuário, em %LOCALAPPDATA%\\Programs\\Encenario, ou em %LOCALAPPDATA%\\Programs\\Nova AI quando ele atualizou o Nova AI) ou aponte a variável para a pasta resources de um app instalado';

const RECURSOS = [
  {
    variavel: 'NOVA_PROVA_CHAVE_IPHONE',
    onde: ({ caminho, home, maquina }) => caminho.join(home, ...maquina.iphone.identidade.split('/')),
    conserto: 'copie a chave ssh do iPhone 8 para ~/.ssh/id_ed25519_iphone8 neste PC (a mesma que o lote usa na porta 2223) ou aponte NOVA_PROVA_CHAVE_IPHONE para ela',
  },
  {
    variavel: 'NOVA_PROVA_FERRAMENTAS_USB',
    onde: ({ caminho, recursos }) => caminho.join(recursos, 'ios-tools', 'bin'),
    conserto: `faltam as ferramentas do iPhone por USB (iproxy, idevice_id, ideviceinfo e ideviceinstaller em resources\\ios-tools\\bin): ${CONSERTO_DO_APP_INSTALADO}; um app instalado sem essa pasta é antigo demais`,
  },
  {
    variavel: 'NOVA_PROVA_APK',
    onde: ({ caminho, recursos }) => caminho.join(recursos, 'nova-cam-spoofer.apk'),
    conserto: `falta o nova-cam-spoofer.apk em resources do app instalado: ${CONSERTO_DO_APP_INSTALADO}`,
  },
  {
    variavel: 'NOVA_PROVA_RECURSOS_EMPACOTADOS',
    onde: ({ recursos }) => recursos,
    conserto: `falta a pasta resources de um app instalado: ${CONSERTO_DO_APP_INSTALADO}`,
  },
];

const valorDe = (recurso, contexto, ambiente) => ambiente[recurso.variavel] || recurso.onde(contexto);

const FERRAMENTAS_USB = 'NOVA_PROVA_FERRAMENTAS_USB';

const podeMontarAsFerramentas = (maquina, ambiente) => Boolean(maquina.ferramentasUsb) && !ambiente[FERRAMENTAS_USB];

async function montarAsFerramentasQueFaltam(maquina, home, recursos) {
  const falta = recursos.faltas.find(item => item.variavel === FERRAMENTAS_USB);
  if (!falta) return recursos;
  try {
    const pasta = await maquina.ferramentasUsb.montar(home);
    return { ambiente: { ...recursos.ambiente, [FERRAMENTAS_USB]: pasta }, faltas: recursos.faltas.filter(item => item !== falta) };
  } catch (erro) {
    const conserto = `o lote não conseguiu montá-las pelo MSYS2 (${erro.message}); ${falta.conserto}`;
    return { ...recursos, faltas: recursos.faltas.map(item => (item === falta ? { ...falta, conserto, montagemFalhou: true } : item)) };
  }
}

async function acharAPastaDoAppInstalado({ caminho, home, arquivos }) {
  const pastas = PASTAS_DO_APP_INSTALADO.map(nome => caminho.join(home, ...PROGRAMAS_DO_USUARIO, nome));
  for (const pasta of pastas) {
    if (await arquivos.existe(pasta)) return pasta;
  }
  return pastas[0];
}

async function acharOsRecursosDoPc(maquina, home, ambiente = {}) {
  if (maquina.nome !== 'windows') return SEM_RECURSOS;
  const { caminho } = maquina;
  const arquivos = usarOsArquivos(maquina);
  const instalado = await acharAPastaDoAppInstalado({ caminho, home, arquivos });
  const contexto = { caminho, home, maquina, recursos: caminho.join(instalado, 'resources') };
  const achados = {};
  const faltas = [];
  for (const recurso of RECURSOS) {
    const valor = valorDe(recurso, contexto, ambiente);
    if (await arquivos.existe(valor)) achados[recurso.variavel] = valor;
    else faltas.push({ variavel: recurso.variavel, conserto: recurso.conserto });
  }
  const recursos = { ambiente: achados, faltas };
  return podeMontarAsFerramentas(maquina, ambiente) ? montarAsFerramentasQueFaltam(maquina, home, recursos) : recursos;
}

const jaDito = (resposta, falta) => resposta.naoDeu.some(parte => `${parte.oQue} ${parte.motivo}`.includes(falta.variavel));

function faltasCitadas(resposta, faltas) {
  const pelaVariavel = faltas.filter(falta => resposta.texto.includes(falta.variavel));
  if (pelaVariavel.length) return pelaVariavel;
  return NAO_RECEBEU_VALOR.test(resposta.texto) ? faltas : [];
}

const parteDaFalta = falta => ({ oQue: `${falta.variavel} falta neste PC`, motivo: falta.conserto });
const parteDaMontagem = falta => ({ oQue: `${falta.variavel}: a montagem pelo MSYS2 falhou`, motivo: falta.conserto });

function comAsFaltasDoPc(resposta, faltas = []) {
  const montagensJaDitas = faltas.filter(falta => falta.montagemFalhou && jaDito(resposta, falta));
  const novas = resposta.codigo === 0 ? [] : faltasCitadas(resposta, faltas).filter(falta => !jaDito(resposta, falta));
  if (!novas.length && !montagensJaDitas.length) return resposta;
  return { ...resposta, naoDeu: [...resposta.naoDeu, ...novas.map(parteDaFalta), ...montagensJaDitas.map(parteDaMontagem)] };
}

module.exports = { acharOsRecursosDoPc, comAsFaltasDoPc };
