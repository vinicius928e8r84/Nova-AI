'use strict';

const { acharOIphone, conferir, montarOServico, prepararOAmbiente, terminar } = require('./comum');

const VERSAO_NO_NOME = /\(iOS (\d+(?:\.\d+)*)\)$/;

async function provarALista() {
  prepararOAmbiente('lista-iphone');
  const aparelho = await acharOIphone(montarOServico());
  if (!aparelho) return;
  const versao = VERSAO_NO_NOME.exec(aparelho.name);
  conferir('o nome vem com "(iOS versão)"', Boolean(versao), versao ? `iOS ${versao[1]}` : 'sem a versão no nome');
  conferir('o aparelho vem como iPhone por USB', aparelho.id.startsWith('ios-') && aparelho.type === 'usb' && aparelho.status === 'device', `${aparelho.type}, ${aparelho.status}`);
}

terminar(provarALista);
