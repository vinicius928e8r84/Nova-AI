'use strict';

const net = require('net');

const VERSAO_DO_SOCKS = 5;
const VERSAO_DA_SENHA = 1;
const METODO_USUARIO_E_SENHA = 2;
const COMANDO_CONNECT = 1;
const TIPO_IPV4 = 1;
const TIPO_NOME = 3;
const TIPO_IPV6 = 4;
const TAMANHO_DO_ENDERECO = new Map([[TIPO_IPV4, 4], [TIPO_IPV6, 16]]);
const MAIOR_CAMPO_DO_SOCKS = 255;
const BYTES_DA_PORTA = 2;
const ESPERA_DA_NEGOCIACAO = 20000;
const ESPERA_DO_PEDIDO = 10000;
const MAIOR_PEDIDO_DO_CHROME = 16384;
const FIM_DO_CABECALHO = '\r\n\r\n';
const PORTA_DE_TCP = /^[1-9]\d{0,4}$/;
const MAIOR_PORTA = 65535;
const ENDERECO_LOCAL = '127.0.0.1';

const MOTIVOS_DA_RECUSA = new Map([
  [1, 'falha geral no servidor SOCKS'],
  [2, 'o proxy não permite essa conexão'],
  [3, 'rede inalcançável a partir do proxy'],
  [4, 'host inalcançável a partir do proxy'],
  [5, 'o destino recusou a conexão'],
  [6, 'tempo esgotado no proxy'],
  [7, 'o proxy não aceita o comando CONNECT'],
  [8, 'o proxy não aceita esse tipo de endereço'],
]);

class ErroDoRepasse extends Error {
  constructor(mensagem, statusParaOChrome = 502) {
    super(mensagem);
    this.statusParaOChrome = statusParaOChrome;
  }
}

function lerBytes(soquete, quantos) {
  return new Promise((resolve, reject) => {
    const soltar = () => {
      soquete.off('readable', tentar);
      soquete.off('close', aoFechar);
      soquete.off('error', aoFalhar);
    };
    const aoFechar = () => {
      soltar();
      reject(new ErroDoRepasse('a conexão fechou antes da resposta completa'));
    };
    const aoFalhar = (erro) => {
      soltar();
      reject(erro);
    };
    function tentar() {
      const bloco = soquete.read(quantos);
      if (!bloco || bloco.length !== quantos) return;
      soltar();
      resolve(bloco);
    }
    soquete.on('readable', tentar);
    soquete.once('close', aoFechar);
    soquete.once('error', aoFalhar);
    tentar();
  });
}

function campoDoSocks(nome, valor) {
  const bytes = Buffer.from(valor);
  if (bytes.length > MAIOR_CAMPO_DO_SOCKS) throw new ErroDoRepasse(`${nome} grande demais para o SOCKS5`);
  return Buffer.concat([Buffer.from([bytes.length]), bytes]);
}

function pedidoDeSenha({ usuario, senha }) {
  return Buffer.concat([Buffer.from([VERSAO_DA_SENHA]), campoDoSocks('o usuário', usuario), campoDoSocks('a senha', senha)]);
}

function enderecoDoDestino(host) {
  if (net.isIPv4(host)) return Buffer.from([TIPO_IPV4, ...host.split('.').map(Number)]);
  return Buffer.concat([Buffer.from([TIPO_NOME]), campoDoSocks('o endereço do destino', host)]);
}

function pedidoDeConexao({ host, porta }) {
  const aviso = Buffer.from([VERSAO_DO_SOCKS, COMANDO_CONNECT, 0]);
  return Buffer.concat([aviso, enderecoDoDestino(host), Buffer.from([porta >> 8, porta & 255])]);
}

async function bytesDoEndereco(soquete, tipo) {
  if (TAMANHO_DO_ENDERECO.has(tipo)) return TAMANHO_DO_ENDERECO.get(tipo);
  if (tipo !== TIPO_NOME) throw new ErroDoRepasse('o proxy respondeu com um tipo de endereço desconhecido');
  const [tamanho] = await lerBytes(soquete, 1);
  return tamanho;
}

async function lerRespostaDaConexao(soquete) {
  const [versao, codigo, , tipo] = await lerBytes(soquete, 4);
  if (versao !== VERSAO_DO_SOCKS) throw new ErroDoRepasse('o proxy não respondeu em SOCKS5');
  if (codigo !== 0) throw new ErroDoRepasse(`o proxy recusou o destino: ${MOTIVOS_DA_RECUSA.get(codigo) || `código ${codigo}`}`);
  await lerBytes(soquete, await bytesDoEndereco(soquete, tipo) + BYTES_DA_PORTA);
}

async function entrarComSenha(soquete, credenciais) {
  soquete.write(Buffer.from([VERSAO_DO_SOCKS, 1, METODO_USUARIO_E_SENHA]));
  const [versao, metodo] = await lerBytes(soquete, 2);
  if (versao !== VERSAO_DO_SOCKS || metodo !== METODO_USUARIO_E_SENHA) throw new ErroDoRepasse('o proxy não aceitou entrar com usuário e senha');
  soquete.write(pedidoDeSenha(credenciais));
  const [, situacao] = await lerBytes(soquete, 2);
  if (situacao !== 0) throw new ErroDoRepasse('o proxy recusou o usuário ou a senha');
}

function falhaDeRede(erro) {
  if (erro instanceof ErroDoRepasse) return erro;
  return new ErroDoRepasse(`não consegui falar com o proxy (${erro.code || erro.message})`);
}

