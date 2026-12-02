'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const VERSAO_DO_PYTHON = '3.12.10';
const ENDERECO_DO_PYTHON = `https://www.python.org/ftp/python/${VERSAO_DO_PYTHON}/python-${VERSAO_DO_PYTHON}-embed-amd64.zip`;
const ENDERECO_DO_GET_PIP = 'https://bootstrap.pypa.io/get-pip.py';
const MODULOS_DO_ASSISTENTE = ['speech_recognition', 'sounddevice', 'edge_tts'];

async function baixarArquivo(endereco, arquivo) {
  const resposta = await fetch(endereco);
  if (!resposta.ok) throw new Error(`${endereco} respondeu ${resposta.status}`);
  fs.writeFileSync(arquivo, Buffer.from(await resposta.arrayBuffer()));
}

const textoDoPowerShell = (texto) => `'${texto.replace(/'/g, "''")}'`;

function extrairZip(zip, destino) {
  return ['-NoProfile', '-NonInteractive', '-Command', `Expand-Archive -LiteralPath ${textoDoPowerShell(zip)} -DestinationPath ${textoDoPowerShell(destino)} -Force`];
}

function ligarSitePackages(pasta) {
  const arquivo = fs.readdirSync(pasta).find((nome) => /^python\d+\._pth$/.test(nome));
  if (!arquivo) throw new Error(`O Python embutido em ${pasta} não tem o arquivo ._pth`);
  const caminho = path.join(pasta, arquivo);
  fs.writeFileSync(caminho, fs.readFileSync(caminho, 'utf8').replace(/^#\s*import site/m, 'import site'));
}

async function montarPythonEmbutido({ destino, requisitos, rodar, baixar = baixarArquivo }) {
  const trabalho = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-python-embutido-'));
  try {
    const zip = path.join(trabalho, 'python.zip');
    const getPip = path.join(trabalho, 'get-pip.py');
    await baixar(ENDERECO_DO_PYTHON, zip);
    await baixar(ENDERECO_DO_GET_PIP, getPip);
    fs.rmSync(destino, { recursive: true, force: true });
    fs.mkdirSync(destino, { recursive: true });
    await rodar('powershell.exe', extrairZip(zip, destino));
    ligarSitePackages(destino);
    const python = path.join(destino, 'python.exe');
    await rodar(python, [getPip, '--no-warn-script-location']);
    await rodar(python, ['-m', 'pip', 'install', '--no-warn-script-location', '-r', requisitos]);
    await rodar(python, ['-c', `import ${MODULOS_DO_ASSISTENTE.join(', ')}`]);
  } finally {
    fs.rmSync(trabalho, { recursive: true, force: true });
  }
  return destino;
}

function pastaDoPythonPronto({ cache, requisitos }) {
  const impressao = crypto.createHash('sha256').update(VERSAO_DO_PYTHON).update(fs.readFileSync(requisitos)).digest('hex').slice(0, 12);
  return path.join(cache, `python-embutido-windows-${impressao}`);
}

async function prepararPythonEmbutido({ cache, requisitos, rodar, baixar }) {
  const pronto = pastaDoPythonPronto({ cache, requisitos });
  if (fs.existsSync(path.join(pronto, 'python.exe'))) return pronto;
  const andamento = `${pronto}.andamento`;
  await montarPythonEmbutido({ destino: andamento, requisitos, rodar, baixar });
  fs.rmSync(pronto, { recursive: true, force: true });
  fs.renameSync(andamento, pronto);
  return pronto;
}

module.exports = { montarPythonEmbutido, prepararPythonEmbutido, pastaDoPythonPronto, MODULOS_DO_ASSISTENTE, VERSAO_DO_PYTHON, ENDERECO_DO_PYTHON, ENDERECO_DO_GET_PIP };
