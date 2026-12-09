# Protótipo — as demais telas, no visual novo (direção A)

Protótipo estático e clicável das **oito telas que continuam no app** fora da abertura
e do painel principal (protótipo da #507) e fora das que saem (assistente #498; sinais
de negociação, estúdio de fotos, baixador e gravação de tela #514). Faz parte do mapa
**Mini rebranding** (#506), ticket **Protótipo: as demais telas que ficam, no visual novo** (#515).

**Segunda volta.** O dono rejeitou a primeira (janelas escuras com caixas e cartões, que só
reaproveitavam as cores da direção A) e pediu para refazer de modo a fazer sentido com o protótipo
já escolhido. Agora cada tela usa a composição do próprio painel da **direção A — Dois palcos**
(escolhida na #507): título gigante com a arte do palco, linhas separadas por fio no lugar de
caixas, rótulos mono na cor do palco, pílulas, e a ação principal numa faixa cheia na cor do palco.
Nenhuma função de tela mudou — só a aparência. O nome do produto é o marcador trocável `[NOME]`.

## Arquivos
- `painel.html` + `painel.css` + `painel.js` — o painel escolhido, como ponto de partida clicável.
  O bloco `#painel` vem de `direcao-a.html` da branch `prototype/mini-rebranding-507` e
  `direcao-a.css` é cópia byte a byte de lá. Clicar numa linha abre a tela correspondente.
- `palco.css` + `comum.js` — a linguagem do painel aplicada às telas (mesmos tokens, glifo, artes
  `arte-quadros`/`arte-lente`, pílula, linhas com fio e seta) e os cliques: abas, escolhas,
  “← Painel”/Esc para voltar.
- `tela-<id>.html` — as oito telas. `class="solta"` no `body` abre a tela como janela por cima do
  painel (o que hoje é janela solta); `class="cheia"` ocupa a tela toda (Criar vídeo, Fazenda),
  igual à coluna `janela` da tabela `FERRAMENTAS` da #507.

## CAM LIVE como bancada de estúdio (retoque pedido pelo dono)
Na segunda volta o dono aceitou as outras sete telas e pediu que o CAM LIVE mostrasse as cenas,
as camadas e os áudios, com cara de estúdio de gravação profissional. `tela-cam-live.html` usa
`estudio.css` + `estudio.js` por cima de `palco.css` + `comum.js` e funciona de verdade no clique:
lista de camadas da cena (olho, cadeado, subir, descer, renomear, remover, `+` com os sete tipos
de fonte), prévia no formato escolhido com seleção e arraste, mixer de áudio (volume, mudo, fone,
medidor), controles com o estado da transmissão, e as folhas Configurações e Propriedades
(`#configuracoes` e `#propriedades` no endereço abrem cada uma direto). Tudo o que aparece já
existe no CAM LIVE de hoje; nada foi inventado. O app tem uma cena só (“Cena 1”): várias cenas
com troca entre elas seria função nova e ficou de fora.

## Última passada: mais simples de usar (pedido do dono ao aprovar)
O dono aprovou o conjunto e pediu uma última revisão para deixar o uso mínimo, simples e prático.
Nenhuma função saiu; o que é avançado ou opcional passou a abrir num clique (`<details class="mais">`)
e o que só repetia informação foi cortado:
- **Criar vídeo com IA** — velocidade, tom e idade da voz ficam em “Ajuste fino da voz”; a chave
  Kling opcional abre num clique; os contadores zerados saíram do rodapé e moram em “Arquivos exportados”.
- **Studio** — o estado “Núcleo Pro ativo” aparece uma vez só, no topo.
- **Câmera Virtual** — um lugar só para escolher o vídeo (antes eram dois, um embaixo do outro).
- **Ponte de Câmera** — ordem do uso: ler o código, ver a transmissão, e por último os caminhos sem
  código; rede e IP abrem num clique.
- **Ajustes · Automação do YouTube** — primeiro os campos das chaves; o guia de como consegui-las abre num clique.
- **CAM LIVE** — renomear é por duplo clique ou em Propriedades (saiu o botão); os controles mostram
  só destino e saída; os números da transmissão só aparecem no rodapé enquanto ela está no ar.
- **Rodapés** — saíram as legendas que só repetiam o nome da tela.

## Página do dono
`pagina-do-dono.html` — antes/depois por tela, a lista do que cada tela faz, troca de tamanho
(1920×1080 / 1280×800) e de nome, link para abrir o painel e cada protótipo clicável, o que mudou desde a primeira volta, e as perguntas.
É a página que vai para o Lavish; a reação do dono fecha o ticket.

## As oito telas (`tela-<id>.html`)
Cor segue o palco: **laranja** = vídeo por IA, **índigo** = câmera do iPhone, **branco** = utilitárias.

| id | Tela | Palco |
|----|------|-------|
| `criar-video` | Criar vídeo com IA (abas Criador de IA · Foto➔Vídeo · Recortador Seguro · Mesclador) | Vídeo |
| `studio` | Studio (gerador de vídeo por IA em janela própria) | Vídeo |
| `camera-virtual` | Câmera Virtual (abas Identidade Simulada · Avançado) | Câmera |
| `cam-live` | CAM LIVE (Cena e camadas · Prévia · Mixer de áudio · Controles · Configurações · Propriedades) | Câmera |
| `ponte-de-camera` | Ponte de Câmera (Celular➔PC · PC➔Celular) | Câmera |
| `controle-do-celular` | Controle do Celular (Dispositivos · Controles · Aplicativos · Navegador · Identidade Simulada · Sequestro de Câmera) | Câmera |
| `fazenda` | Fazenda de Navegadores (Controle da Fazenda · Painel de Perfis · Registros ao Vivo) | Utilitária |
| `ajustes` | Ajustes (Geral · API · Núcleo Pro · Automação do YouTube · Sobre) | Utilitária |

Cada tela e o painel aceitam `?nome=<NOME>` para trocar o marcador.

Fora do protótipo, ditos na própria tela: a aba Avançado da Câmera Virtual e as abas do Controle
do Celular que só mostram conteúdo com um aparelho conectado não foram redesenhadas controle
por controle.

## Antes / depois
- `antes/<tela>-<tamanho>.png` — a tela como está hoje, renderizada do bundle no head da PR da
  remoção do assistente (sem moldura de Mac/iPhone/PC). `studio` é mesmo um quadro quase vazio:
  o gerador externo carrega numa janela própria.
- `depois/<tela>-<tamanho>.png` — a proposta, capturada de `tela-<id>.html`;
  `depois/painel-<tamanho>.png` é o painel escolhido, para referência na página do dono.

## Como abrir
```
npx -y lavish-axi pagina-do-dono.html      # abre a página do dono no Lavish
# ou, para ver uma tela solta:
python3 -m http.server 8000                # e abrir http://127.0.0.1:8000/tela-criar-video.html
```
