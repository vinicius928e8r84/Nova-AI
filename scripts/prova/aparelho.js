'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { aspas } = require('./processo');

const PATH_DO_APARELHO = '/var/jb/usr/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const PASTA_NO_APARELHO = '/var/mobile/.nova-lote';
const SUDO = '/var/jb/usr/bin/sudo';

function mascarar(texto, segredos) {
  const semUpstream = String(texto).replace(/upstream=\S+/g, 'upstream=***').replace(/socks[45]?:\/\/\S+/g, 'socks://***');
  return segredos.filter(Boolean).reduce((atual, segredo) => atual.split(segredo).join('***'), semUpstream);
}

function lerSenha(arquivo, leitor = fs.readFileSync) {
  return String(leitor(arquivo, 'utf8')).replace(/\r?\n$/, '');
}

function opcoesDoSsh(configuracao, home, ponte) {
  return [ponte, String(configuracao.porta), '-i', path.posix.join(home, configuracao.identidade), '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=5', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${path.posix.join(home, configuracao.conhecidos)}`];
}

function criarAparelho({ maquina, home, arquivoDaSenha, leitor }) {
  const senha = () => lerSenha(arquivoDaSenha || path.join(os.homedir(), maquina.iphone.sudo), leitor);
  const segredos = () => {
    try {
      return [senha()];
    } catch {
      return [];
    }
  };
  const destino = 'mobile@127.0.0.1';
  const tratar = resultado => ({ ...resultado, saida: mascarar(resultado.saida, segredos()), erro: mascarar(resultado.erro, segredos()) });
  const ssh = async (argv, { sudo = false, tempo = 120000 } = {}) => {
    const remoto = `PATH=${PATH_DO_APARELHO} ${sudo ? `${SUDO} -S -p '' ` : ''}${argv.map(aspas).join(' ')}`;
    const resultado = await maquina.executar(['ssh', ...opcoesDoSsh(maquina.iphone, home, '-p'), destino, remoto], { entrada: sudo ? `${senha()}\n` : '', tempo });
    return tratar(resultado);
  };
  const scp = async (de, para) => tratar(await maquina.executar(['scp', ...opcoesDoSsh(maquina.iphone, home, '-P'), de, para]));
  return {
    ssh,
    paraOAparelho: (local, remoto) => scp(local, `${destino}:${remoto}`),
    doAparelho: (remoto, local) => scp(`${destino}:${remoto}`, local),
    mascarar: texto => mascarar(texto, segredos()),
    pasta: PASTA_NO_APARELHO,
  };
}

module.exports = { PASTA_NO_APARELHO, criarAparelho, lerSenha, mascarar };
