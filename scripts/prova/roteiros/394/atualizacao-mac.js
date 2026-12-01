'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { caminhosDaProva, garantirPortas, versaoDoApp, versaoSeguinte, registrar } = require('./ambiente');
const { empacotar, acharOZip, assinarCopia, criarZipAdulterado } = require('./pacotes');
const { instalarONaPastaDeProva, pastaDeCacheDoAtualizador } = require('./aplicativo');
const { comOAppDeProva } = require('./ambiente-do-app');
const { cenarioRecusado, cenarioBom } = require('./cenarios');

const ARQUIVO_DE_FALHA_DA_TROCA = 'atualizacao-falhou.txt';

function registrarFalhaDaTroca(caminhos) {
  const arquivo = path.join(caminhos.dadosDoApp, ARQUIVO_DE_FALHA_DA_TROCA);
  if (fs.existsSync(arquivo)) registrar(`${ARQUIVO_DE_FALHA_DA_TROCA} guardado antes da limpeza: ${fs.readFileSync(arquivo, 'utf8').trim()}`);
}

function pacotesDaProva(caminhos) {
  const versao = versaoSeguinte(versaoDoApp());
  const zip = acharOZip(caminhos.saidaNova);
  const assinar = (nome) => assinarCopia({ zip, versao, chavePrivada: path.join(caminhos.chaves, nome, 'privada.pem'), pasta: path.join(caminhos.trabalho, 'assinando') });
  const certa = assinar('certa');
  return {
    versao,
    certo: { titulo: 'pacote certo', zip, assinatura: certa, versao },
    recusados: [
      { titulo: 'assinatura feita com outra chave', zip, assinatura: assinar('errada'), versao },
      { titulo: 'pacote sem arquivo .sig', zip, assinatura: null, versao },
      { titulo: 'zip adulterado com feed coerente e a assinatura original', zip: criarZipAdulterado({ caminhos, zip }), assinatura: certa, versao },
    ],
  };
}

async function recusar(caminhos) {
  const pacotes = pacotesDaProva(caminhos);
  instalarONaPastaDeProva({ caminhos, saida: caminhos.saidaAntiga });
  const pidsSalvos = new Set();
  const resultados = [];
  try {
    await comOAppDeProva({ caminhos, pidsSalvos }, async () => {
      for (const pacote of pacotes.recusados) resultados.push(await cenarioRecusado({ caminhos, pidsSalvos, pacote, versaoAntiga: versaoDoApp() }));
    });
  } finally {
    registrarFalhaDaTroca(caminhos);
  }
  return resultados.every(Boolean);
}

async function instalar(caminhos) {
  const pacotes = pacotesDaProva(caminhos);
  instalarONaPastaDeProva({ caminhos, saida: caminhos.saidaAntiga });
  const pidsSalvos = new Set();
  try {
    return await comOAppDeProva({ caminhos, pidsSalvos }, () => cenarioBom({ caminhos, pidsSalvos, pacote: pacotes.certo }));
  } finally {
    registrarFalhaDaTroca(caminhos);
  }
}

function limpar(caminhos) {
  registrarFalhaDaTroca(caminhos);
  fs.rmSync(caminhos.trabalho, { recursive: true, force: true });
  fs.rmSync(pastaDeCacheDoAtualizador(), { recursive: true, force: true });
  const biblioteca = path.join(os.userInfo().homedir, 'Library');
  for (const pasta of ['Application Support', 'Caches', 'Preferences', 'Saved Application State', 'Logs', 'HTTPStorages']) {
    const dentro = path.join(biblioteca, pasta);
    if (!fs.existsSync(dentro)) continue;
    for (const nome of fs.readdirSync(dentro).filter((item) => /prova382/i.test(item))) fs.rmSync(path.join(dentro, nome), { recursive: true, force: true });
  }
  registrar('pastas da prova apagadas');
  return true;
}

const COMANDOS = {
  'empacotar-antiga': (caminhos) => empacotar({ caminhos, versao: versaoDoApp(), saida: caminhos.saidaAntiga }) || true,
  'empacotar-nova': (caminhos) => empacotar({ caminhos, versao: versaoSeguinte(versaoDoApp()), saida: caminhos.saidaNova }) || true,
  recusar,
  instalar,
  limpar,
};

async function principal() {
  const comando = COMANDOS[process.argv[2]];
  if (!comando) throw new Error(`comando desconhecido: ${process.argv[2]}`);
  const caminhos = caminhosDaProva();
  if (process.argv[2].startsWith('empacotar')) await garantirPortas(caminhos.trabalho);
  const passou = await comando(caminhos);
  registrar(passou ? 'PASSOU' : 'FALHOU');
  process.exit(passou ? 0 : 1);
}

principal().catch((erro) => {
  console.error(erro.stack || erro.message);
  process.exit(1);
});
