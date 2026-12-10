# Protótipo: ícone do Encenario (issue 553)

**Isto é um protótipo descartável.** Nada daqui entra no app: nenhum arquivo de `app/`, de ícone ou de logo muda nesta issue. Ele existe para o dono escolher, olhando, qual das três opções vira o ícone do Encenario. A opção escolhida entra no app em outra tarefa da spec 552, trocando o conteúdo dos arquivos de ícone com os mesmos nomes.

## Como abrir

Dois cliques em `icone.html`, ou, da raiz do repositório:

```
python3 -m http.server 4553 --directory prototipos/icone-553
```

e abrir `http://localhost:4553/icone.html`. A página não baixa nada de fora: as fontes estão em `fontes/`.

| Página | O que mostra |
| --- | --- |
| `icone.html?variant=a` (ou `b`, `c`) | Uma opção por vez, em tamanho real, em cada lugar onde o ícone aparece. A barra flutuante embaixo e as setas do teclado trocam de opção, e a opção fica na URL. |
| `pagina-do-dono.html` | As três lado a lado e o formulário da escolha. É a página servida pelo Lavish; fora dele, o botão de enviar avisa que não envia. |
| `palco.html?variant=a&cena=painel` | A abertura e o painel da direção A (cópia enxuta do protótipo da issue 507), com a marca da opção no lugar do sinal. `cena` aceita `abertura`, `painel` e, sem nada, a abertura animada seguida do painel. |

## As três opções

Todas foram desenhadas do zero para este protótipo, como vetor, com formas simples (retângulos, arcos e círculos) e só as quatro cores da direção A: fundo `#0b0b0d`, tinta `#f3efe8`, brasa `#ff6a3d` e anil `#8ea2ff`. Nenhuma copia nem deriva de marca existente.

| Opção | Arquivos | A ideia | De onde veio |
| --- | --- | --- | --- |
| **A · Dois palcos** | `icone-a.svg`, `marca-a.svg` | A placa inteira se parte em duas metades, brasa e anil, com o vão no meio. | Do sinal de duas metades que o protótipo da direção A (issue 507) já põe ao lado do nome, e do próprio painel, que são dois palcos separados por um fio. |
| **B · E partido** | `icone-b.svg`, `marca-b.svg` | A inicial do nome: a haste em brasa, as três barras em anil e o vão entre elas. | Do E de Encenario na Bricolage Grotesque, a fonte da direção A. As proporções (espessura da haste, altura e comprimento das barras) foram medidas no E do peso 800 da fonte e redesenhadas como quatro retângulos; a haste se solta das barras do mesmo jeito que o sinal se parte em dois. |
| **C · Quadro e lente** | `icone-c.svg`, `marca-c.svg` | O quadro do vídeo em brasa e a lente da câmera em anil, com o vão recortando um do outro. | Das duas artes do painel da direção A: os quadros empilhados do palco "Criar vídeo" e os anéis de lente do palco "Câmera do iPhone". |

`icone-*.svg` é o ícone do app, numa grade de 512 por 512: é o que aparece no Dock, na barra de tarefas e na bandeja (hoje o app usa o mesmo arquivo de ícone na bandeja, reduzido para 18 px). `marca-*.svg` é só o sinal, sem a placa escura, para ficar ao lado do nome na abertura e no topo do painel.

## O que a página mostra de cada opção

- Os tamanhos de 512, 128, 32 e 16 px, em fundo escuro e em fundo claro, e os 16 px ampliados ponto a ponto.
- O Dock e a bandeja do Mac, e a barra de tarefas e a bandeja do Windows, cada um em tema claro e em tema escuro. Os vizinhos são quadrados cinza de propósito: nenhum ícone de outro produto foi usado.
- O topo do painel da direção A em tamanho real, o painel inteiro e a abertura.

## Fontes

`fontes/bricolage-grotesque.woff2` e `fontes/jetbrains-mono.woff2` são recortes (latim básico e acentos) das fontes Bricolage Grotesque e JetBrains Mono, as duas sob a SIL Open Font License 1.1. Os textos da licença estão ao lado delas.

O Lavish mostra a página numa moldura sem origem, e nela o navegador recusa arquivo de fonte vizinho. Por isso a cópia servida ao dono fica fora do repositório e é igual a esta pasta com uma diferença só: no `base.css`, as duas fontes vão embutidas como `data:`. No repositório elas ficam em arquivos separados por causa do teto de 20000 bytes por arquivo de texto.

## A escolha do dono

**O dono escolheu a opção B · E partido** em 10/12/2026, na página do Lavish, sem recado. O arquivo vetorial escolhido é `icone-b.svg`, e o sinal para ficar ao lado do nome é `marca-b.svg`. A escolha está registrada num comentário da issue 553.
