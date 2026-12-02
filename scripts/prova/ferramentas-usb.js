'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { rodar, ultimasLinhas } = require('./processo');
const RECEITA = require('./ferramentas-usb-do-msys2.json');

const PASTA_DO_CACHE = ['AppData', 'Local', 'nova-prova', 'ferramentas-usb'];
const TEMPO_DA_EXTRACAO = 300000;

const somaDe = dados => crypto.createHash('sha256').update(dados).digest('hex');

const chaveDaReceita = receita => somaDe(JSON.stringify(receita.pacotes)).slice(0, 12);

const tarDoWindows = () => path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');

async function baixarPelaRede(endereco) {
  const resposta = await fetch(endereco);
  if (!resposta.ok) throw new Error(`${endereco}: HTTP ${resposta.status}`);
  return Buffer.from(await resposta.arrayBuffer());
}

function extrairComOTar(rodarProcesso) {
  return async (arquivo, destino) => {
    const resposta = await rodarProcesso(tarDoWindows(), ['-xf', arquivo, '-C', destino], { tempo: TEMPO_DA_EXTRACAO });
    if (resposta.codigo !== 0) throw new Error(`tar ${path.basename(arquivo)} saiu com ${resposta.codigo}: ${ultimasLinhas(resposta.erro || resposta.saida)}`);
  };
}

function lerSeConfere(arquivo, pacote) {
  if (!fs.existsSync(arquivo)) return null;
  const dados = fs.readFileSync(arquivo);
  return somaDe(dados) === pacote.sha256 ? dados : null;
}

function pastasDoCache(caminho, home, receita) {
  const raiz = caminho.join(home, ...PASTA_DO_CACHE);
  const chave = chaveDaReceita(receita);
  return { baixados: caminho.join(raiz, 'baixados'), pronta: caminho.join(raiz, chave), montando: caminho.join(raiz, `${chave}.montando`) };
}

function criarFerramentasUsb({ rodarProcesso = rodar, baixar = baixarPelaRede, extrair = extrairComOTar(rodarProcesso), caminho = path.win32, receita = RECEITA } = {}) {
  const binDe = pasta => caminho.join(pasta, 'ucrt64', 'bin');
  const temTodas = pasta => receita.ferramentas.every(nome => fs.existsSync(caminho.join(binDe(pasta), `${nome}.exe`)));

  async function pacoteConferido(pacote, baixados) {
    const arquivo = caminho.join(baixados, pacote.arquivo);
    if (lerSeConfere(arquivo, pacote)) return arquivo;
    const dados = await baixar(`${receita.espelho}/${pacote.arquivo}`);
    const soma = somaDe(dados);
    if (soma !== pacote.sha256) throw new Error(`${pacote.arquivo}: sha256 ${soma}, a receita fixa ${pacote.sha256}`);
    fs.writeFileSync(arquivo, dados);
    return arquivo;
  }

  async function montarDoZero(pastas) {
    fs.rmSync(pastas.montando, { recursive: true, force: true });
    fs.mkdirSync(pastas.montando, { recursive: true });
    fs.mkdirSync(pastas.baixados, { recursive: true });
    for (const pacote of receita.pacotes) await extrair(await pacoteConferido(pacote, pastas.baixados), pastas.montando);
    const faltando = receita.ferramentas.filter(nome => !fs.existsSync(caminho.join(binDe(pastas.montando), `${nome}.exe`)));
    if (faltando.length) throw new Error(`os pacotes do MSYS2 não trouxeram ${faltando.map(nome => `${nome}.exe`).join(', ')}`);
    fs.rmSync(pastas.pronta, { recursive: true, force: true });
    fs.renameSync(pastas.montando, pastas.pronta);
  }

  return {
    async montar(home) {
      const pastas = pastasDoCache(caminho, home, receita);
      if (!temTodas(pastas.pronta)) await montarDoZero(pastas);
      return binDe(pastas.pronta);
    },
  };
}

module.exports = { chaveDaReceita, criarFerramentasUsb };
