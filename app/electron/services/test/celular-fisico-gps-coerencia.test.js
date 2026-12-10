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
const PAIS_DA_SAIDA = 'BR';
const LISBOA = [38.72, -9.14];
const RECIFE = [-8.05, -34.9];

SUBSTITUTOS['./tool-paths'].gpsTool = (nome) => (nome === 'idevicesetlocation' ? IDEVICESETLOCATION : '/ferramentas/pymobiledevice3');

const leituraEmSequencia = (...fusos) => {
  const restantes = [...fusos];
  return async () => (restantes.length > 1 ? restantes.shift() : restantes[0]);
};

function servicoDoIphone({ fusos = [FUSO_REAL, FUSO_DO_PONTO] } = {}) {
  const servico = novoServico();
  servico.iosDeviceTimeZone = leituraEmSequencia(...fusos);
  servico.mountDeveloperImage = async () => true;
  servico.consultasDeRede = [];
  servico.iosProxyCheck = async () => { servico.consultasDeRede.push('proxy-check'); return { success: true, ip: '203.0.113.7' }; };
  servico.fusosPedidos = [];
  servico.iosApplyLocale = async (id, fuso) => { servico.fusosPedidos.push([id, fuso]); return { success: true, timezone: fuso }; };
  servico.reversoesPedidas = [];
  servico.iosRevertLocale = async (id) => { servico.reversoesPedidas.push(id); return { success: true }; };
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

const aplicar = (t, servico, [latitude, longitude], { pais = PAIS_DA_SAIDA, id = ID_DO_IPHONE } = {}) => comRelogioFalso(t, servico.iosSetLocation(id, latitude, longitude, pais));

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
  assert.match(resposta.aviso, /não estão no país da saída da proxy \(BR\)/);
});

test('aviso: o aviso sai só da comparação, sem ir ao SSH do aparelho nem a serviço de geolocalização', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  servico.iosSsh = async () => { servico.consultasDeRede.push('ssh'); return ''; };
  await aplicar(t, servico, LISBOA);
  assert.deepStrictEqual(servico.consultasDeRede, []);
  assert.deepStrictEqual(palco.chamadas.filter((chamada) => chamada.tipo === 'ssh'), []);
  assert.deepStrictEqual(palco.chamadas.filter((chamada) => chamada.tipo === 'execFile').map((chamada) => chamada.arquivo), [IDEVICESETLOCATION]);
});

test('aviso: coordenadas dentro do país da saída não trazem aviso, e o código em minúsculas vale', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const resposta = await aplicar(t, servicoDoIphone(), RECIFE, { pais: 'br' });
  assert.strictEqual(resposta.success, true);
  assert.ok(!('aviso' in resposta));
});

test('aviso: sem país da saída, com país fora da tabela ou ilegível não há aviso nem erro', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const semPais = await comRelogioFalso(t, servicoDoIphone().iosSetLocation(ID_DO_IPHONE, ...LISBOA));
  assert.ok(semPais.success && !('aviso' in semPais));
  for (const pais of [null, '', 'ZZ']) {
    const resposta = await aplicar(t, servicoDoIphone(), LISBOA, { pais });
    assert.ok(resposta.success && !('aviso' in resposta), String(pais));
  }
});

test('aviso: o GPS que o iPhone recusa não traz aviso', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  servico.mountDeveloperImage = async () => false;
  const resposta = await aplicar(t, servico, LISBOA);
  assert.strictEqual(resposta.success, false);
  assert.ok(!('aviso' in resposta));
});

test('aviso: setSpoofLocation leva o país da saída até o GPS do iPhone', async () => {
  const servico = servicoDoIphone();
  servico.iosSetLocation = async (...argumentos) => ({ success: true, argumentos });
  assert.deepStrictEqual(await servico.setSpoofLocation(ID_DO_IPHONE, 1, 2, 'BR'), { success: true, argumentos: [ID_DO_IPHONE, 1, 2, 'BR'] });
});

