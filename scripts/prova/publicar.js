'use strict';

const path = require('path');

const REGISTRAR = path.join(__dirname, '..', 'regras', 'registrar-na-pr.js');
const RAIZ_DO_REPOSITORIO = path.join(__dirname, '..', '..');
const NAO_PUBLICOU = /Nada foi publicado[^\n]*/;

function argumentosDoRegistro({ pr, cobertura, arquivoDaNota, opcoes }) {
  const args = [REGISTRAR, 'prova', '--pr', String(pr.numero), '--head', pr.head, '--cobertura', cobertura, '--nota', arquivoDaNota];
  return [...args, ...(opcoes.repo ? ['--repo', opcoes.repo] : []), ...(opcoes.publicar ? ['--publicar'] : [])];
}

const recusaDoRegistro = resposta => NAO_PUBLICOU.exec(resposta.saida);

const falhouAoPublicar = resposta => recusaDoRegistro(resposta) !== null || resposta.codigo === 2;

const motivoDaRecusa = resposta => (recusaDoRegistro(resposta) ? recusaDoRegistro(resposta)[0] : resposta.saida).trim().slice(0, 300);

async function publicarAProva(pedido, rodarLocal) {
  const resposta = await rodarLocal('node', argumentosDoRegistro(pedido), { cwd: RAIZ_DO_REPOSITORIO });
  if (falhouAoPublicar(resposta)) return { publicada: false, detalhe: motivoDaRecusa(resposta), saida: resposta.saida };
  const { publicar } = pedido.opcoes;
  return { publicada: publicar, detalhe: publicar ? 'publicada no corpo da PR' : 'ensaio: nada foi publicado', saida: resposta.saida };
}

module.exports = { publicarAProva };