function conectarAoProxy({ host, porta }) {
  return new Promise((resolve, reject) => {
    const soquete = net.connect(porta, host);
    soquete.setTimeout(ESPERA_DA_NEGOCIACAO, () => soquete.destroy(new ErroDoRepasse('o proxy não respondeu a tempo')));
    soquete.once('error', (erro) => reject(falhaDeRede(erro)));
    soquete.once('connect', () => resolve(soquete));
  });
}

async function abrirTunel(proxy, destino) {
  const soquete = await conectarAoProxy(proxy.endereco);
  try {
    await entrarComSenha(soquete, proxy);
    soquete.write(pedidoDeConexao(destino));
    await lerRespostaDaConexao(soquete);
  } catch (erro) {
    soquete.destroy();
    throw falhaDeRede(erro);
  }
  soquete.setTimeout(0);
  return soquete;
}

const ehPortaValida = (texto) => PORTA_DE_TCP.test(texto) && Number(texto) <= MAIOR_PORTA;

function lerEnderecoDoProxy(servidor) {
  const separador = servidor.lastIndexOf(':');
  const porta = servidor.slice(separador + 1);
  if (separador < 1 || !ehPortaValida(porta)) {
    throw new ErroDoRepasse('o proxy SOCKS5 precisa vir como host:porta');
  }
  return { host: servidor.slice(0, separador), porta: Number(porta) };
}

function lerDestino(alvo) {
  const separador = alvo.lastIndexOf(':');
  const porta = alvo.slice(separador + 1);
  const host = separador > 0 ? alvo.slice(0, separador).replace(/^\[|\]$/g, '') : '';
  if (!host || !ehPortaValida(porta)) {
    throw new ErroDoRepasse(`o Chrome pediu um destino inválido: ${alvo}`, 400);
  }
  return { host, porta: Number(porta) };
}

function lerLinhaDoPedido(linha) {
  const [metodo, alvo] = linha.split(' ');
  if (metodo !== 'CONNECT') {
    throw new ErroDoRepasse('o repasse só atende túneis CONNECT (páginas https); página http sem túnel não passa por ele', 405);
  }
  return lerDestino(alvo || '');
}

function lerCabecalhoDoChrome(cliente) {
  return new Promise((resolve, reject) => {
    let recebido = Buffer.alloc(0);
    const soltar = () => {
      cliente.setTimeout(0);
      cliente.off('data', aoReceber);
      cliente.off('close', aoFechar);
      cliente.pause();
    };
    const aoFechar = () => {
      soltar();
      reject(new ErroDoRepasse('o Chrome fechou a conexão antes do pedido', 400));
    };
    function aoReceber(pedaco) {
      recebido = Buffer.concat([recebido, pedaco]);
      const fim = recebido.indexOf(FIM_DO_CABECALHO);
      if (fim < 0 && recebido.length <= MAIOR_PEDIDO_DO_CHROME) return;
      soltar();
      if (fim < 0) return reject(new ErroDoRepasse('o pedido do Chrome é grande demais', 400));
      cliente.unshift(recebido.subarray(fim + FIM_DO_CABECALHO.length));
      return resolve(recebido.subarray(0, fim).toString('latin1').split('\r\n')[0]);
    }
    cliente.setTimeout(ESPERA_DO_PEDIDO, () => cliente.destroy());
    cliente.on('data', aoReceber);
    cliente.once('close', aoFechar);
  });
}

function unir(cliente, subida) {
  for (const [um, outro] of [[cliente, subida], [subida, cliente]]) {
    um.on('error', () => um.destroy());
    um.once('close', () => outro.destroy());
    um.pipe(outro);
  }
}

function responderFalha(cliente, erro) {
  const corpo = `${erro.message}\n`;
  cliente.end(`HTTP/1.1 ${erro.statusParaOChrome} Repasse SOCKS5\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(corpo)}\r\nConnection: close\r\n\r\n${corpo}`);
}

class RepasseLocal {
  constructor(proxy) {
    this.proxy = proxy;
    this.abertos = new Set();
    this.servidor = net.createServer((cliente) => this.atender(cliente));
  }

  guardar(soquete) {
    this.abertos.add(soquete);
    soquete.once('close', () => this.abertos.delete(soquete));
  }

  async atender(cliente) {
    this.guardar(cliente);
    cliente.on('error', () => cliente.destroy());
    try {
      const destino = lerLinhaDoPedido(await lerCabecalhoDoChrome(cliente));
      const subida = await abrirTunel(this.proxy, destino);
      this.guardar(subida);
      cliente.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      unir(cliente, subida);
    } catch (erro) {
      if (cliente.destroyed) return;
      const falha = falhaDeRede(erro);
      console.warn('[GlobalSpoof] Repasse SOCKS5:', falha.message);
      responderFalha(cliente, falha);
    }
  }

  abrir() {
    return new Promise((resolve, reject) => {
      this.servidor.once('error', reject);
      this.servidor.listen(0, ENDERECO_LOCAL, () => resolve(this.aberto()));
    });
  }

  aberto() {
    const { address, port } = this.servidor.address();
    return { endereco: address, porta: port, fechar: () => this.fechar() };
  }

  fechar() {
    this.servidor.close();
    for (const soquete of this.abertos) soquete.destroy();
  }
}

async function abrirRepasseSocks({ servidor, usuario, senha }) {
  const endereco = lerEnderecoDoProxy(servidor);
  return new RepasseLocal({ endereco, usuario, senha }).abrir();
}

module.exports = { abrirRepasseSocks, ErroDoRepasse };