test('fuso: ao desligar o GPS simulado o Nova devolve o fuso que o aparelho tinha antes de simular', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  assert.deepStrictEqual(servico.fusosPedidos, []);
  const resposta = await servico.iosStopLocation(ID_DO_IPHONE);
  assert.deepStrictEqual(resposta, { success: true, timezone: FUSO_REAL });
  assert.deepStrictEqual(servico.fusosPedidos, [[ID_DO_IPHONE, FUSO_REAL]]);
  assert.deepStrictEqual(servico.reversoesPedidas, []);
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
  assert.deepStrictEqual(servico.reversoesPedidas, []);
  assert.deepStrictEqual(await servico.iosStopLocation(ID_DO_IPHONE), { success: true });
  assert.strictEqual(servico.fusosPedidos.length, 1);
  assert.deepStrictEqual(servico.reversoesPedidas, [ID_DO_IPHONE]);
});

test('fuso: cada aparelho devolve o seu fuso, e o fuso guardado sobrevive a um serviço novo na mesma pasta', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  servico.iosDeviceTimeZone = leituraEmSequencia('Asia/Tokyo', 'Asia/Seoul');
  await aplicar(t, servico, [35.7, 139.7], { id: OUTRO_IPHONE });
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
  novo.iosRevertLocale = async () => ({ success: true });
  novo.idevicesetlocationPath = () => IDEVICESETLOCATION;
  return novo;
}

test('fuso: o fuso que não mudou com o GPS não é guardado como real, e o Parar devolve o retrato do ajudante', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone({ fusos: [FUSO_DO_PONTO] });
  await aplicar(t, servico, LISBOA);
  assert.deepStrictEqual(await servico.iosStopLocation(ID_DO_IPHONE), { success: true });
  assert.deepStrictEqual(servico.fusosPedidos, []);
  assert.deepStrictEqual(servico.reversoesPedidas, [ID_DO_IPHONE]);
});

function aparelhoQueSoMudaOFusoPeloAjudante() {
  const servico = servicoDoIphone();
  let fusoDoAparelho = FUSO_REAL;
  servico.iosDeviceTimeZone = async () => fusoDoAparelho;
  servico.iosApplyLocale = async (id, fuso) => { servico.fusosPedidos.push([id, fuso]); fusoDoAparelho = fuso; return { success: true, timezone: fuso }; };
  servico.iosRevertLocale = async (id) => { servico.reversoesPedidas.push(id); fusoDoAparelho = FUSO_REAL; return { success: true }; };
  return { servico, fusoAtual: () => fusoDoAparelho };
}

test('fuso: com o fuso trocado só pelo apply-locale da tela, o Parar volta ao fuso real com um único pedido ao ajudante', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { servico, fusoAtual } = aparelhoQueSoMudaOFusoPeloAjudante();
  await aplicar(t, servico, LISBOA);
  await servico.iosApplyLocale(ID_DO_IPHONE, FUSO_DO_PONTO);
  const resposta = await servico.iosStopLocation(ID_DO_IPHONE);
  assert.deepStrictEqual(resposta, { success: true });
  assert.strictEqual(fusoAtual(), FUSO_REAL);
  assert.deepStrictEqual(servico.fusosPedidos, [[ID_DO_IPHONE, FUSO_DO_PONTO]]);
  assert.deepStrictEqual(servico.reversoesPedidas, [ID_DO_IPHONE]);
});

test('fuso: sem fuso guardado, se o ajudante não reverte o Parar avisa que o fuso pode ter ficado no do ponto', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { servico } = aparelhoQueSoMudaOFusoPeloAjudante();
  await aplicar(t, servico, LISBOA);
  await servico.iosApplyLocale(ID_DO_IPHONE, FUSO_DO_PONTO);
  servico.iosRevertLocale = async () => ({ success: false, error: 'helper não respondeu' });
  const resposta = await servico.iosStopLocation(ID_DO_IPHONE);
  assert.strictEqual(resposta.success, true);
  assert.match(resposta.avisoFuso, /fuso real do aparelho não estava guardado/);
  assert.match(resposta.avisoFuso, /helper não respondeu/);
});

