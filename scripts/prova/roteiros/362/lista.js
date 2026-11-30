'use strict';

const { acharOIphone, conferir, montarOServico, prepararOAmbiente, terminar } = require('./comum');

const VERSAO_NO_NOME = /\(iOS (\d+(?:\.\d+)*)\)$/;

const ehIphoneDoUsb = aparelho => aparelho.id.startsWith('ios-') && aparelho.type === 'usb' && aparelho.status === 'device';
const versaoDoNome = nome => (VERSAO_NO_NOME.exec(nome) || [])[1];

function conferirOAparelho(aparelho) {
  const versao = versaoDoNome(aparelho.name);
  conferir('o nome vem com "(iOS versão)"', Boolean(versao), versao || 'sem a versão no nome');
  conferir('o aparelho vem como iPhone por USB', ehIphoneDoUsb(aparelho), `${aparelho.type}, ${aparelho.status}`);
}

async function provarALista() {
  prepararOAmbiente('lista-iphone');
  const aparelho = await acharOIphone(montarOServico());
  if (aparelho) conferirOAparelho(aparelho);
}

terminar(provarALista);
