'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { palco, SUBSTITUTOS, novoServico, limparOPalco } = require('./celular-fisico-iphone.palco');
const { coordenadasNoPais } = require('../pais-das-coordenadas');

test.after(limparOPalco);

const UDID = '00008120-ABCD';
const ID_DO_IPHONE = `ios-${UDID}`;
const OUTRO_IPHONE = 'ios-00008120-FFFF';
const IDEVICESETLOCATION = '/ferramentas/idevicesetlocation';
const FUSO_REAL = 'America/Sao_Paulo';
const FUSO_DO_PONTO = 'Europe/Lisbon';
const SAIDA_NO_BRASIL = { ip: '203.0.113.7', city: 'Recife', country: 'Brazil', countryCode: 'BR', lat: -8.05, lon: -34.9, timezone: 'America/Recife' };
const LISBOA = [38.72, -9.14];
const RECIFE = [-8.05, -34.9];

const geo = { saida: SAIDA_NO_BRASIL, chamadas: [] };
SUBSTITUTOS['./geo-proxy'] = { byIp: async (ip) => { geo.chamadas.push(ip); return geo.saida(ip); }, throughProxy: async () => geo.saida() };
SUBSTITUTOS['./tool-paths'].gpsTool = (nome) => (nome === 'idevicesetlocation' ? IDEVICESETLOCATION : '/ferramentas/pymobiledevice3');

function servicoDoIphone({ fusos = [FUSO_REAL, FUSO_DO_PONTO], ipDeSaida = '203.0.113.7' } = {}) {
  geo.chamadas = [];
  geo.saida = async () => SAIDA_NO_BRASIL;
  const servico = novoServico();
  const leituras = [...fusos];
  servico.iosDeviceTimeZone = async () => (leituras.length > 1 ? leituras.shift() : leituras[0]);
  servico.mountDeveloperImage = async () => true;
  servico.iosProxyCheck = async () => (ipDeSaida ? { success: true, ip: ipDeSaida } : { success: false });
  servico.fusosPedidos = [];
  servico.iosApplyLocale = async (id, fuso) => { servico.fusosPedidos.push([id, fuso]); return { success: true, timezone: fuso }; };
  palco.reiniciar(() => ({}));
  return servico;
}

async function comRelogioFalso(t, promessa) {
  let terminou = false;
  const resultado = promessa.finally(() => { terminou = true; });
  while (!terminou) {
    await new Promise((resolver) => setImmediate(resolver));
    t.mock.timers.tick(500);
  }
  return resultado;
}

const aplicar = (t, servico, [latitude, longitude], id = ID_DO_IPHONE) => comRelogioFalso(t, servico.iosSetLocation(id, latitude, longitude));

test('coordenadasNoPais: reconhece o ponto dentro do país, o ponto fora, e devolve nulo quando o país não está na tabela', () => {
  assert.strictEqual(coordenadasNoPais(...RECIFE, 'BR'), true);
  assert.strictEqual(coordenadasNoPais(-23.55, -46.63, 'br'), true);
  assert.strictEqual(coordenadasNoPais(...LISBOA, 'BR'), false);
  assert.strictEqual(coordenadasNoPais(...LISBOA, 'PT'), true);
  assert.strictEqual(coordenadasNoPais(21.3, -157.8, 'US'), true);
  assert.strictEqual(coordenadasNoPais(61.2, -149.9, 'US'), true);
  assert.strictEqual(coordenadasNoPais(0, -30, 'BR'), false);
  assert.strictEqual(coordenadasNoPais('38.72', '-9.14', 'PT'), true);
  assert.strictEqual(coordenadasNoPais(1, 2, 'ZZ'), null);
  assert.strictEqual(coordenadasNoPais(1, 2, null), null);
  assert.strictEqual(coordenadasNoPais('x', 2, 'BR'), null);
});

test('aviso: coordenadas fora do país da saída da proxy voltam com o aviso, e o GPS continua aplicado', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  const resposta = await aplicar(t, servico, LISBOA);
  assert.strictEqual(resposta.success, true);
  assert.deepStrictEqual([resposta.latitude, resposta.longitude], LISBOA);
  assert.match(resposta.aviso, /não estão no país da saída da proxy \(Brazil, BR\)/);
  assert.deepStrictEqual(geo.chamadas, ['203.0.113.7']);
});

test('aviso: coordenadas dentro do país da saída não trazem aviso', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const resposta = await aplicar(t, servicoDoIphone(), RECIFE);
  assert.strictEqual(resposta.success, true);
  assert.ok(!('aviso' in resposta));
});

test('aviso: sem IP de saída, com a consulta falhando ou com país fora da tabela não há aviso nem erro', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const semIp = await aplicar(t, servicoDoIphone({ ipDeSaida: null }), LISBOA);
  assert.ok(semIp.success && !('aviso' in semIp));
  const consultaCaiu = servicoDoIphone();
  geo.saida = async () => { throw new Error('sem rede'); };
  const caiu = await aplicar(t, consultaCaiu, LISBOA);
  assert.ok(caiu.success && !('aviso' in caiu));
  const paisDesconhecido = servicoDoIphone();
  geo.saida = async () => ({ ...SAIDA_NO_BRASIL, countryCode: 'ZZ' });
  const desconhecido = await aplicar(t, paisDesconhecido, LISBOA);
  assert.ok(desconhecido.success && !('aviso' in desconhecido));
});