test('fuso: sem fuso guardado e sem o ajudante no aparelho o Parar não avisa, porque nada trocou o fuso', async () => {
  const servico = servicoDoIphone();
  servico.iosRevertLocale = async () => ({ success: false, error: 'helper-not-installed' });
  assert.deepStrictEqual(await servico.iosStopLocation(ID_DO_IPHONE), { success: true });
});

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

const CIDADE_DO_FUSO_REAL = '-- -23.53 -46.62';
const LEITURAS_NO_PRAZO = 30;

function semOAjudante(servico, { leiturasAteVoltar = Infinity, falhas = {}, demoraDaLeituraMs = 0 } = {}) {
  const eventos = [];
  let leiturasNaCidade = 0;
  let naCidade = false;
  servico.iosApplyLocale = async () => ({ success: false, error: 'helper-not-installed' });
  servico.iosRevertLocale = async () => ({ success: false, error: 'helper-not-installed' });
  palco.reiniciar((chamada) => {
    const pedido = chamada.argumentos.slice(2).join(' ');
    eventos.push(pedido);
    naCidade = pedido === CIDADE_DO_FUSO_REAL;
    return falhas[pedido] && falhas[pedido].shift();
  });
  servico.iosDeviceTimeZone = async () => {
    if (demoraDaLeituraMs) await new Promise((resolver) => setTimeout(resolver, demoraDaLeituraMs));
    if (naCidade) leiturasNaCidade++;
    const fuso = leiturasNaCidade >= leiturasAteVoltar ? FUSO_REAL : FUSO_DO_PONTO;
    eventos.push(`leitura ${fuso}`);
    return fuso;
  };
  return eventos;
}

const pararNoRelogio = (t, servico) => comRelogioFalso(t, servico.iosStopLocation(ID_DO_IPHONE));

test('fuso: sem o ajudante, o Parar leva o GPS à cidade do fuso guardado, espera o fuso voltar e só então desliga o GPS', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  const eventos = semOAjudante(servico, { leiturasAteVoltar: 3 });
  assert.deepStrictEqual(await pararNoRelogio(t, servico), { success: true, timezone: FUSO_REAL });
  assert.deepStrictEqual(eventos, [
    'reset', CIDADE_DO_FUSO_REAL, `leitura ${FUSO_DO_PONTO}`, `leitura ${FUSO_DO_PONTO}`, `leitura ${FUSO_REAL}`, 'reset',
  ]);
  eventos.length = 0;
  assert.deepStrictEqual(await pararNoRelogio(t, servico), { success: true });
  assert.deepStrictEqual(eventos, ['reset']);
});

test('fuso: sem o ajudante, se o fuso não volta em 5 min o GPS sai da cidade, o fuso fica guardado e o aviso manda conferir nos Ajustes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  const eventos = semOAjudante(servico);
  const resposta = await pararNoRelogio(t, servico);
  assert.strictEqual(resposta.success, true);
  assert.strictEqual(resposta.timezone, undefined);
  assert.strictEqual(resposta.avisoFuso, 'O GPS simulado foi desligado, mas o fuso do aparelho não voltou para America/Sao_Paulo (helper-not-installed, e o GPS na cidade do fuso não o trouxe de volta em 5 min). Confira o fuso em Ajustes > Geral > Data e Hora.');
  assert.deepStrictEqual(eventos, ['reset', CIDADE_DO_FUSO_REAL, ...Array(LEITURAS_NO_PRAZO).fill(`leitura ${FUSO_DO_PONTO}`), 'reset']);
  eventos.length = 0;
  await pararNoRelogio(t, servico);
  assert.deepStrictEqual(eventos.slice(0, 2), ['reset', CIDADE_DO_FUSO_REAL]);
});

test('fuso: sem o ajudante, o prazo de 5 min conta o tempo, e a leitura lenta pelo SSH não o estica', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  const eventos = semOAjudante(servico, { demoraDaLeituraMs: 20000 });
  const resposta = await pararNoRelogio(t, servico);
  assert.match(resposta.avisoFuso, /não o trouxe de volta em 5 min/);
  assert.deepStrictEqual(eventos, ['reset', CIDADE_DO_FUSO_REAL, ...Array(10).fill(`leitura ${FUSO_DO_PONTO}`), 'reset']);
});

