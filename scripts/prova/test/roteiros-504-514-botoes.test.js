'use strict';

const test = require('node:test');
const assert = require('node:assert');

const paginas = { 504: require('../roteiros/504/pagina'), 514: require('../roteiros/514/pagina') };

const clique = (nome, mudouATela, textoDepois = '') => ({ nome, mudouATela, textoDepois });

for (const [numero, pagina] of Object.entries(paginas)) {
  test(`roteiro ${numero}: só Recursos e Status podem ficar parados`, () => {
    const cliques = [clique('Recursos', false), clique('Status', false), clique('Fazenda de Navegadores', true)];
    assert.deepStrictEqual(pagina.botoesMortos(cliques), []);
  });

  test(`roteiro ${numero}: botão parado fora da lista continua falhando`, () => {
    const cliques = [clique('Recursos', false), clique('Câmera Falsa', false), clique('Ajustes', false)];
    assert.deepStrictEqual(pagina.botoesMortos(cliques).map((item) => item.nome), ['Câmera Falsa', 'Ajustes']);
  });

  test(`roteiro ${numero}: o Ajustes só passa se a tela dele mostra a Central`, () => {
    const abriu = clique('Ajustes', true, 'AJUSTES\nNÚCLEO PRO\nAUTOMAÇÃO DO YOUTUBE\nABOUT');
    const semCentral = clique('Ajustes', true, 'Painel do Encenario');
    assert.deepStrictEqual(pagina.ajustesSemCentral([abriu, clique('Status', false)]), []);
    assert.deepStrictEqual(pagina.ajustesSemCentral([abriu, semCentral]), [semCentral]);
  });

  test(`roteiro ${numero}: o piso de botões da tela inicial é o 10 do painel novo`, () => {
    assert.strictEqual(pagina.PISO_DE_BOTOES_DA_TELA_INICIAL, 10);
  });

  test(`roteiro ${numero}: tirar um botão da tela inicial reprova`, () => {
    const painelNovo = [...Array.from({ length: 8 }, (_, indice) => clique(`Botão ${indice}`, true)), clique('Recursos', false), clique('Status', false)];
    assert.strictEqual(painelNovo.length, 10);
    assert.strictEqual(pagina.botoesAbaixoDoPiso(painelNovo), false);
    for (let tirado = 0; tirado < painelNovo.length; tirado++) {
      assert.strictEqual(pagina.botoesAbaixoDoPiso(painelNovo.filter((_, indice) => indice !== tirado)), true);
    }
  });

  test(`roteiro ${numero}: sem o clique do Ajustes do ícone na janela estreita reprova`, () => {
    const doTexto = { ...clique('Ajustes', true), naJanelaEstreita: false };
    const doIcone = { ...clique('Ajustes', true), naJanelaEstreita: true };
    assert.strictEqual(pagina.semAjustesNaJanelaEstreita([doTexto, clique('Status', false)]), true);
    assert.strictEqual(pagina.semAjustesNaJanelaEstreita([clique('Fazenda de Navegadores', true), { ...clique('Status', false), naJanelaEstreita: true }]), true);
    assert.strictEqual(pagina.semAjustesNaJanelaEstreita([doTexto, doIcone]), false);
  });

  test(`roteiro ${numero}: o texto do PASSOU separa os botões que mudam a tela dos parados de propósito`, () => {
    const cliques = [clique('Fazenda de Navegadores', true), clique('Recursos', false), clique('Status', false)];
    assert.strictEqual(pagina.botoesQueMudaramATela(cliques).length, 1);
    assert.deepStrictEqual(pagina.botoesParadosDePropositoVistos(cliques), ['Recursos', 'Status']);
    assert.strictEqual(pagina.resumoDosCliques(cliques), '1 mudam a tela ao clicar e Recursos e Status ficam parados de propósito');
    assert.strictEqual(pagina.resumoDosCliques([clique('Fazenda de Navegadores', true)]), 'todos mudam a tela ao clicar');
  });

  test(`roteiro ${numero}: o Ajustes é medido sem clicar antes nos irmãos`, () => {
    assert.deepStrictEqual(pagina.BOTOES_MEDIDOS_SEM_OS_IRMAOS, ['Ajustes']);
  });
}

test('roteiro 514: o painel tem um rótulo para a main e outro para o head', () => {
  const { PAINEIS, rotuloDoPainel } = paginas[514];
  assert.deepStrictEqual(PAINEIS.map((painel) => rotuloDoPainel(painel, 'main')), ['ENVIO COM IA', 'CÂMERA VIRTUAL', 'PONTE DE CÂMERA MÓVEL', 'CONTROLE DO CELULAR', 'NOVA STUDIO']);
  assert.deepStrictEqual(PAINEIS.map((painel) => rotuloDoPainel(painel, 'head')), ['Criar vídeo com IA', 'Câmera Falsa', 'Ponte de Câmera ao Vivo', 'Controle do Celular', 'Encenario Studio']);
});

test('roteiro 504: os rótulos dos painéis são os do painel novo', () => {
  assert.deepStrictEqual(paginas[504].PAINEIS.map((painel) => painel.rotulo), ['Criar vídeo com IA', 'Câmera Falsa', 'Ponte de Câmera ao Vivo', 'Controle do Celular', 'Encenario Studio']);
});

test('roteiro 514: só o botão que abre um painel do head deixa de contar como botão novo', () => {
  const { ehBotaoDoPainelNovo } = paginas[514];
  assert.strictEqual(ehBotaoDoPainelNovo('Câmera Falsa Um vídeo ou foto entra no lugar da câmera. →'), true);
  assert.strictEqual(ehBotaoDoPainelNovo('Encenario Studio Gerador de vídeo por IA numa janela própria. →'), true);
  assert.strictEqual(ehBotaoDoPainelNovo('Botão que a main não tem'), false);
});
