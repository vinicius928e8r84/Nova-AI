# Protótipo descartável: 3 direções para a abertura e o painel principal

Três variações da abertura e do painel principal, trocadas por `?variant=A|B|C` em `visor.html`, feitas para o ticket [Protótipo: 3 direções para a abertura e o painel principal](https://github.com/vinicius928e8r84/Nova-AI/issues/507) do mapa [Mini rebranding](https://github.com/vinicius928e8r84/Nova-AI/issues/506).

Isto é protótipo: não é código do app, não entra na `main` e não é para virar produção como está.

## O que saiu daqui

Em 09/12 o dono escolheu a **direção A · Dois palcos**. Na mesma rodada: o Status do Sistema sai do painel, o painel ganha um botão de Ajustes e a abertura dura até 2 segundos. No mesmo dia ele decidiu tirar do app Sinais de Negociação, Estúdio de Fotos, Baixador e Gravação de Tela ([issue 514](https://github.com/vinicius928e8r84/Nova-AI/issues/514)); as três direções foram refeitas sem elas. A Fazenda de Navegadores fica no rodapé do painel. O commit `8caf442` guarda as direções como foram mostradas na primeira rodada, ainda com as onze ferramentas.

## Como abrir

Dê dois cliques em `visor.html`, ou sirva a pasta:

```
python3 -m http.server 8507 --directory prototipos/mini-rebranding-507
```

e abra `http://localhost:8507/visor.html`.

- `←` e `→` (ou as setas da barra) trocam a direção.
- `1920×1080` e `1280×800` trocam o tamanho da janela simulada.
- O campo **Nome** troca o marcador `[NOME]` em todas as telas (`?nome=`) e sugere os oito nomes da pesquisa.
- Clicar numa ferramenta mostra a tela que o app tem hoje, que não muda neste rebranding.

## O que há aqui

| Arquivo | O que é |
| --- | --- |
| `visor.html` | Visor com a barra de troca |
| `direcao-a.*` | A · Dois palcos: a tela dividida entre vídeo por IA e câmera do iPhone |
| `direcao-b.*` | B · Trilho: três estações, de produzir o vídeo até o aparelho |
| `direcao-c.*` | C · Índice: lista numerada à esquerda, ficha da ferramenta à direita |
| `pagina-do-dono.*` | Estilo e comportamento da página mostrada ao dono |
| `comum.*` | Nome trocável, tempo da abertura e a tela de hoje ao clicar |
| `antes/` | A abertura e o painel do head da PR #504 (`dea3c13`), nos dois tamanhos, ainda com as onze ferramentas |
| `depois/` | As três direções, nos dois tamanhos |
| `telas/` | As telas de hoje das sete ferramentas que ficam e dos Ajustes, do mesmo head |
| `mini-rebranding-3-direcoes.html` | A página mostrada ao dono |

## De onde vieram as capturas

O `app/dist` do head da PR #504 foi servido por HTTP e aberto num Chromium sem janela; a própria `index.html` do app monta uma ponte de mentira quando não há Electron. O endereço IP que a Ponte de Câmera mostra foi trocado por um de documentação.