test('fuso: sem o ajudante, se o iPhone recusa a cidade do fuso o Parar não espera nem dá outro reset, e avisa com o erro', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  const eventos = semOAjudante(servico, { falhas: { [CIDADE_DO_FUSO_REAL]: [{ erro: 'x', stderr: 'Device is locked' }] } });
  const resposta = await pararNoRelogio(t, servico);
  assert.strictEqual(resposta.avisoFuso, 'O GPS simulado foi desligado, mas o fuso do aparelho não voltou para America/Sao_Paulo (helper-not-installed, e o GPS na cidade do fuso falhou: Device is locked). Confira o fuso em Ajustes > Geral > Data e Hora.');
  assert.deepStrictEqual(eventos, ['reset', CIDADE_DO_FUSO_REAL]);
});

test('fuso: sem o ajudante, se o reset depois da cidade falha o fuso conta como devolvido e o aviso pede outro Parar', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  const eventos = semOAjudante(servico, { leiturasAteVoltar: 1, falhas: { reset: [undefined, { erro: 'x', stderr: 'Device is locked' }] } });
  assert.deepStrictEqual(await pararNoRelogio(t, servico), {
    success: true, timezone: FUSO_REAL, avisoFuso: 'O GPS simulado ficou na cidade de America/Sao_Paulo (Device is locked). Toque em Parar de novo.',
  });
  eventos.length = 0;
  assert.deepStrictEqual(await pararNoRelogio(t, servico), { success: true });
  assert.deepStrictEqual(eventos, ['reset']);
});

const AVISO_DO_PARAR_EM_ANDAMENTO = 'O Parar do GPS ainda está devolvendo o fuso deste iPhone (sem o ajudante de fuso leva até 5 min). Aplique de novo quando ele terminar.';

function aplicarNaPrimeiraLeitura(servico, [latitude, longitude]) {
  const lerFuso = servico.iosDeviceTimeZone;
  const aplicacao = { resposta: null };
  servico.iosDeviceTimeZone = async () => {
    const fuso = await lerFuso();
    if (!aplicacao.resposta) aplicacao.resposta = servico.iosSetLocation(ID_DO_IPHONE, latitude, longitude, PAIS_DA_SAIDA);
    return fuso;
  };
  return aplicacao;
}

test('fuso: sem o ajudante, o Aplicar durante a espera do Parar é recusado com aviso e o reset final não apaga GPS novo', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  const eventos = semOAjudante(servico, { leiturasAteVoltar: 3 });
  const aplicacao = aplicarNaPrimeiraLeitura(servico, RECIFE);
  assert.deepStrictEqual(await pararNoRelogio(t, servico), { success: true, timezone: FUSO_REAL });
  assert.deepStrictEqual(await aplicacao.resposta, { success: false, error: AVISO_DO_PARAR_EM_ANDAMENTO });
  assert.deepStrictEqual(eventos, [
    'reset', CIDADE_DO_FUSO_REAL, `leitura ${FUSO_DO_PONTO}`, `leitura ${FUSO_DO_PONTO}`, `leitura ${FUSO_REAL}`, 'reset',
  ]);
  eventos.length = 0;
  const depois = await aplicar(t, servico, RECIFE);
  assert.strictEqual(depois.success, true);
  assert.deepStrictEqual(eventos.filter((evento) => !evento.startsWith('leitura')), ['-- -8.05 -34.9']);
});

function ajudanteQueSoRespondeQuandoSoltar(servico) {
  const pedido = {};
  servico.iosApplyLocale = (id, fuso) => new Promise((resolver) => {
    pedido.soltar = () => resolver({ success: true, timezone: fuso });
  });
  return pedido;
}

