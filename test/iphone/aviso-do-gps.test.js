'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RAIZ = path.join(__dirname, '..', '..');
const SCRIPT = path.join(RAIZ, 'interface', 'controle-do-celular', 'aviso-do-gps', 'aplicar.py');
const BUNDLES = [
  path.join(RAIZ, 'app', 'dist', 'assets', 'index-Dun7lr2S.js'),
  path.join(RAIZ, 'interface', 'dist', 'index-Dun7lr2S.patched.js'),
];
const python = ['python3', 'python'].find(nome => {
  const resposta = spawnSync(nome, ['--version'], { encoding: 'utf8' });
  return !resposta.error && resposta.status === 0;
});
const opcoes = { skip: !python && 'precisa de Python 3' };

const AVISO_DE_PAIS = 'As coordenadas simuladas não estão no país da saída da proxy (BR).';
const AVISO_DE_FUSO = 'O GPS simulado foi desligado, mas o fuso do aparelho não voltou para America/Sao_Paulo (helper-not-installed).';

const trecho = (texto, inicio, fim) => texto.slice(texto.indexOf(inicio), texto.indexOf(fim));

function aparelhoDeMentira(respostas) {
  const estado = { chamadas: [], mensagens: [], situacoes: [], marcas: [] };
  const SI = { invoke: async (canal, argumentos) => { estado.chamadas.push(canal); return respostas[canal](argumentos); } };
  const registrar = lista => valor => { lista.push(valor); };
  return { estado, SI, M: registrar(estado.marcas), kI: registrar(estado.mensagens), VI: registrar(estado.situacoes) };
}

function funcaoDoBundle(bundle, { inicio, fim, nome }, nomesDosParametros) {
  const corpo = trecho(bundle, inicio, fim);
  return new Function(...nomesDosParametros, `const ${corpo};return ${nome}`);
}

const GEO_APPLY = { inicio: 'pGeoApply=async pPx=>{', fim: ',pGeoOnOpen=', nome: 'pGeoApply' };
const PARAR = { inicio: 'pPararComAviso=async()=>{', fim: ',Ul=async()=>{', nome: 'pPararComAviso' };

const SAIDA_DA_PROXY = { success: true, lat: -8.05, lon: -34.9, city: 'Recife', country: 'Brazil', ip: '203.0.113.7', timezone: 'America/Recife', countryCode: 'BR' };

for (const caminho of BUNDLES) {
  const bundle = fs.readFileSync(caminho, 'utf8');
  const rotulo = path.basename(caminho);

  test(`${rotulo}: aplicar o GPS pela proxy leva o país da saída e mostra o aviso de país junto da linha do GPS`, async () => {
    const pedidos = [];
    const { estado, SI, M, kI, VI } = aparelhoDeMentira({
      'spoofer:geo-from-proxy': () => SAIDA_DA_PROXY,
      'spoofer:set-location': argumentos => { pedidos.push(argumentos); return { success: true, aviso: AVISO_DE_PAIS }; },
      'spoofer:apply-locale': () => ({ success: true, timezone: 'America/Recife' }),
    });
    const montar = funcaoDoBundle(bundle, GEO_APPLY, ['W', 'SI', 'M', 'kI', 'VI', 'Gl', 'cl']);
    await montar('ios-X', SI, M, kI, VI, () => {}, () => {})('socks5://p:1');
    assert.match(estado.mensagens.at(-1), /^✓ GPS em Recife \/ Brazil \(IP 203\.0\.113\.7\)/);
    assert.ok(estado.mensagens.at(-1).endsWith(`⚠ ${AVISO_DE_PAIS}`), estado.mensagens.at(-1));
    assert.deepEqual(estado.situacoes, ['success']);
    assert.deepEqual(pedidos, [{ deviceId: 'ios-X', latitude: -8.05, longitude: -34.9, countryCode: 'BR' }]);
  });

  test(`${rotulo}: aplicar o GPS pela proxy sem aviso mantém a linha como era`, async () => {
    const { estado, SI, M, kI, VI } = aparelhoDeMentira({
      'spoofer:geo-from-proxy': () => SAIDA_DA_PROXY,
      'spoofer:set-location': () => ({ success: true }),
      'spoofer:apply-locale': () => ({ success: true, timezone: 'America/Recife' }),
    });
    const montar = funcaoDoBundle(bundle, GEO_APPLY, ['W', 'SI', 'M', 'kI', 'VI', 'Gl', 'cl']);
    await montar('ios-X', SI, M, kI, VI, () => {}, () => {})('socks5://p:1');
    assert.ok(!estado.mensagens.at(-1).includes('⚠'), estado.mensagens.at(-1));
    assert.match(estado.mensagens.at(-1), /^✓ GPS em Recife \/ Brazil \(IP 203\.0\.113\.7\) · fuso America\/Recife$/);
  });

  test(`${rotulo}: Parar só desliga o GPS (o fuso volta por ele, sem reverter o ajudante) e mostra o aviso de que o fuso não voltou`, async () => {
    const { estado, SI, M, kI, VI } = aparelhoDeMentira({
      'spoofer:stop-gps': () => ({ success: true, avisoFuso: AVISO_DE_FUSO }),
    });
    const montar = funcaoDoBundle(bundle, PARAR, ['W', 'SI', 'M', 'kI', 'VI']);
    await montar('ios-X', SI, M, kI, VI)();
    assert.deepEqual(estado.chamadas, ['spoofer:stop-gps']);
    assert.equal(estado.mensagens.at(-1), `GPS e fuso restaurados. ⚠ ${AVISO_DE_FUSO}`);
    assert.deepEqual(estado.marcas, ['idle']);
    assert.deepEqual(estado.situacoes, ['error']);
  });

  test(`${rotulo}: Parar com o fuso devolvido mostra a mensagem de sempre`, async () => {
    const { estado, SI, M, kI, VI } = aparelhoDeMentira({
      'spoofer:stop-gps': () => ({ success: true, timezone: 'America/Sao_Paulo' }),
    });
    const montar = funcaoDoBundle(bundle, PARAR, ['W', 'SI', 'M', 'kI', 'VI']);
    await montar('ios-X', SI, M, kI, VI)();
    assert.deepEqual(estado.chamadas, ['spoofer:stop-gps']);
    assert.deepEqual(estado.mensagens, ['GPS e fuso restaurados.']);
    assert.deepEqual(estado.situacoes, ['idle']);
  });

  test(`${rotulo}: o botão Parar chama a função nova`, () => {
    assert.ok(bundle.includes('yl==="set"&&b.jsxs("button",{onClick:pPararComAviso,className:"py-1.5'));
    assert.ok(!bundle.includes('yl==="set"&&b.jsxs("button",{onClick:Ul,'));
  });
}

