'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ESPELHO = 'https://mirror.msys2.org/mingw/ucrt64';
const PREFIXO = 'mingw-w64-ucrt-x86_64-';
const PEDIDOS = ['libimobiledevice', 'libusbmuxd', 'ideviceinstaller'].map(nome => PREFIXO + nome);

const tarDoWindows = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');

function extrair(arquivo, destino) {
  fs.mkdirSync(destino, { recursive: true });
  const feito = spawnSync(tarDoWindows(), ['-xf', arquivo, '-C', destino], { encoding: 'utf8', windowsHide: true });
  if (feito.status !== 0) throw new Error(`tar ${path.basename(arquivo)} saiu com ${feito.status}: ${feito.stderr || feito.error}`);
}

async function baixar(endereco, destino) {
  const resposta = await fetch(endereco);
  if (!resposta.ok) throw new Error(`${endereco}: HTTP ${resposta.status}`);
  const dados = Buffer.from(await resposta.arrayBuffer());
  fs.writeFileSync(destino, dados);
  return dados;
}

function camposDoDesc(texto) {
  const campos = {};
  for (const bloco of texto.split(/\n\n+/)) {
    const [cabeca, ...valores] = bloco.trim().split('\n');
    const nome = /^%(\w+)%$/.exec(cabeca || '');
    if (nome) campos[nome[1]] = valores;
  }
  return campos;
}

const semVersao = dependencia => dependencia.split(/[<>=]/)[0];

function lerOBanco(pasta) {
  const porNome = new Map();
  for (const entrada of fs.readdirSync(pasta)) {
    const desc = path.join(pasta, entrada, 'desc');
    if (!fs.existsSync(desc)) continue;
    const campos = camposDoDesc(fs.readFileSync(desc, 'utf8'));
    const pacote = { nome: campos.NAME[0], arquivo: campos.FILENAME[0], sha256: campos.SHA256SUM[0], depende: (campos.DEPENDS || []).map(semVersao) };
    for (const nome of [pacote.nome, ...(campos.PROVIDES || []).map(semVersao)]) if (!porNome.has(nome)) porNome.set(nome, pacote);
  }
  return porNome;
}

function fecharAsDependencias(porNome, pedidos) {
  const faltando = pedidos.filter(pedido => !porNome.has(pedido));
  if (faltando.length) throw new Error(`o banco do MSYS2 não tem ${faltando.join(', ')}`);
  const escolhidos = new Map();
  const fila = [...pedidos];
  while (fila.length) {
    const pacote = porNome.get(fila.shift());
    if (!pacote || escolhidos.has(pacote.nome)) continue;
    escolhidos.set(pacote.nome, pacote);
    fila.push(...pacote.depende.filter(nome => nome.startsWith(PREFIXO)));
  }
  return [...escolhidos.values()];
}

async function instalarNaPasta(pacote, pastas) {
  const arquivo = path.join(pastas.baixados, pacote.arquivo);
  const dados = await baixar(`${ESPELHO}/${pacote.arquivo}`, arquivo);
  const soma = crypto.createHash('sha256').update(dados).digest('hex');
  if (soma !== pacote.sha256) throw new Error(`${pacote.arquivo}: sha256 ${soma}, o banco diz ${pacote.sha256}`);
  extrair(arquivo, pastas.raiz);
}

async function montarOPrefixo(pasta) {
  const pastas = { raiz: path.join(pasta, 'msys2'), baixados: path.join(pasta, 'baixados'), banco: path.join(pasta, 'banco') };
  fs.mkdirSync(pastas.baixados, { recursive: true });
  const banco = path.join(pastas.baixados, 'ucrt64.db');
  await baixar(`${ESPELHO}/ucrt64.db`, banco);
  extrair(banco, pastas.banco);
  const pacotes = fecharAsDependencias(lerOBanco(pastas.banco), PEDIDOS);
  for (const pacote of pacotes) await instalarNaPasta(pacote, pastas);
  return { prefixo: path.join(pastas.raiz, 'ucrt64'), pacotes: pacotes.map(pacote => pacote.arquivo) };
}

module.exports = { montarOPrefixo };
