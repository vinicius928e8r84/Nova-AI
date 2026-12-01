'use strict';

const { ETAPAS, maioresPor } = require('./estatistica');

const QUANTIDADE_NA_LISTA = 12;
const SEM_VALOR = '—';

const ms = valor => (valor === null || valor === undefined ? SEM_VALOR : String(Math.round(valor)));
const faixa = resumo => (resumo.amostras ? `${ms(resumo.minimo)}–${ms(resumo.maximo)}` : SEM_VALOR);

function linhasDasEtapas(etapas) {
  let anterior = null;
  return ETAPAS.map(([chave, nome]) => {
    const resumo = etapas[chave];
    const passo = resumo.mediana !== null && anterior !== null ? ms(resumo.mediana - anterior) : SEM_VALOR;
    if (resumo.mediana !== null) anterior = resumo.mediana;
    return `| ${nome} | ${ms(resumo.mediana)} | ${faixa(resumo)} | ${passo} |`;
  });
}

function tabelaDasEtapas(etapas) {
  return [
    '| Etapa | Mediana (ms desde o início do processo) | Mínimo–máximo | Desde a etapa anterior |',
    '| --- | ---: | ---: | ---: |',
    ...linhasDasEtapas(etapas),
  ].join('\n');
}

function tabelaDosArquivos(arquivos) {
  const linhas = maioresPor(arquivos, 'inclusivo', QUANTIDADE_NA_LISTA)
    .map(([nome, linha]) => `| \`${nome}\` | ${ms(linha.inclusivo.mediana)} | ${ms(linha.proprio.mediana)} | ${ms(linha.inicio.mediana)} |`);
  return ['| Arquivo do app | Com o que ele carrega (ms) | Só ele (ms) | Carregado em (ms) |', '| --- | ---: | ---: | ---: |', ...linhas].join('\n');
}

function tabelaDosPacotes(pacotes) {
  const linhas = maioresPor(pacotes, 'proprio', QUANTIDADE_NA_LISTA)
    .map(([nome, linha]) => `| \`${nome}\` | ${ms(linha.proprio.mediana)} | ${ms(linha.modulos.mediana)} |`);
  return ['| Pacote | Tempo dos arquivos dele (ms) | Arquivos |', '| --- | ---: | ---: |', ...linhas].join('\n');
}

function relatorio({ titulo, descricao, resumo }) {
  return [
    `### ${titulo}`,
    '',
    descricao,
    '',
    tabelaDasEtapas(resumo.etapas),
    '',
    'Os maiores `require` na abertura:',
    '',
    tabelaDosArquivos(resumo.arquivos),
    '',
    tabelaDosPacotes(resumo.pacotes),
  ].join('\n');
}

module.exports = { relatorio, tabelaDasEtapas, tabelaDosArquivos, tabelaDosPacotes };
