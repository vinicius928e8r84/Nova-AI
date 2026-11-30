'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { getVaultPath } = require('./main.caminhos');

const PASTA_DO_COFRE = 'Nova_Vault';
const PASTA_DAS_CONVERSAS = 'Chats';
const ARQUIVO_DA_ATIVIDADE = 'MyActivity.json';
const MARCACAO_HTML = /<[^>]+>/g;
const ESPACOS_SEGUIDOS = /\s+/g;
const RETICENCIAS = '...';

const ENTIDADES_DA_BUSCA = [[/&quot;/g, '"'], [/&amp;/g, '&']];
const ENTIDADES_DO_GRAFO = [...ENTIDADES_DA_BUSCA, [/&lt;/g, '<'], [/&gt;/g, '>'], [/&nbsp;/g, ' ']];

const pastaDasConversas = () => path.join(getVaultPath(), PASTA_DAS_CONVERSAS);

function caminhosDaAtividade() {
  return [
    path.join(path.dirname(app.getPath('exe')), PASTA_DO_COFRE, ARQUIVO_DA_ATIVIDADE),
    path.join(__dirname, '..', PASTA_DO_COFRE, ARQUIVO_DA_ATIVIDADE),
  ];
}

const primeiroQueExiste = (caminhos) => caminhos.find((caminho) => fs.existsSync(caminho)) || null;

const lerAtividades = (caminho) => JSON.parse(fs.readFileSync(caminho, 'utf8'));

function limparHtml(html, entidades) {
  const semMarcacao = (html || '').replace(MARCACAO_HTML, ' ');
  const comEntidades = entidades.reduce((texto, [padrao, troca]) => texto.replace(padrao, troca), semMarcacao);
  return comEntidades.replace(ESPACOS_SEGUIDOS, ' ').trim();
}

const limparHtmlDaBusca = (html) => limparHtml(html, ENTIDADES_DA_BUSCA);

const limparHtmlDoGrafo = (html) => limparHtml(html, ENTIDADES_DO_GRAFO);

const cortarComReticencias = (texto, limite) => (texto.length > limite ? texto.substring(0, limite) + RETICENCIAS : texto);

module.exports = {
  pastaDasConversas, caminhosDaAtividade, primeiroQueExiste, lerAtividades,
  limparHtmlDaBusca, limparHtmlDoGrafo, cortarComReticencias,
};