test('aviso: o GPS que o iPhone recusa não consulta a saída da proxy', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  servico.mountDeveloperImage = async () => false;
  const resposta = await aplicar(t, servico, LISBOA);
  assert.strictEqual(resposta.success, false);
  assert.deepStrictEqual(geo.chamadas, []);
});

test('fuso: ao desligar o GPS simulado o Nova devolve o fuso que o aparelho tinha antes de simular', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  assert.deepStrictEqual(servico.fusosPedidos, []);
  const resposta = await servico.iosStopLocation(ID_DO_IPHONE);
  assert.deepStrictEqual(resposta, { success: true, timezone: FUSO_REAL });
  assert.deepStrictEqual(servico.fusosPedidos, [[ID_DO_IPHONE, FUSO_REAL]]);
  const execucoes = palco.chamadas.filter((chamada) => chamada.tipo === 'execFile');
  assert.deepStrictEqual(execucoes.at(-1).argumentos, ['--udid', UDID, 'reset']);
});

test('fuso: aplicar o GPS de novo com o fuso já trocado não troca o fuso real guardado, e o fuso só volta uma vez', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone({ fusos: [FUSO_REAL, FUSO_DO_PONTO] });
  await aplicar(t, servico, LISBOA);
  servico.iosDeviceTimeZone = async () => FUSO_DO_PONTO;
  await aplicar(t, servico, LISBOA);
  await servico.iosStopLocation(ID_DO_IPHONE);
  assert.deepStrictEqual(servico.fusosPedidos, [[ID_DO_IPHONE, FUSO_REAL]]);
  assert.deepStrictEqual(await servico.iosStopLocation(ID_DO_IPHONE), { success: true });
  assert.strictEqual(servico.fusosPedidos.length, 1);
});

test('fuso: cada aparelho devolve o seu fuso, e o fuso guardado sobrevive a um serviço novo na mesma pasta', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  servico.iosDeviceTimeZone = async () => 'Asia/Tokyo';
  await aplicar(t, servico, [35.7, 139.7], OUTRO_IPHONE);
  const novo = novoServicoNaPasta(servico);
  await novo.iosStopLocation(OUTRO_IPHONE);
  await novo.iosStopLocation(ID_DO_IPHONE);
  assert.deepStrictEqual(novo.fusosPedidos, [[OUTRO_IPHONE, 'Asia/Tokyo'], [ID_DO_IPHONE, FUSO_REAL]]);
});

function novoServicoNaPasta(servicoAntigo) {
  const Servico = servicoAntigo.constructor;
  const novo = new Servico(null, { getPath: () => require('path').dirname(servicoAntigo.baseDir) });
  novo.fusosPedidos = [];
  novo.iosApplyLocale = async (id, fuso) => { novo.fusosPedidos.push([id, fuso]); return { success: true, timezone: fuso }; };
  novo.idevicesetlocationPath = () => IDEVICESETLOCATION;
  return novo;
}

test('fuso: se o reset do GPS falha o fuso não volta e continua guardado para a próxima tentativa', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  palco.reiniciar(() => ({ erro: 'x', stderr: 'Device is locked' }));
  assert.deepStrictEqual(await servico.iosStopLocation(ID_DO_IPHONE), { success: false, error: 'Device is locked' });
  assert.deepStrictEqual(servico.fusosPedidos, []);
  palco.reiniciar(() => ({}));
  assert.deepStrictEqual(await servico.iosStopLocation(ID_DO_IPHONE), { success: true, timezone: FUSO_REAL });
});

test('fuso: a imagem de desenvolvedor que já saiu também devolve o fuso, mantendo a nota', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  palco.reiniciar(() => ({ erro: 'x', stderr: 'Invalid Service' }));
  const resposta = await servico.iosStopLocation(ID_DO_IPHONE);
  assert.deepStrictEqual(resposta, { success: true, note: 'GPS simulado removido junto com a imagem de desenvolvedor.', timezone: FUSO_REAL });
});

test('fuso: sem o ajudante de fuso no aparelho o GPS é desligado e o Nova avisa que o fuso não voltou', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  servico.iosApplyLocale = async () => ({ success: false, error: 'helper-not-installed' });
  const resposta = await servico.iosStopLocation(ID_DO_IPHONE);
  assert.strictEqual(resposta.success, true);
  assert.strictEqual(resposta.timezone, undefined);
  assert.match(resposta.avisoFuso, /fuso do aparelho não voltou/);
  assert.match(resposta.avisoFuso, new RegExp(FUSO_REAL));
});

test('fuso: desligar sem nunca ter simulado neste computador não mexe no fuso', async () => {
  const servico = servicoDoIphone();
  assert.deepStrictEqual(await servico.iosStopLocation(ID_DO_IPHONE), { success: true });
  assert.deepStrictEqual(servico.fusosPedidos, []);
});

test('fuso: o aparelho sem fuso legível antes de simular não guarda nada para devolver', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone({ fusos: [null, FUSO_DO_PONTO] });
  await aplicar(t, servico, LISBOA);
  assert.deepStrictEqual(await servico.iosStopLocation(ID_DO_IPHONE), { success: true });
  assert.deepStrictEqual(servico.fusosPedidos, []);
});

test('fuso: o Android desliga o GPS sem tocar no fuso', async () => {
  const servico = servicoDoIphone();
  servico.adbRootExec = async () => ({ output: '' });
  assert.deepStrictEqual(await servico.stopFakeGPS('R58M123ABC'), { success: true });
  assert.deepStrictEqual(servico.fusosPedidos, []);
});