function rodarSobre(texto) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aviso-do-gps-'));
  try {
    const alvo = path.join(pasta, 'bundle.js');
    fs.writeFileSync(alvo, texto);
    const resposta = spawnSync(python, [SCRIPT, alvo], { encoding: 'utf8' });
    return { ...resposta, texto: fs.readFileSync(alvo, 'utf8') };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

const ANTES = {
  pedido: 'const pA=await SI.invoke("spoofer:set-location",{deviceId:W,latitude:pG.lat,longitude:pG.lon}).catch(()=>0);',
  linha: '(M("set"),kI(`✓ GPS em ${pG.city} / ${pG.country} (IP ${pG.ip})`+pLT),VI("success"))',
  parar: 'Ul=async()=>{if(!(!W||!SI))try{await SI.invoke("spoofer:stop-gps",{deviceId:W}).catch(()=>{})}catch(eI){}}',
  botao: 'yl==="set"&&b.jsxs("button",{onClick:Ul,className:"py-1.5 px-3"})',
};
const bundleSemOPasso = () => Object.values(ANTES).join(',');

test('o comando troca os três pontos do bundle e uma segunda rodada não muda nada', opcoes, () => {
  const primeira = rodarSobre(bundleSemOPasso());
  assert.equal(primeira.status, 0, primeira.stderr);
  assert.ok(primeira.texto.includes('+pLT+(pA.aviso?` · ⚠ ${pA.aviso}`:"")),VI("success"))'));
  assert.ok(primeira.texto.includes('longitude:pG.lon,countryCode:pG.countryCode})'));
  assert.ok(primeira.texto.includes('pPararComAviso=async()=>{'));
  assert.ok(primeira.texto.includes('onClick:pPararComAviso,'));
  const segunda = rodarSobre(primeira.texto);
  assert.equal(segunda.status, 0, segunda.stderr);
  assert.equal(segunda.texto, primeira.texto);
});

test('âncora que some do bundle faz o comando falhar sem gravar nada', opcoes, () => {
  const estragos = { pedido: ['latitude:pG.lat', 'latitude:pG.la'], linha: ['VI("success")', 'VI("sucesso")'], parar: ['Ul=async', 'Xl=async'], botao: ['onClick:Ul', 'onClick:Xl'] };
  for (const [nome, [trecho, trocado]] of Object.entries(estragos)) {
    const entrada = bundleSemOPasso().replace(trecho, trocado);
    const resposta = rodarSobre(entrada);
    assert.notEqual(resposta.status, 0, nome);
    assert.equal(resposta.texto, entrada, nome);
  }
});
