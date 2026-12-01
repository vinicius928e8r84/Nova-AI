'use strict';

const net = require('net');

const TIPO_IPV4 = 1;

function lerPedido(dados) {
  const tipo = dados[3];
  if (tipo === TIPO_IPV4) return { host: [...dados.subarray(4, 8)].join('.'), porta: dados.readUInt16BE(8) };
  const tamanho = dados[4];
  return { host: dados.subarray(5, 5 + tamanho).toString(), porta: dados.readUInt16BE(5 + tamanho) };
}

function lerCredenciais(dados) {
  const tamanhoDoUsuario = dados[1];
  const usuario = dados.subarray(2, 2 + tamanhoDoUsuario).toString();
  const tamanhoDaSenha = dados[2 + tamanhoDoUsuario];
  return { usuario, senha: dados.subarray(3 + tamanhoDoUsuario, 3 + tamanhoDoUsuario + tamanhoDaSenha).toString() };
}

const RESPOSTA_DE_SUCESSO = Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
const respostaDeRecusa = (codigo) => Buffer.from([5, codigo, 0, 1, 0, 0, 0, 0, 0, 0]);

function etapas(opcoes, registro) {
  return [
    { quando: (dados) => dados[0] === 5, responde: () => Buffer.from([5, 2]) },
    {
      quando: (dados) => dados[0] === 1,
      responde: (dados) => {
        const { usuario, senha } = lerCredenciais(dados);
        registro.credenciais.push({ usuario, senha });
        const certas = usuario === opcoes.usuario && senha === opcoes.senha;
        return Buffer.from([1, certas ? 0 : 1]);
      },
    },
  ];
}

function atenderConexao(opcoes, registro, soquete) {
  let passo = 0;
  const sequencia = etapas(opcoes, registro);
  soquete.on('error', () => soquete.destroy());
  const aoReceber = (dados) => {
    if (passo < sequencia.length) {
      soquete.write(sequencia[passo].responde(dados));
      passo += 1;
      return;
    }
    soquete.off('data', aoReceber);
    const pedido = lerPedido(dados);
    registro.destinos.push(pedido);
    if (opcoes.codigoDeRecusa) return soquete.end(respostaDeRecusa(opcoes.codigoDeRecusa));
    const destino = opcoes.destinos.get(`${pedido.host}:${pedido.porta}`);
    const saida = net.connect(destino.porta, '127.0.0.1');
    saida.on('error', () => soquete.destroy());
    soquete.on('close', () => saida.destroy());
    return saida.once('connect', () => {
      soquete.write(RESPOSTA_DE_SUCESSO);
      soquete.pipe(saida);
      saida.pipe(soquete);
    });
  };
  soquete.on('data', aoReceber);
}

function abrirSocks5Falso(opcoes) {
  const registro = { credenciais: [], destinos: [] };
  const servidor = net.createServer((soquete) => atenderConexao(opcoes, registro, soquete));
  return new Promise((resolve) => servidor.listen(0, '127.0.0.1', () => resolve({
    porta: servidor.address().port,
    registro,
    fechar: () => new Promise((pronto) => servidor.close(pronto)),
  })));
}

function abrirEco() {
  const servidor = net.createServer((soquete) => {
    soquete.on('error', () => soquete.destroy());
    soquete.on('data', (dados) => soquete.write(Buffer.concat([Buffer.from('eco:'), dados])));
  });
  return new Promise((resolve) => servidor.listen(0, '127.0.0.1', () => resolve({
    porta: servidor.address().port,
    fechar: () => new Promise((pronto) => servidor.close(pronto)),
  })));
}

function pedirAoRepasse(porta, texto) {
  return new Promise((resolve, reject) => {
    const soquete = net.connect(porta, '127.0.0.1');
    let recebido = '';
    soquete.setEncoding('utf8');
    soquete.on('error', reject);
    soquete.on('data', (pedaco) => { recebido += pedaco; });
    soquete.on('close', () => resolve(recebido));
    soquete.on('connect', () => soquete.write(texto));
  });
}

function abrirTunelPeloRepasse(porta, alvo) {
  return new Promise((resolve, reject) => {
    const soquete = net.connect(porta, '127.0.0.1');
    soquete.on('error', reject);
    soquete.once('data', (resposta) => resolve({ soquete, resposta: resposta.toString() }));
    soquete.on('connect', () => soquete.write(`CONNECT ${alvo} HTTP/1.1\r\nHost: ${alvo}\r\n\r\n`));
  });
}

module.exports = { abrirSocks5Falso, abrirEco, pedirAoRepasse, abrirTunelPeloRepasse };