test('fuso: enquanto o Parar de um iPhone não termina, o Aplicar dele é recusado e o de outro iPhone passa', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  const pedido = ajudanteQueSoRespondeQuandoSoltar(servico);
  const parada = servico.iosStopLocation(ID_DO_IPHONE);
  while (!pedido.soltar) await new Promise((resolver) => setImmediate(resolver));
  assert.deepStrictEqual(await aplicar(t, servico, RECIFE), { success: false, error: AVISO_DO_PARAR_EM_ANDAMENTO });
  assert.strictEqual((await aplicar(t, servico, RECIFE, { id: OUTRO_IPHONE })).success, true);
  pedido.soltar();
  assert.deepStrictEqual(await parada, { success: true, timezone: FUSO_REAL });
  assert.strictEqual((await aplicar(t, servico, RECIFE)).success, true);
});

test('fuso: o Parar cujo reset falha não deixa o Aplicar travado', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone();
  await aplicar(t, servico, LISBOA);
  palco.reiniciar(() => ({ erro: 'x', stderr: 'Device is locked' }));
  assert.deepStrictEqual(await servico.iosStopLocation(ID_DO_IPHONE), { success: false, error: 'Device is locked' });
  palco.reiniciar(() => ({}));
  assert.strictEqual((await aplicar(t, servico, RECIFE)).success, true);
});

test('fuso: sem o ajudante e com um fuso guardado que não tem cidade na tabela, o Parar só desliga o GPS e avisa', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const servico = servicoDoIphone({ fusos: ['Etc/GMT+3', FUSO_DO_PONTO] });
  await aplicar(t, servico, LISBOA);
  const eventos = semOAjudante(servico);
  const resposta = await pararNoRelogio(t, servico);
  assert.strictEqual(resposta.avisoFuso, 'O GPS simulado foi desligado, mas o fuso do aparelho não voltou para Etc/GMT+3 (helper-not-installed, e o fuso não tem cidade na tabela). Confira o fuso em Ajustes > Geral > Data e Hora.');
  assert.deepStrictEqual(eventos, ['reset']);
});

test('fuso: a tabela das cidades dá a cidade principal de cada fuso, também dos que o zone1970.tab juntou a outro', () => {
  const cidades = require('../cidades-dos-fusos.json');
  assert.deepStrictEqual(cidades['America/Sao_Paulo'], [-23.53, -46.62]);
  assert.deepStrictEqual(cidades['Asia/Tokyo'], [35.65, 139.74]);
  assert.deepStrictEqual(cidades['Europe/Oslo'], [59.92, 10.75]);
  assert.deepStrictEqual(cidades['America/Noronha'], [-3.85, -32.42]);
  assert.strictEqual(cidades['Etc/GMT+3'], undefined);
});

test('fuso: desligar sem nunca ter simulado neste computador não pede fuso e deixa o ajudante devolver o retrato dele', async () => {
  const servico = servicoDoIphone();
  assert.deepStrictEqual(await servico.iosStopLocation(ID_DO_IPHONE), { success: true });
  assert.deepStrictEqual(servico.fusosPedidos, []);
  assert.deepStrictEqual(servico.reversoesPedidas, [ID_DO_IPHONE]);
});

test('fuso: o aparelho sem fuso legível antes de simular não guarda nada e o Parar deixa o ajudante devolver o retrato dele', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const servico = servicoDoIphone({ fusos: [null, FUSO_DO_PONTO] });
  await aplicar(t, servico, LISBOA);
  assert.deepStrictEqual(await servico.iosStopLocation(ID_DO_IPHONE), { success: true });
  assert.deepStrictEqual(servico.fusosPedidos, []);
  assert.deepStrictEqual(servico.reversoesPedidas, [ID_DO_IPHONE]);
});

test('fuso: o Android desliga o GPS sem tocar no fuso', async () => {
  const servico = servicoDoIphone();
  servico.adbRootExec = async () => ({ output: '' });
  assert.deepStrictEqual(await servico.stopFakeGPS('R58M123ABC'), { success: true });
  assert.deepStrictEqual(servico.fusosPedidos, []);
  assert.deepStrictEqual(servico.reversoesPedidas, []);
});
