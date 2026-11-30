'use strict';

const crypto = require('crypto');

const QUADRO_GUARDADO = 10;
const CANAIS_CONTADOS = ['camlive:avcc', 'camlive:aasc', 'camlive:packet', 'camlive:apacket'];
const ehDaTransmissao = (canal) => String(canal).startsWith('camlive:');

function desviarOsCanais(ipcMain) {
  const canais = { desvios: {}, pedidos: [], envios: Object.fromEntries(CANAIS_CONTADOS.map((canal) => [canal, 0])) };
  const registrar = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (canal, tratar) => {
    if (!ehDaTransmissao(canal)) return registrar(canal, tratar);
    return registrar(canal, (evento, ...valores) => {
      if (canal === 'camlive:start') canais.pedidos.push(valores[0]);
      return (canais.desvios[canal] || tratar)(evento, ...valores);
    });
  };
  const ouvir = ipcMain.on.bind(ipcMain);
  ipcMain.on = (canal, tratar) => {
    if (!(canal in canais.envios)) return ouvir(canal, tratar);
    return ouvir(canal, (evento, ...valores) => {
      canais.envios[canal] += 1;
      return tratar(evento, ...valores);
    });
  };
  return canais;
}

const resumoDoPcm = (pacote) => ({
  chaves: Object.keys(pacote).sort(), taxa: pacote.sampleRate, tipo: pacote.data && pacote.data.constructor.name, bytes: pacote.data && pacote.data.byteLength,
});

function iphoneDeProva() {
  const recebido = { pedido: null, quadros: 0, pcm: 0, pressoes: 0, primeiroPcm: null, avisos: [], paradas: 0, quadro: null, sha256DoQuadro: null };
  const avisar = (evento, status) => {
    recebido.avisos.push(status);
    evento.sender.send('camlive:status', { status, error: '', destination: 'iphone' });
  };
  const temQuadroESom = () => recebido.quadros > 0 && recebido.pcm > 0;
  const talvezNoAr = (evento) => {
    if (recebido.avisos.includes('AO VIVO') || !temQuadroESom()) return;
    avisar(evento, 'AO VIVO');
  };
  const guardarOQuadro = (dados) => {
    recebido.quadro = Buffer.from(dados);
    recebido.sha256DoQuadro = crypto.createHash('sha256').update(recebido.quadro).digest('hex');
  };
  const desvios = {
    'camlive:start': (evento, pedido) => {
      recebido.pedido = pedido;
      avisar(evento, 'Preparando iPhone por USB…');
      avisar(evento, 'Aguardando fonte');
      return { ok: true, deviceName: 'iPhone de prova', sampleRate: pedido.sampleRate };
    },
    'camlive:frame': (evento, dados) => {
      recebido.quadros += 1;
      if (recebido.quadros === QUADRO_GUARDADO) guardarOQuadro(dados);
      talvezNoAr(evento);
      return { ok: true };
    },
    'camlive:pcm': (evento, pacote) => {
      if (!recebido.pressoes) { recebido.pressoes += 1; return { ok: false, backpressure: true }; }
      recebido.pcm += 1;
      recebido.primeiroPcm = recebido.primeiroPcm || resumoDoPcm(pacote);
      talvezNoAr(evento);
      return { ok: true };
    },
    'camlive:stop': () => {
      recebido.paradas += 1;
      return { ok: true };
    },
  };
  return { desvios, recebido, QUADRO_GUARDADO };
}

module.exports = { desviarOsCanais, iphoneDeProva };
